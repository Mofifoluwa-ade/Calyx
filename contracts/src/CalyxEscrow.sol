// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./interfaces/ITIP20.sol";

interface IERC1271 {
    function isValidSignature(bytes32 hash, bytes memory signature) external view returns (bytes4);
}

/**
 * @title CalyxEscrow
 * @notice Escrow for agent work. A requester locks a stablecoin budget for a
 * session; a worker claims it; the requester authorizes cumulative EIP-712
 * vouchers off-chain and settlement pays the delta above what was already
 * claimed, minus the protocol fee snapshotted at open. A voucher marked
 * final (or reaching the full budget) closes the session and refunds the
 * unused remainder. After expiry plus a settlement grace window, the
 * unclaimed remainder can be refunded.
 *
 * Audit fixes 2026-12-15 (H1-H4, M1-M6): deposit arrival check, partial
 * cumulative settlement, worker-bound vouchers + cancel/claim timeout,
 * per-token memo flag, settlement grace, pull-payment fallback,
 * sessionId reuse with generation, EIP-712 + EIP-1271, two-step ownership
 * and per-session fee-recipient snapshot.
 *
 * Second-pass fixes 2026-12-16: atomic cancel of a stale claim (a squatter
 * re-claiming after resetStaleClaim can no longer renew the lock), and
 * payout legs measured by the escrow's own balance delta so a token that
 * moves funds but returns false cannot also mint a claimable credit.
 *
 * Third-pass fix 2026-12-17: only the worker may settle a voucher below the
 * full budget, so the requester cannot void a larger voucher the worker
 * already holds by closing first with a smaller final one.
 *
 * Calyx Shield Phase 1: every worker action (claim, settle, release claim,
 * withdraw claimable) can also be authorized by an EIP-712 signature from
 * the worker and submitted by anyone, typically a gas relayer. A worker can
 * then use a fresh address per session that never holds gas, so nothing
 * onchain links the session to the worker's funded wallet. Authorizations
 * bind the escrow, chain, session generation and exact parameters, carry a
 * deadline and use single-use unordered nonces.
 */
