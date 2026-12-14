// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./interfaces/ITIP20.sol";

/**
 * @title CalyxEscrow
 * @notice Protocol smart contract for managing Tempo Machine Payments Protocol (MPP) Session Intents.
 * Requester agents lock max deposits in stablecoins; worker agents receive streaming vouchers off-chain
 * and settle accumulated vouchers on-chain with sub-second finality and TIP-20 memos.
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
    }

    address public owner;
    address public feeRecipient;
    uint16 public protocolFeeBps = 150; // 1.5% (150 BPS)
    uint16 public constant MAX_BPS = 10000;
    mapping(address => bool) public supportedTokens;
    bool private _entered;

    mapping(bytes32 => Session) public sessions;
    bytes32[] public sessionIds;

    event SessionWorkerAssigned(bytes32 indexed sessionId, address indexed worker);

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

    event SessionRefunded(
        bytes32 indexed sessionId,
        address indexed requester,
        uint256 refundedAmount
    );

    event FeeRecipientUpdated(address newRecipient);
    event ProtocolFeeUpdated(uint16 newFeeBps);
    event SupportedTokenUpdated(address indexed token, bool supported);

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
        owner = msg.sender;
        feeRecipient = _feeRecipient;
    }

    /**
     * @notice Opens a new MPP Session intent with locked stablecoin collateral.
     */
    function openSession(
        bytes32 sessionId,
        address worker,
        address token,
        uint256 maxDeposit,
        uint64 durationSeconds,
        bytes32 taskHash
    ) external nonReentrant returns (bytes32) {
        require(sessions[sessionId].state == SessionState.NONE, "Session ID exists");
        require(worker != msg.sender, "Requester cannot be worker");
        require(token != address(0), "Invalid token");
        require(supportedTokens[token], "Unsupported token");
        require(maxDeposit > 0, "Deposit must be > 0");
        require(durationSeconds >= 60, "Duration must be >= 60s");
        require(durationSeconds <= 365 days, "Duration exceeds one year");
        uint256 expiry = block.timestamp + durationSeconds;
        require(expiry <= type(uint64).max, "Expiry overflow");
        uint64 expiryTimestamp = uint64(expiry);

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
            feeBps: protocolFeeBps
        });

        sessionIds.push(sessionId);

        // Pull stablecoins into escrow from requester
        bool success = ITIP20(token).transferFrom(msg.sender, address(this), maxDeposit);
        require(success, "Token transfer failed");

        emit SessionOpened(
            sessionId,
            msg.sender,
            worker,
            token,
            maxDeposit,
            expiryTimestamp,
            taskHash
        );

        return sessionId;
    }

    /**
     * @notice Computes the signed voucher digest, binding the settlement memo to the requester signature.
     */
    function getVoucherHash(
        bytes32 sessionId,
        uint256 cumulativeAmount,
        bytes memory tip20Memo
    ) public view returns (bytes32) {
        return keccak256(
            abi.encodePacked(
                "\x19Ethereum Signed Message:\n32",
                keccak256(
                    abi.encodePacked(
                        sessionId,
                        cumulativeAmount,
                        keccak256(tip20Memo),
                        address(this),
                        block.chainid
                    )
                )
            )
        );
    }

    /**
     * @notice Settles an active MPP session using a valid off-chain signed voucher.
     */
    function settleSession(
        bytes32 sessionId,
        uint256 totalCumulativeAmount,
        bytes memory signature,
        bytes memory tip20Memo
    ) external nonReentrant {
        Session storage session = sessions[sessionId];
        require(session.state == SessionState.OPEN, "Session not open");
        require(block.timestamp <= session.expiryTimestamp, "Session expired");
        require(session.worker != address(0), "Worker not assigned");
        require(totalCumulativeAmount > 0, "Cumulative amount must be > 0");
        require(totalCumulativeAmount <= session.maxDeposit, "Exceeds max deposit");

        // Verify signature from requester
        bytes32 voucherHash = getVoucherHash(sessionId, totalCumulativeAmount, tip20Memo);
        address signer = recoverSigner(voucherHash, signature);
        require(signer == session.requester, "Invalid voucher signature");

        session.claimedAmount = totalCumulativeAmount;
        session.state = SessionState.SETTLED;

        // Calculate protocol fee and net payout
        uint256 feeAmount = (totalCumulativeAmount * session.feeBps) / MAX_BPS;
        uint256 netWorkerAmount = totalCumulativeAmount - feeAmount;
        uint256 refundAmount = session.maxDeposit - totalCumulativeAmount;

        // Execute payouts using TIP-20 memo if supported, falling back to standard transfer
        _safeTransferWithMemo(session.token, session.worker, netWorkerAmount, tip20Memo);

        if (feeAmount > 0) {
            _safeTransferWithMemo(session.token, feeRecipient, feeAmount, tip20Memo);
        }

        if (refundAmount > 0) {
            _safeTransferWithMemo(session.token, session.requester, refundAmount, "REFUND");
        }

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
     * @notice Refunds locked deposit to requester if the session expires without full settlement.
     */
    function refundExpiredSession(bytes32 sessionId) external nonReentrant {
        Session storage session = sessions[sessionId];
        require(session.state == SessionState.OPEN, "Session not open");
        require(block.timestamp > session.expiryTimestamp, "Session not expired");

        session.state = SessionState.REFUNDED;
        uint256 refundAmount = session.maxDeposit;

        _safeTransferWithMemo(session.token, session.requester, refundAmount, "EXPIRED_REFUND");

        emit SessionRefunded(sessionId, session.requester, refundAmount);
    }

    function claimSession(bytes32 sessionId) external nonReentrant {
        Session storage session = sessions[sessionId];
        require(session.state == SessionState.OPEN, "Session not open");
        require(block.timestamp <= session.expiryTimestamp, "Session expired");
        require(session.worker == address(0), "Worker already assigned");
        require(msg.sender != session.requester, "Requester cannot claim");
        session.worker = msg.sender;
        emit SessionWorkerAssigned(sessionId, msg.sender);
    }

    function recoverSigner(bytes32 _ethSignedMessageHash, bytes memory _sig) internal pure returns (address) {
        require(_sig.length == 65, "Invalid signature length");

        bytes32 r;
        bytes32 s;
        uint8 v;

        assembly {
            r := mload(add(_sig, 32))
            s := mload(add(_sig, 64))
            v := byte(0, mload(add(_sig, 96)))
        }

        require(v == 27 || v == 28, "Invalid signature v");
        require(uint256(s) <= 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0, "Invalid signature s");
        return ecrecover(_ethSignedMessageHash, v, r, s);
    }

    function _safeTransferWithMemo(address token, address to, uint256 amount, bytes memory memo) internal {
        uint256 beforeBalance = ITIP20(token).balanceOf(to);

        (bool success, bytes memory data) = token.call(
            abi.encodeWithSelector(ITIP20.transferWithMemo.selector, to, amount, memo)
        );

        bool returnOk = false;
        if (success) {
            if (data.length == 0) {
                returnOk = true;
            } else if (data.length >= 32) {
                // Decode the first word as uint256. Decoding as bool would revert on
                // custom error payloads returned by real TIP-20 predeploys.
                returnOk = abi.decode(data, (uint256)) == 1;
            }
        }

        uint256 afterMemoBalance = ITIP20(token).balanceOf(to);
        if (success && returnOk && afterMemoBalance == beforeBalance + amount) {
            return;
        }

        // Never retry a transfer if the memo call changed balances: that could pay twice.
        require(afterMemoBalance == beforeBalance, "Memo transfer partially executed");

        bool standardSuccess = ITIP20(token).transfer(to, amount);
        require(standardSuccess, "Transfer failed");
        require(ITIP20(token).balanceOf(to) == beforeBalance + amount, "Transfer amount mismatch");
    }

    function setSupportedToken(address token, bool supported) external onlyOwner {
        require(token != address(0), "Invalid token");
        supportedTokens[token] = supported;
        emit SupportedTokenUpdated(token, supported);
    }

    function setFeeRecipient(address _newRecipient) external onlyOwner {
        require(_newRecipient != address(0), "Invalid recipient");
        feeRecipient = _newRecipient;
        emit FeeRecipientUpdated(_newRecipient);
    }

    function setProtocolFeeBps(uint16 _newFeeBps) external onlyOwner {
        require(_newFeeBps <= 1000, "Fee cannot exceed 10%");
        protocolFeeBps = _newFeeBps;
        emit ProtocolFeeUpdated(_newFeeBps);
    }

    function getSessionCount() external view returns (uint256) {
        return sessionIds.length;
    }
}
