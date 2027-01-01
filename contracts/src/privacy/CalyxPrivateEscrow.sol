// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./CalyxShieldedPoolV3.sol";
import "./ProofEnvelopeLib.sol";

interface IPrivateEscrowToken {
    function balanceOf(address account) external view returns (uint256);

    function transfer(address to, uint256 amount) external returns (bool);

    function transferFrom(address from, address to, uint256 amount) external returns (bool);

    function approve(address spender, uint256 amount) external returns (bool);
}

/**
 * @title CalyxPrivateEscrow
 * @notice Private session layer over CalyxShieldedPoolV3. One session is
 * funded by one pool deposit locked to this contract with a per-session lock
 * id. Settlement submits a proof envelope whose public inputs spend that
 * locked note; the pool checks the lock record and this contract enforces the
 * session state machine, worker binding, budget bounds and purpose.
 *
 * Discovery modes:
 *  - Invite: inviteHash = keccak256(abi.encode(worker, salt)). Session details
 *    and that salt stay off-chain; the intended worker accepts with the salt.
 *  - Market: public min/max budget band and metadata hash. A worker claims an
 *    Open session directly.
 *
 * Lifecycle:
 *  - createSession: pull budget tokens and call pool.depositLocked with
 *    lockId = sessionLockId(sessionId). Commitment must be built with
 *    lock = address(this) and that lockId; the full Spend proof enforces it.
 *  - acceptInvite / claimSession: Open -> Active with a worker address.
 *  - settleSession: Active -> Settled via pool.spend. A public payout must pay
 *    the assigned worker; a private in-pool payout must create an output leaf.
 *    The envelope purpose must be "escrow:settle".
 *  - cancelOpenSession: requester refunds an unaccepted Open session through
 *    the pool's delayed lock-only refund.
 *  - reclaimExpiredSession: anyone may trigger the same refund to the
 *    requester after expiry (pool refund delay still applies).
 *
 * Limitations (documented in docs/privacy/THREAT_MODEL.md): this contract is
 * not deployed, no Spend verifier exists, and tests use MockContextVerifier.
 * Deposit amounts, session participants, metadata hashes, timing and any
 * public payout are still visible on-chain. The lock id binds this contract's
 * session state to the note commitment; the unbuilt full Spend relation must
 * enforce the commitment opening and value conservation.
 */