contract CalyxEscrow {
    enum SessionState { NONE, OPEN, SETTLED, REFUNDED }

    struct Session {
        bytes32 sessionId;
        address requester;
        address worker;
        address token;
        uint256 maxDeposit;
        uint256 claimedAmount;
        uint64 expiryTimestamp;
        SessionState state;
        bytes32 taskHash;
        uint16 feeBps;
        address feeRecipient; // snapshotted at open (M6)
        uint32 generation; // increments on sessionId reuse (M4)
        uint64 claimedAt; // claim time, for claim timeout (H3)
    }

    uint64 public constant SETTLEMENT_GRACE = 3 days;
    uint64 public constant CLAIM_TIMEOUT = 7 days;

    address public owner;
    address public pendingOwner;
    address public feeRecipient;
    uint16 public protocolFeeBps = 150; // 1.5% (150 BPS)
    uint16 public constant MAX_BPS = 10000;
    mapping(address => bool) public supportedTokens;
    /// @notice Owner-set at allowlist time: token supports TIP-20
    /// transferWithMemo. Never inferred from balance deltas (H4).
    mapping(address => bool) public tokenMemoSupport;
    /// @notice Pull-payment fallback balances: token => account => amount (M2).
    mapping(address => mapping(address => uint256)) public claimable;
    bool private _entered;

    mapping(bytes32 => Session) public sessions;
    bytes32[] public sessionIds;

    bytes32 public constant VOUCHER_TYPEHASH = keccak256(
        "Voucher(bytes32 sessionId,uint32 generation,address worker,uint256 cumulativeAmount,bool isFinal,bytes32 memoHash)"
    );
    bytes32 public constant CLAIM_TYPEHASH = keccak256(
        "ClaimAuthorization(bytes32 sessionId,uint32 generation,address worker,uint256 nonce,uint256 deadline)"
    );
    bytes32 public constant SETTLE_TYPEHASH = keccak256(
        "SettleAuthorization(bytes32 sessionId,uint32 generation,address worker,uint256 cumulativeAmount,bool isFinal,bytes32 memoHash,uint256 nonce,uint256 deadline)"
    );
    bytes32 public constant RELEASE_TYPEHASH = keccak256(
        "ReleaseAuthorization(bytes32 sessionId,uint32 generation,address worker,uint256 nonce,uint256 deadline)"
    );
    bytes32 public constant WITHDRAW_TYPEHASH = keccak256(
        "WithdrawAuthorization(address token,address worker,address to,uint256 nonce,uint256 deadline)"
    );
    /// @notice Single-use nonces for signature-authorized worker actions.
    mapping(address => mapping(uint256 => bool)) public workerNonceUsed;
    bytes32 private immutable _cachedDomainSeparator;
    uint256 private immutable _cachedChainId;

    event SessionWorkerAssigned(bytes32 indexed sessionId, address indexed worker);
    event SessionClaimReleased(bytes32 indexed sessionId, address indexed worker);
    event SessionCancelled(bytes32 indexed sessionId, address indexed requester, uint256 refundedAmount);
    event SessionOpened(
        bytes32 indexed sessionId,
        address indexed requester,
        address indexed worker,
        address token,
        uint256 maxDeposit,
        uint64 expiryTimestamp,
        bytes32 taskHash
    );
    event SessionSettled(
        bytes32 indexed sessionId,
        address indexed requester,
        address indexed worker,
        uint256 totalSettledAmount,
        uint256 netWorkerAmount,
        uint256 protocolFee,
        uint256 refundedRequesterAmount,
        bytes tip20Memo
    );
    event SessionRefunded(bytes32 indexed sessionId, address indexed requester, uint256 refundedAmount);
    event ClaimableCredited(address indexed token, address indexed account, uint256 amount);
    event ClaimableWithdrawn(address indexed token, address indexed account, address indexed to, uint256 amount);
    event WorkerNonceUsed(address indexed worker, uint256 nonce);
    event FeeRecipientUpdated(address newRecipient);
    event ProtocolFeeUpdated(uint16 newFeeBps);
    event SupportedTokenUpdated(address indexed token, bool supported, bool memoSupport);
    event OwnershipTransferStarted(address indexed currentOwner, address indexed pendingOwner);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    modifier onlyOwner() {
        require(msg.sender == owner, "Only owner");
        _;
    }

    modifier nonReentrant() {
        require(!_entered, "Reentrancy blocked");
        _entered = true;
        _;
        _entered = false;
    }

    constructor(address _feeRecipient) {
        require(_feeRecipient != address(0), "Invalid fee recipient");
        require(_feeRecipient != address(this), "Fee recipient cannot be escrow");
        owner = msg.sender;
        feeRecipient = _feeRecipient;
        _cachedChainId = block.chainid;
        _cachedDomainSeparator = _buildDomainSeparator();
    }

    function _buildDomainSeparator() private view returns (bytes32) {
        return keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256(bytes("CalyxEscrow")),
                keccak256(bytes("1")),
                block.chainid,
                address(this)
            )
        );
    }

    /// @dev Recomputed if the chain id changes (a fork), so vouchers and
    /// worker authorizations signed for one chain are invalid on the other.
    function _domainSeparator() private view returns (bytes32) {
        return block.chainid == _cachedChainId ? _cachedDomainSeparator : _buildDomainSeparator();
    }

    function domainSeparator() external view returns (bytes32) {
        return _domainSeparator();
    }

    /**
     * @notice Opens a session and locks the budget. A sessionId may be reused
     * after its previous session reached a terminal state; the generation
     * counter increments and is bound into vouchers (M4).
     */
    function openSession(
        bytes32 sessionId,
        address worker,
        address token,
        uint256 maxDeposit,
        uint64 durationSeconds,
        bytes32 taskHash
    ) external nonReentrant returns (bytes32) {
        Session storage existing = sessions[sessionId];
        require(existing.state != SessionState.OPEN, "Session ID exists");
        require(worker != msg.sender, "Requester cannot be worker");
        require(worker != address(this), "Worker cannot be escrow");
        require(token != address(0), "Invalid token");
        require(supportedTokens[token], "Unsupported token");
        require(maxDeposit > 0, "Deposit must be > 0");
        require(taskHash != bytes32(0), "Task hash required");
        require(durationSeconds >= 60, "Duration must be >= 60s");
        require(durationSeconds <= 365 days, "Duration exceeds one year");
        uint256 expiry = block.timestamp + durationSeconds;
        require(expiry <= type(uint64).max, "Expiry overflow");
        uint64 expiryTimestamp = uint64(expiry);

        _storeSession(sessionId, worker, token, maxDeposit, expiryTimestamp, taskHash);
        // H1: credit only what actually arrives. A fee-on-transfer or
        // short-delivering token must not create a claim on other sessions.
        uint256 beforeBalance = ITIP20(token).balanceOf(address(this));
        bool success = ITIP20(token).transferFrom(msg.sender, address(this), maxDeposit);
        require(success, "Token transfer failed");
        require(
            ITIP20(token).balanceOf(address(this)) == beforeBalance + maxDeposit,
            "Deposit amount mismatch"
        );

        emit SessionOpened(sessionId, msg.sender, worker, token, maxDeposit, expiryTimestamp, taskHash);
        return sessionId;
    }


    function _storeSession(
        bytes32 sessionId,
        address worker,
        address token,
        uint256 maxDeposit,
        uint64 expiryTimestamp,
        bytes32 taskHash
    ) internal {
        Session storage existing = sessions[sessionId];
        bool firstUse = existing.state == SessionState.NONE;
        uint32 generation = firstUse ? 0 : existing.generation + 1;
        sessions[sessionId] = Session({
            sessionId: sessionId,
            requester: msg.sender,
            worker: worker,
            token: token,
            maxDeposit: maxDeposit,
            claimedAmount: 0,
            expiryTimestamp: expiryTimestamp,
            state: SessionState.OPEN,
            taskHash: taskHash,
            feeBps: protocolFeeBps,
            feeRecipient: feeRecipient,
            generation: generation,
            claimedAt: worker == address(0) ? 0 : uint64(block.timestamp)
        });
        if (firstUse) sessionIds.push(sessionId);
    }

    /// @notice EIP-712 voucher digest (M5), binding worker, generation and
    /// the final flag (H2/H3/M4).
    function getVoucherHash(
        bytes32 sessionId,
        uint32 generation,
        address worker,
        uint256 cumulativeAmount,
        bool isFinal,
        bytes memory tip20Memo
    ) public view returns (bytes32) {
        bytes32 structHash = keccak256(
            abi.encode(
                VOUCHER_TYPEHASH,
                sessionId,
                generation,
                worker,
                cumulativeAmount,
                isFinal,
                keccak256(tip20Memo)
            )
        );
        return keccak256(abi.encodePacked("\x19\x01", _domainSeparator(), structHash));
    }

    /**
     * @notice Settles the delta between the voucher's cumulative amount and
     * what was already claimed. The session stays open unless the voucher
     * is final or reaches the full budget (H2). Settlement is allowed until
     * expiry + SETTLEMENT_GRACE (M1). Only the worker may submit a voucher
     * below the full budget; anyone may submit a full-budget voucher
     * (third-pass Medium 1).
     */
    function settleSession(
        bytes32 sessionId,
        uint256 totalCumulativeAmount,
        bool isFinal,
        bytes memory signature,
        bytes memory tip20Memo
    ) external nonReentrant {
        _settle(sessionId, msg.sender, totalCumulativeAmount, isFinal, signature, tip20Memo, false);
    }

    /**
     * @notice settleSession on behalf of the assigned worker. The worker's
     * authorization binds the exact voucher being cashed (cumulative amount,
     * final flag, memo), so a relayer can submit it but cannot pick a
     * different voucher. It counts as the worker's own submission for the
     * worker-only partial-settlement rule.
     */
    function settleSessionBySig(
        bytes32 sessionId,
        uint256 totalCumulativeAmount,
        bool isFinal,
        bytes memory voucherSignature,
        bytes memory tip20Memo,
        uint256 nonce,
        uint256 deadline,
        bytes memory workerSignature
    ) external nonReentrant {
        Session storage session = sessions[sessionId];
        address worker = session.worker;
        require(worker != address(0), "Worker not assigned");
        bytes32 structHash = keccak256(
            abi.encode(
                SETTLE_TYPEHASH,
                sessionId,
                session.generation,
                worker,
                totalCumulativeAmount,
                isFinal,
                keccak256(tip20Memo),
                nonce,
                deadline
            )
        );
        _useWorkerAuthorization(worker, structHash, nonce, deadline, workerSignature);
        // The worker's share is credited, not pushed: a relayed worker address
        // holds no gas, so tokens sent to it would be stuck. The worker moves
        // the credit with withdrawClaimableBySig to an address of its choice.
        _settle(sessionId, worker, totalCumulativeAmount, isFinal, voucherSignature, tip20Memo, true);
    }

    function _settle(
        bytes32 sessionId,
        address caller,
        uint256 totalCumulativeAmount,
        bool isFinal,
        bytes memory signature,
        bytes memory tip20Memo,
        bool creditWorker
    ) internal {
        Session storage session = sessions[sessionId];
        require(session.state == SessionState.OPEN, "Session not open");
        require(
            block.timestamp <= uint256(session.expiryTimestamp) + SETTLEMENT_GRACE,
            "Session expired"
        );
        require(session.worker != address(0), "Worker not assigned");
        require(totalCumulativeAmount > session.claimedAmount, "Nothing new to settle");
        require(totalCumulativeAmount <= session.maxDeposit, "Exceeds max deposit");
        // Third pass, Medium 1: only the worker may choose which voucher to
        // cash. Anyone else (in practice the requester) may only submit a
        // voucher for the full budget, which cannot undercut any voucher the
        // worker holds. Otherwise the requester could close the session with
        // a small final voucher and void a larger one already handed over.
        require(
            caller == session.worker || totalCumulativeAmount == session.maxDeposit,
            "Only worker can settle partial"
        );

        require(
            _isValidVoucherSigner(
                session.requester,
                getVoucherHash(sessionId, session.generation, session.worker, totalCumulativeAmount, isFinal, tip20Memo),
                signature
            ),
            "Invalid voucher signature"
        );

        // Fee on the cumulative total minus fee already taken: no rounding drift.
        uint256 feeAmount = (totalCumulativeAmount * session.feeBps) / MAX_BPS
            - (session.claimedAmount * session.feeBps) / MAX_BPS;
        uint256 netWorkerAmount = (totalCumulativeAmount - session.claimedAmount) - feeAmount;
        bool closes = isFinal || totalCumulativeAmount == session.maxDeposit;
        uint256 refundAmount = closes ? session.maxDeposit - totalCumulativeAmount : 0;

        session.claimedAmount = totalCumulativeAmount;
        if (closes) session.state = SessionState.SETTLED;

        if (creditWorker) {
            if (netWorkerAmount > 0) {
                claimable[session.token][session.worker] += netWorkerAmount;
                emit ClaimableCredited(session.token, session.worker, netWorkerAmount);
            }
        } else {
            _pay(session.token, session.worker, netWorkerAmount, tip20Memo);
        }
        if (feeAmount > 0) _pay(session.token, session.feeRecipient, feeAmount, tip20Memo);
        if (refundAmount > 0) _pay(session.token, session.requester, refundAmount, "REFUND");

        emit SessionSettled(
            sessionId,
            session.requester,
            session.worker,
            totalCumulativeAmount,
            netWorkerAmount,
            feeAmount,
            refundAmount,
            tip20Memo
        );
    }

    /**
     * @notice Refunds the unclaimed remainder after expiry + grace (M1).
     * Partial settlements already paid stay paid.
     */
    function refundExpiredSession(bytes32 sessionId) external nonReentrant {
        Session storage session = sessions[sessionId];
        require(session.state == SessionState.OPEN, "Session not open");
        require(
            block.timestamp > uint256(session.expiryTimestamp) + SETTLEMENT_GRACE,
            "Session not expired"
        );
        session.state = SessionState.REFUNDED;
        uint256 refundAmount = session.maxDeposit - session.claimedAmount;
        if (refundAmount > 0) _pay(session.token, session.requester, refundAmount, "EXPIRED_REFUND");
        emit SessionRefunded(sessionId, session.requester, refundAmount);
    }

    /**
     * @notice Requester cancels and refunds the budget in one transaction,
     * either before any worker is assigned or when the assigned claim is
     * stale (no settlement within CLAIM_TIMEOUT of claiming). Atomic
     * reset+cancel closes the squatter re-claim loop: with separate reset
     * and cancel transactions, a squatter re-claiming between them renewed
     * the 7-day lock indefinitely (second-pass Medium 1). Once any amount
     * has settled, cancellation is no longer possible; the requester
     * force-closes with a final voucher instead.
     */
    function cancelSession(bytes32 sessionId) external nonReentrant {
        Session storage session = sessions[sessionId];
        require(session.state == SessionState.OPEN, "Session not open");
        require(msg.sender == session.requester, "Only requester");
        require(session.claimedAmount == 0, "Already settling");
        require(
            session.worker == address(0)
                || block.timestamp > uint256(session.claimedAt) + CLAIM_TIMEOUT,
            "Worker already assigned"
        );
        session.state = SessionState.REFUNDED;
        uint256 refundAmount = session.maxDeposit - session.claimedAmount;
        if (refundAmount > 0) _pay(session.token, session.requester, refundAmount, "CANCELLED_REFUND");
        emit SessionCancelled(sessionId, session.requester, refundAmount);
    }

    function claimSession(bytes32 sessionId) external nonReentrant {
        _claim(sessionId, msg.sender);
    }

    /// @notice claimSession for `worker`, authorized by the worker's signature.
    function claimSessionBySig(
        bytes32 sessionId,
        address worker,
        uint256 nonce,
        uint256 deadline,
        bytes memory workerSignature
    ) external nonReentrant {
        require(worker != address(0), "Invalid worker");
        bytes32 structHash = keccak256(
            abi.encode(CLAIM_TYPEHASH, sessionId, sessions[sessionId].generation, worker, nonce, deadline)
        );
        _useWorkerAuthorization(worker, structHash, nonce, deadline, workerSignature);
        _claim(sessionId, worker);
    }

    function _claim(bytes32 sessionId, address worker) internal {
        Session storage session = sessions[sessionId];
        require(session.state == SessionState.OPEN, "Session not open");
        require(block.timestamp <= session.expiryTimestamp, "Session expired");
        require(session.worker == address(0), "Worker already assigned");
        require(worker != session.requester, "Requester cannot claim");
        require(worker != address(this), "Worker cannot be escrow");
        session.worker = worker;
        session.claimedAt = uint64(block.timestamp);
        emit SessionWorkerAssigned(sessionId, worker);
    }

    /// @notice Worker gives up the claim before any settlement (H3).
    function releaseClaim(bytes32 sessionId) external nonReentrant {
        _releaseClaim(sessionId, msg.sender);
    }

    /// @notice releaseClaim authorized by the assigned worker's signature.
    function releaseClaimBySig(
        bytes32 sessionId,
        uint256 nonce,
        uint256 deadline,
        bytes memory workerSignature
    ) external nonReentrant {
        Session storage session = sessions[sessionId];
        address worker = session.worker;
        require(worker != address(0), "Worker not assigned");
        bytes32 structHash = keccak256(
            abi.encode(RELEASE_TYPEHASH, sessionId, session.generation, worker, nonce, deadline)
        );
        _useWorkerAuthorization(worker, structHash, nonce, deadline, workerSignature);
        _releaseClaim(sessionId, worker);
    }

    function _releaseClaim(bytes32 sessionId, address caller) internal {
        Session storage session = sessions[sessionId];
        require(session.state == SessionState.OPEN, "Session not open");
        require(caller == session.worker, "Only worker");
        require(session.claimedAmount == 0, "Already settling");
        address worker = session.worker;
        session.worker = address(0);
        session.claimedAt = 0;
        emit SessionClaimReleased(sessionId, worker);
    }

    /**
     * @notice Requester resets a claim that produced no settlement within
     * CLAIM_TIMEOUT of claiming, so a squatter cannot lock the budget (H3).
     */
    function resetStaleClaim(bytes32 sessionId) external nonReentrant {
        Session storage session = sessions[sessionId];
        require(session.state == SessionState.OPEN, "Session not open");
        require(msg.sender == session.requester, "Only requester");
        require(session.worker != address(0), "Worker not assigned");
        require(session.claimedAmount == 0, "Already settling");
        require(block.timestamp > uint256(session.claimedAt) + CLAIM_TIMEOUT, "Claim not stale");
        address worker = session.worker;
        session.worker = address(0);
        session.claimedAt = 0;
        emit SessionClaimReleased(sessionId, worker);
    }

    /// @notice Withdraw pull-payment fallback balance to self (M2).
    function withdrawClaimable(address token) external nonReentrant {
        _withdrawClaimable(token, msg.sender, msg.sender);
    }

    /// @notice Withdraw to an alternate address, e.g. if this address is
    /// blacklisted by the token (M2).
    function withdrawClaimableTo(address token, address to) external nonReentrant {
        require(to != address(0), "Invalid recipient");
        _withdrawClaimable(token, msg.sender, to);
    }

    /// @notice withdrawClaimableTo for `account`, authorized by its signature.
    function withdrawClaimableBySig(
        address token,
        address account,
        address to,
        uint256 nonce,
        uint256 deadline,
        bytes memory accountSignature
    ) external nonReentrant {
        require(account != address(0), "Invalid account");
        require(to != address(0), "Invalid recipient");
        bytes32 structHash = keccak256(abi.encode(WITHDRAW_TYPEHASH, token, account, to, nonce, deadline));
        _useWorkerAuthorization(account, structHash, nonce, deadline, accountSignature);
        _withdrawClaimable(token, account, to);
    }

    function _withdrawClaimable(address token, address account, address to) internal {
        uint256 amount = claimable[token][account];
        require(amount > 0, "Nothing claimable");
        claimable[token][account] = 0;
        uint256 delivered = _attemptPay(token, to, amount, "CLAIMABLE");
        require(delivered > 0, "Transfer failed");
        // Partial delivery keeps the remainder claimable instead of
        // reverting (which would also roll back the part that moved).
        if (delivered < amount) {
            claimable[token][account] = amount - delivered;
        }
        emit ClaimableWithdrawn(token, account, to, delivered);
    }

    /// @notice EIP-712 digest for a worker authorization's struct hash.
    function hashTypedData(bytes32 structHash) public view returns (bytes32) {
        return keccak256(abi.encodePacked("\x19\x01", _domainSeparator(), structHash));
    }

    /**
     * @dev Checks and consumes a signed worker authorization. The nonce is
     * marked used before the action runs; the whole call reverts if the
     * action fails, so a failed action never burns the nonce.
     */
    function _useWorkerAuthorization(
        address signer,
        bytes32 structHash,
        uint256 nonce,
        uint256 deadline,
        bytes memory signature
    ) internal {
        require(block.timestamp <= deadline, "Authorization expired");
        require(!workerNonceUsed[signer][nonce], "Nonce already used");
        require(_isValidVoucherSigner(signer, hashTypedData(structHash), signature), "Invalid worker signature");
        workerNonceUsed[signer][nonce] = true;
        emit WorkerNonceUsed(signer, nonce);
    }

    function _isValidVoucherSigner(address requester, bytes32 digest, bytes memory signature)
        internal
        view
        returns (bool)
    {
        if (requester.code.length > 0) {
            try IERC1271(requester).isValidSignature(digest, signature) returns (bytes4 magic) {
                return magic == IERC1271.isValidSignature.selector;
            } catch {
                return false;
            }
        }
        return _recoverSigner(digest, signature) == requester;
    }

    function _recoverSigner(bytes32 digest, bytes memory sig) internal pure returns (address) {
        if (sig.length != 65) return address(0);
        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly {
            r := mload(add(sig, 32))
            s := mload(add(sig, 64))
            v := byte(0, mload(add(sig, 96)))
        }
        if (v != 27 && v != 28) return address(0);
        if (uint256(s) > 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0) {
            return address(0);
        }
        return ecrecover(digest, v, r, s);
    }

    /// @notice Pay, or credit a claimable balance for whatever part of the
    /// leg did not actually leave the escrow, so one blocked recipient
    /// cannot block the other legs (M2).
    function _pay(address token, address to, uint256 amount, bytes memory memo) internal {
        if (amount == 0) return;
        uint256 delivered = _attemptPay(token, to, amount, memo);
        if (delivered < amount) {
            uint256 shortfall = amount - delivered;
            claimable[token][to] += shortfall;
            emit ClaimableCredited(token, to, shortfall);
        }
    }

    /**
     * @notice One payout attempt, measured by the escrow's own balance
     * delta rather than the token's return value (second-pass Medium 2).
     * A token that moves funds but returns false is treated as paid, so it
     * cannot also mint a claimable credit and drain other sessions; a
     * token that returns true but moves nothing (or only part) credits
     * only the shortfall. Measuring the escrow's balance, not the
     * recipient's, keeps recipient-hook tokens safe (H4): a hook that
     * forwards the payment onward still shows a full escrow debit, and a
     * hook that sends funds back into the escrow has genuinely returned
     * them, so crediting that amount as claimable nets to one payment.
     * Donating into the escrow mid-call to fake a shortfall likewise nets
     * out: the credit equals the donation. Returns the amount delivered,
     * clamped to `amount`. If the token's balanceOf is unreadable, falls
     * back to trusting the transfer's return value.
     */
    function _attemptPay(address token, address to, uint256 amount, bytes memory memo)
        internal
        returns (uint256 delivered)
    {
        (bool balanceOk, uint256 beforeBalance) = _escrowBalance(token);
        bool reportedOk = _tryPay(token, to, amount, memo);
        if (!balanceOk) return reportedOk ? amount : 0;
        (bool afterOk, uint256 afterBalance) = _escrowBalance(token);
        if (!afterOk) return reportedOk ? amount : 0;
        if (afterBalance >= beforeBalance) return 0;
        uint256 debit = beforeBalance - afterBalance;
        return debit > amount ? amount : debit;
    }

    function _escrowBalance(address token) internal view returns (bool ok, uint256 balance) {
        try ITIP20(token).balanceOf(address(this)) returns (uint256 value) {
            return (true, value);
        } catch {
            return (false, 0);
        }
    }

    /**
     * @notice Single transfer attempt. Memo support comes from the owner-set
     * per-token flag, never from balance-delta inference, so a recipient
     * hook cannot manufacture a second payment (H4). A memo-flagged token
     * gets exactly one attempt via transferWithMemo and no plain-transfer
     * retry: a call that moved funds and then reverted must never be
     * retried. Delivery is measured by _attemptPay, not by this return
     * value alone.
     */
    function _tryPay(address token, address to, uint256 amount, bytes memory memo) internal returns (bool) {
        if (tokenMemoSupport[token]) {
            (bool success, bytes memory data) = token.call(
                abi.encodeWithSelector(ITIP20.transferWithMemo.selector, to, amount, memo)
            );
            return success && _returnOk(data);
        }
        (bool ok, bytes memory ret) = token.call(
            abi.encodeWithSelector(ITIP20.transfer.selector, to, amount)
        );
        return ok && _returnOk(ret);
    }

    function _returnOk(bytes memory data) internal pure returns (bool) {
        if (data.length == 0) return true;
        if (data.length < 32) return false;
        // Decode as uint256: decoding as bool reverts on non-bool payloads
        // returned by real TIP-20 predeploys.
        return abi.decode(data, (uint256)) == 1;
    }

    function setSupportedToken(address token, bool supported) external onlyOwner {
        _setSupportedToken(token, supported, false);
    }

    function setSupportedToken(address token, bool supported, bool memoSupport) external onlyOwner {
        _setSupportedToken(token, supported, memoSupport);
    }

    function _setSupportedToken(address token, bool supported, bool memoSupport) internal {
        require(token != address(0), "Invalid token");
        require(!supported || token.code.length > 0, "Token has no code");
        supportedTokens[token] = supported;
        tokenMemoSupport[token] = supported && memoSupport;
        emit SupportedTokenUpdated(token, supported, tokenMemoSupport[token]);
    }

    function setFeeRecipient(address _newRecipient) external onlyOwner {
        require(_newRecipient != address(0), "Invalid recipient");
        require(_newRecipient != address(this), "Fee recipient cannot be escrow");
        feeRecipient = _newRecipient;
        emit FeeRecipientUpdated(_newRecipient);
    }

    function setProtocolFeeBps(uint16 _newFeeBps) external onlyOwner {
        require(_newFeeBps <= 1000, "Fee cannot exceed 10%");
        protocolFeeBps = _newFeeBps;
        emit ProtocolFeeUpdated(_newFeeBps);
    }

    /// @notice Two-step ownership transfer (M6).
    function transferOwnership(address newOwner) external onlyOwner {
        require(newOwner != address(0), "Invalid owner");
        pendingOwner = newOwner;
        emit OwnershipTransferStarted(owner, newOwner);
    }

    function acceptOwnership() external {
        require(msg.sender == pendingOwner, "Only pending owner");
        emit OwnershipTransferred(owner, pendingOwner);
        owner = pendingOwner;
        pendingOwner = address(0);
    }

    function getSessionCount() external view returns (uint256) {
        return sessionIds.length;
    }
}