contract CalyxPrivateEscrow {
    enum SessionMode {
        Invite,
        Market
    }

    enum SessionState {
        Open,
        Active,
        Settled,
        Refunded
    }

    struct Session {
        SessionMode mode;
        SessionState state;
        address requester;
        address worker;
        address token;
        uint256 budget;
        uint256 minBudget;
        uint256 maxBudget;
        bytes32 commitment;
        uint256 leafIndex;
        bytes32 inviteHash;
        bytes32 metadataHash;
        uint64 expiry;
        uint64 createdAt;
        uint64 settledAt;
        bytes32 settledNullifier;
        uint256 paidAmount;
        uint256 feeAmount;
    }

    uint256 public constant SPEND_INPUTS = 12;
    bytes32 public constant SETTLE_PURPOSE = keccak256("escrow:settle");
    bytes32 public constant ZERO32 = bytes32(0);

    CalyxShieldedPoolV3 public immutable pool;

    uint256 public sessionCount;
    mapping(uint256 => Session) internal _sessions;
    mapping(bytes32 => bool) public nullifierRecorded;
    bool private _locked;

    event SessionOpened(
        uint256 indexed sessionId,
        SessionMode indexed mode,
        address indexed requester,
        address token,
        uint256 budget,
        uint256 minBudget,
        uint256 maxBudget,
        bytes32 commitment,
        uint256 leafIndex,
        bytes32 inviteHash,
        bytes32 metadataHash,
        uint64 expiry
    );
    event SessionJoined(uint256 indexed sessionId, SessionMode indexed mode, address indexed worker);
    event SessionSettled(
        uint256 indexed sessionId,
        address indexed worker,
        bytes32 indexed nullifier,
        uint256 withdrawAmount,
        uint256 feeAmount,
        bytes32 outputLeaf0,
        bytes32 outputLeaf1
    );
    event SessionRefunded(
        uint256 indexed sessionId,
        address indexed requester,
        address indexed caller,
        uint256 amount
    );

    modifier nonReentrant() {
        require(!_locked, "reentrant");
        _locked = true;
        _;
        _locked = false;
    }

    constructor(address pool_) {
        // DEPRECATED local prototype. Known H6 issues: commitment/worker
        // binding and squat-locking. Superseded by explicit Pass custody.
        require(block.chainid == 31337, "local prototype only");
        require(pool_ != address(0), "pool");
        pool = CalyxShieldedPoolV3(pool_);
    }

    /// @notice Deterministic non-zero lock id for a session. Session #0 maps to 1.
    function sessionLockId(uint256 sessionId) public pure returns (bytes32) {
        return bytes32(sessionId + 1);
    }

    function inviteHashOf(address worker, bytes32 salt) public pure returns (bytes32) {
        return keccak256(abi.encode(worker, salt));
    }

    function getSession(uint256 sessionId) external view returns (Session memory) {
        return _sessions[sessionId];
    }

    /**
     * @notice Opens a private escrow session funded by one locked pool note.
     * Caller must approve this contract for `budget` of the pool token.
     * `commitment` must use lock = address(this) and
     * lockId = sessionLockId(sessionCount). Invite sessions supply a non-zero
     * `inviteHash`; Market sessions supply a public budget band and zero
     * `inviteHash`. `expiry` must be in the future.
     */
    function createSession(
        SessionMode mode,
        uint256 budget,
        uint256 minBudget,
        uint256 maxBudget,
        bytes32 commitment,
        bytes32 label,
        bytes32 inviteHash,
        uint64 expiry,
        bytes32 metadataHash
    ) external nonReentrant returns (uint256 sessionId) {
        require(budget > 0, "budget");
        require(commitment != bytes32(0), "commitment");
        require(expiry > block.timestamp, "expiry");
        if (mode == SessionMode.Invite) {
            require(inviteHash != bytes32(0), "invite hash");
        } else {
            require(mode == SessionMode.Market, "mode");
            require(inviteHash == bytes32(0), "invite hash");
            require(minBudget > 0 && maxBudget >= minBudget, "band");
            require(budget >= minBudget && budget <= maxBudget, "band");
        }

        sessionId = sessionCount;
        bytes32 lockId = sessionLockId(sessionId);
        address tokenAddress = address(pool.token());
        IPrivateEscrowToken token = IPrivateEscrowToken(tokenAddress);

        uint256 beforeBalance = token.balanceOf(address(this));
        _safeTransferFrom(token, msg.sender, address(this), budget);
        require(token.balanceOf(address(this)) - beforeBalance == budget, "short transfer");

        _safeApprove(token, address(pool), budget);
        uint256 leafIndex = pool.depositLocked(budget, commitment, label, lockId);
        _safeApprove(token, address(pool), 0);

        sessionCount = sessionId + 1;
        _sessions[sessionId] = Session({
            mode: mode,
            state: SessionState.Open,
            requester: msg.sender,
            worker: address(0),
            token: tokenAddress,
            budget: budget,
            minBudget: minBudget,
            maxBudget: maxBudget,
            commitment: commitment,
            leafIndex: leafIndex,
            inviteHash: inviteHash,
            metadataHash: metadataHash,
            expiry: expiry,
            createdAt: uint64(block.timestamp),
            settledAt: 0,
            settledNullifier: bytes32(0),
            paidAmount: 0,
            feeAmount: 0
        });

        emit SessionOpened(
            sessionId,
            mode,
            msg.sender,
            tokenAddress,
            budget,
            minBudget,
            maxBudget,
            commitment,
            leafIndex,
            inviteHash,
            metadataHash,
            expiry
        );
    }

    /// @notice Accepts an Invite session with the salted worker proof.
    function acceptInvite(uint256 sessionId, bytes32 salt) external {
        Session storage session = _sessions[sessionId];
        require(session.requester != address(0), "no session");
        require(session.mode == SessionMode.Invite, "not invite");
        require(session.state == SessionState.Open, "not open");
        require(block.timestamp <= session.expiry, "expired");
        require(inviteHashOf(msg.sender, salt) == session.inviteHash, "not invitee");
        _join(sessionId, session);
    }

    /// @notice Claims an Open Market session as its worker.
    function claimSession(uint256 sessionId) external {
        Session storage session = _sessions[sessionId];
        require(session.requester != address(0), "no session");
        require(session.mode == SessionMode.Market, "not market");
        require(session.state == SessionState.Open, "not open");
        require(block.timestamp <= session.expiry, "expired");
        require(msg.sender != session.requester, "requester");
        _join(sessionId, session);
    }

    function _join(uint256 sessionId, Session storage session) internal {
        session.worker = msg.sender;
        session.state = SessionState.Active;
        emit SessionJoined(sessionId, session.mode, msg.sender);
    }

    /**
     * @notice Settles an Active session by spending its locked pool note.
     * The envelope must be bound to the pool, this contract's lock, this
     * session's lock id and deposit leaf index, and purpose "escrow:settle".
     * A public withdrawal must pay the assigned worker; an in-pool settlement
     * must create at least one output leaf. The proof statement itself must
     * open the commitment and conserve value; this contract checks bounds.
     */
    function settleSession(uint256 sessionId, ProofEnvelopeLib.ProofEnvelope calldata envelope)
        external
        nonReentrant
        returns (bytes32 nullifier)
    {
        Session storage session = _sessions[sessionId];
        require(session.requester != address(0), "no session");
        require(session.state == SessionState.Active, "not active");
        require(block.timestamp <= session.expiry, "expired");
        require(keccak256(bytes(envelope.purpose)) == SETTLE_PURPOSE, "purpose");

        bytes32[] calldata inputs = envelope.publicInputs;
        require(inputs.length == SPEND_INPUTS, "inputs");
        require(uint256(inputs[9]) == uint256(uint160(address(this))), "lock");
        require(inputs[10] == sessionLockId(sessionId), "lock id");
        require(uint256(inputs[11]) == session.leafIndex, "leaf index");

        uint256 withdrawAmount = uint256(inputs[5]);
        uint256 fee = uint256(inputs[7]);
        require(withdrawAmount + fee <= session.budget, "amount");

        bytes32 outputLeaf0 = inputs[3];
        bytes32 outputLeaf1 = inputs[4];
        if (withdrawAmount > 0) {
            require(uint256(inputs[6]) == uint256(uint160(session.worker)), "recipient");
        } else {
            require(fee == 0, "fee");
            require(uint256(inputs[6]) == 0, "recipient");
            require(outputLeaf0 != bytes32(0) || outputLeaf1 != bytes32(0), "no output");
        }
        if (outputLeaf0 == bytes32(0) && outputLeaf1 == bytes32(0)) {
            require(withdrawAmount + fee == session.budget, "not full settlement");
        }

        nullifier = inputs[1];
        require(!nullifierRecorded[nullifier], "nullifier recorded");
        nullifier = pool.spend(envelope);
        nullifierRecorded[nullifier] = true;

        session.state = SessionState.Settled;
        session.settledAt = uint64(block.timestamp);
        session.settledNullifier = nullifier;
        session.paidAmount = withdrawAmount;
        session.feeAmount = fee;
        emit SessionSettled(
            sessionId,
            session.worker,
            nullifier,
            withdrawAmount,
            fee,
            outputLeaf0,
            outputLeaf1
        );
    }

    /**
     * @notice Requester cancels an Open session through the pool's lock-only
     * delayed refund. Once a worker has joined the session, the requester
     * must wait for expiry reclaim instead of cancelling unilaterally.
     */
    function cancelOpenSession(uint256 sessionId) external nonReentrant {
        Session storage session = _sessions[sessionId];
        require(session.requester != address(0), "no session");
        require(session.requester == msg.sender, "not requester");
        require(session.state == SessionState.Open, "not open");
        _refund(sessionId, session, msg.sender);
    }

    /**
     * @notice Reclaims an Open or Active session after expiry. Callable by
     * anyone; the refund always goes to the requester. The pool's own refund
     * delay still applies based on deposit time.
     */
    function reclaimExpiredSession(uint256 sessionId) external nonReentrant {
        Session storage session = _sessions[sessionId];
        require(session.requester != address(0), "no session");
        require(block.timestamp > session.expiry, "not expired");
        require(
            session.state == SessionState.Open || session.state == SessionState.Active,
            "not reclaimable"
        );
        _refund(sessionId, session, msg.sender);
    }

    function _refund(uint256 sessionId, Session storage session, address caller) internal {
        address requester = session.requester;
        IPrivateEscrowToken token = IPrivateEscrowToken(session.token);
        uint256 beforeBalance = token.balanceOf(address(this));
        uint256 returned = pool.refundLockedDeposit(session.leafIndex);
        uint256 received = token.balanceOf(address(this)) - beforeBalance;
        require(returned == session.budget && received == session.budget, "unexpected return");
        session.state = SessionState.Refunded;
        _safeTransfer(token, requester, received);
        emit SessionRefunded(sessionId, requester, caller, received);
    }

    function _safeTransfer(IPrivateEscrowToken token, address to, uint256 amount) internal {
        (bool ok, bytes memory data) = address(token).call(
            abi.encodeWithSelector(IPrivateEscrowToken.transfer.selector, to, amount)
        );
        require(ok && (data.length == 0 || abi.decode(data, (bool))), "transfer failed");
    }

    function _safeTransferFrom(IPrivateEscrowToken token, address from, address to, uint256 amount) internal {
        (bool ok, bytes memory data) = address(token).call(
            abi.encodeWithSelector(IPrivateEscrowToken.transferFrom.selector, from, to, amount)
        );
        require(ok && (data.length == 0 || abi.decode(data, (bool))), "transferFrom failed");
    }

    function _safeApprove(IPrivateEscrowToken token, address spender, uint256 amount) internal {
        (bool ok, bytes memory data) = address(token).call(
            abi.encodeWithSelector(IPrivateEscrowToken.approve.selector, spender, amount)
        );
        require(ok && (data.length == 0 || abi.decode(data, (bool))), "approve failed");
    }
}
