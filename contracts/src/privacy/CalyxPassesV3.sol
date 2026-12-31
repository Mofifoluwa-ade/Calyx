// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./CalyxShieldedPoolV3.sol";
import "./ProofEnvelopeLib.sol";

interface IPassTokenV3 {
    function balanceOf(address account) external view returns (uint256);

    function transfer(address to, uint256 amount) external returns (bool);

    function transferFrom(address from, address to, uint256 amount) external returns (bool);

    function approve(address spender, uint256 amount) external returns (bool);
}

/**
 * @title CalyxPassesV3
 * @notice Pass layer over CalyxShieldedPoolV3. A Pass is a value-backed pool
 * deposit locked to this contract, plus public metadata (kind, creator,
 * optional salted recipient hash, expiry, metadata hash). The note preimage,
 * Pass handoff secrets and proof witness stay off-chain.
 *
 * Lifecycle:
 *  - createPass: pull the token, deposit it as a locked pool note, record Pass.
 *  - acceptPass: Open -> Accepted (recipient salt required when bound).
 *  - redeemPass: Accepted -> Redeemed by submitting the recipient's proof
 *    envelope. The contract checks that the envelope is locked to this
 *    contract, this Pass id and this deposit leaf, then calls pool.spend.
 *    Anyone holding the note witness can submit a valid envelope, so an
 *    accepted Pass is not permanently locked and a relayer can submit for the
 *    recipient without changing the statement.
 *  - ragequitPass: creator refunds an Open Pass through the pool's lock-only
 *    delayed refund path. ASP label approval cannot block it in v3.
 *  - reclaimExpiredPass: after a non-zero expiry, an Open or Accepted Pass can
 *    be refunded to the creator through the same pool path. A Pass with
 *    expiry == 0 never expires.
 *
 * The commitment supplied to createPass must be computed with the pool's v3
 * commitment format and with `lock = address(this)` and
 * `lockId = passLockId(passId)` (or the redemption proof cannot satisfy the
 * pool's lock record). The contract cannot verify that off-chain preimage at
 * creation time; the full Spend relation enforces it at redemption.
 *
 * This contract is not deployed and no Spend verifier exists yet. All tests
 * use MockContextVerifier.
 */
contract CalyxPassesV3 {
    enum PassKind {
        Gift,
        WorkPayment,
        MilestonePayout,
        EscrowBudget
    }

    enum PassState {
        Open,
        Accepted,
        Redeemed,
        Cancelled
    }

    struct Pass {
        PassKind kind;
        PassState state;
        address creator;
        bytes32 recipientHash;
        address token;
        bytes32 commitment;
        uint256 leafIndex;
        uint256 amount;
        uint64 expiry;
        bytes32 metadataHash;
        address acceptedBy;
        uint64 createdAt;
        address redeemedBy;
        uint64 redeemedAt;
        bytes32 spentNullifier;
    }

    uint256 public constant SPEND_INPUTS = 12;

    CalyxShieldedPoolV3 public immutable pool;

    uint256 public passCount;
    mapping(uint256 => Pass) public passes;
    mapping(bytes32 => bool) public nullifierRecorded;
    bool private _locked;

    event PassCreated(
        uint256 indexed passId,
        PassKind indexed kind,
        address indexed creator,
        bytes32 recipientHash,
        address token,
        bytes32 commitment,
        uint256 leafIndex,
        uint256 amount,
        uint64 expiry,
        bytes32 metadataHash
    );
    event PassAccepted(uint256 indexed passId, address indexed acceptedBy);
    event PassRedeemed(uint256 indexed passId, address indexed redeemedBy, bytes32 indexed nullifier);
    event PassCancelled(uint256 indexed passId, address indexed creator, uint256 refundedAmount);
    event PassExpiredReclaimed(
        uint256 indexed passId,
        address indexed creator,
        address indexed caller,
        uint256 refundedAmount
    );

    modifier nonReentrant() {
        require(!_locked, "reentrant");
        _locked = true;
        _;
        _locked = false;
    }

    constructor(address pool_) {
        // DEPRECATED local prototype. Known H6 issues: recipient binding and
        // squat-locking. Superseded by the CalyxPassesV4 registries.
        require(block.chainid == 31337, "local prototype only");
        require(pool_ != address(0), "pool");
        pool = CalyxShieldedPoolV3(pool_);
    }

    /// @notice Deterministic non-zero lock id for a Pass. Pass #0 maps to 1.
    function passLockId(uint256 passId) public pure returns (bytes32) {
        return bytes32(passId + 1);
    }

    function recipientHashOf(address recipient, bytes32 salt) public pure returns (bytes32) {
        return keccak256(abi.encode(recipient, salt));
    }

    function getPass(uint256 passId) external view returns (Pass memory) {
        return passes[passId];
    }

    /**
     * @notice Creates a value-backed, locked Pass deposit. The caller must
     * approve this contract for `amount` of the pool token. The supplied
     * `commitment` must be built with lock = this contract and
     * lockId = passLockId(passCount).
     */
    function createPass(
        PassKind kind,
        uint256 amount,
        bytes32 commitment,
        bytes32 label,
        bytes32 recipientHash,
        uint64 expiry,
        bytes32 metadataHash
    ) external nonReentrant returns (uint256 passId) {
        require(amount > 0, "amount");
        require(commitment != bytes32(0), "commitment");
        if (expiry != 0) require(expiry > block.timestamp, "expiry");

        passId = passCount;
        bytes32 lockId = passLockId(passId);
        address tokenAddress = address(pool.token());
        IPassTokenV3 token = IPassTokenV3(tokenAddress);

        uint256 beforeBalance = token.balanceOf(address(this));
        _safeTransferFrom(token, msg.sender, address(this), amount);
        require(token.balanceOf(address(this)) - beforeBalance == amount, "short transfer");

        _safeApprove(token, address(pool), amount);
        uint256 leafIndex = pool.depositLocked(amount, commitment, label, lockId);
        _safeApprove(token, address(pool), 0);

        passCount = passId + 1;
        passes[passId] = Pass({
            kind: kind,
            state: PassState.Open,
            creator: msg.sender,
            recipientHash: recipientHash,
            token: tokenAddress,
            commitment: commitment,
            leafIndex: leafIndex,
            amount: amount,
            expiry: expiry,
            metadataHash: metadataHash,
            acceptedBy: address(0),
            createdAt: uint64(block.timestamp),
            redeemedBy: address(0),
            redeemedAt: 0,
            spentNullifier: bytes32(0)
        });

        emit PassCreated(
            passId,
            kind,
            msg.sender,
            recipientHash,
            tokenAddress,
            commitment,
            leafIndex,
            amount,
            expiry,
            metadataHash
        );
    }

    /// @notice Accepts an Open Pass. If the Pass names a recipient, only that
    /// address with the salt chosen at creation may accept it.
    function acceptPass(uint256 passId, bytes32 salt) external {
        Pass storage pass = passes[passId];
        require(pass.creator != address(0), "no pass");
        require(pass.state == PassState.Open, "not open");
        if (pass.expiry != 0) require(block.timestamp <= pass.expiry, "expired");
        if (pass.recipientHash != bytes32(0)) {
            require(recipientHashOf(msg.sender, salt) == pass.recipientHash, "not recipient");
        }
        pass.state = PassState.Accepted;
        pass.acceptedBy = msg.sender;
        emit PassAccepted(passId, msg.sender);
    }

    /**
     * @notice Redeems an Accepted Pass by spending its locked pool note. The
     * proof envelope must be locked to this contract, this Pass's lock id and
     * this Pass's deposit leaf index. The proof itself must open the note
     * commitment with lock = this contract and lockId = passLockId(passId).
     * Anyone holding the note witness can submit; the statement cannot be
     * changed without invalidating the proof.
     */
    function redeemPass(uint256 passId, ProofEnvelopeLib.ProofEnvelope calldata envelope)
        external
        nonReentrant
        returns (bytes32 nullifier)
    {
        Pass storage pass = passes[passId];
        require(pass.creator != address(0), "no pass");
        require(pass.state == PassState.Accepted, "not accepted");
        if (pass.expiry != 0) require(block.timestamp <= pass.expiry, "expired");

        bytes32[] calldata inputs = envelope.publicInputs;
        require(inputs.length == SPEND_INPUTS, "inputs");
        require(uint256(inputs[9]) == uint256(uint160(address(this))), "lock");
        require(inputs[10] == passLockId(passId), "lock id");
        require(uint256(inputs[11]) == pass.leafIndex, "leaf index");

        nullifier = pool.spend(envelope);
        require(!nullifierRecorded[nullifier], "nullifier recorded");
        nullifierRecorded[nullifier] = true;

        pass.state = PassState.Redeemed;
        pass.redeemedBy = msg.sender;
        pass.redeemedAt = uint64(block.timestamp);
        pass.spentNullifier = nullifier;
        emit PassRedeemed(passId, msg.sender, nullifier);
    }

    /**
     * @notice Creator refund of an unaccepted Pass through the pool lock-only
     * refund path. The pool enforces its ragequit delay and pays this contract
     * exactly the deposited amount, which is forwarded to the creator. In v3
     * ASP label approval cannot block this path.
     */
    function ragequitPass(uint256 passId) external nonReentrant {
        Pass storage pass = passes[passId];
        require(pass.creator != address(0), "no pass");
        require(pass.creator == msg.sender, "not creator");
        require(pass.state == PassState.Open, "not open");
        _refund(pass);
        emit PassCancelled(passId, msg.sender, pass.amount);
    }

    /**
     * @notice Reclaims an Open or Accepted Pass to its creator after a
     * non-zero expiry. The pool still requires its ragequit delay since the
     * deposit; callers can retry once both time conditions hold. Callable by
     * anyone so an expired accepted Pass is not stranded if the creator is
     * inactive; the refund always goes to the creator.
     */
    function reclaimExpiredPass(uint256 passId) external nonReentrant {
        Pass storage pass = passes[passId];
        require(pass.creator != address(0), "no pass");
        require(pass.expiry != 0 && block.timestamp > pass.expiry, "not expired");
        require(pass.state == PassState.Open || pass.state == PassState.Accepted, "not reclaimable");
        _refund(pass);
        emit PassExpiredReclaimed(passId, pass.creator, msg.sender, pass.amount);
    }

    function _refund(Pass storage pass) internal {
        address creator = pass.creator;
        IPassTokenV3 token = IPassTokenV3(pass.token);
        uint256 beforeBalance = token.balanceOf(address(this));
        uint256 returned = pool.refundLockedDeposit(pass.leafIndex);
        uint256 received = token.balanceOf(address(this)) - beforeBalance;
        require(returned == pass.amount && received == pass.amount, "unexpected return");
        pass.state = PassState.Cancelled;
        _safeTransfer(token, creator, received);
    }

    function _safeTransfer(IPassTokenV3 token, address to, uint256 amount) internal {
        (bool ok, bytes memory data) = address(token).call(
            abi.encodeWithSelector(IPassTokenV3.transfer.selector, to, amount)
        );
        require(ok && (data.length == 0 || abi.decode(data, (bool))), "transfer failed");
    }

    function _safeTransferFrom(IPassTokenV3 token, address from, address to, uint256 amount) internal {
        (bool ok, bytes memory data) = address(token).call(
            abi.encodeWithSelector(IPassTokenV3.transferFrom.selector, from, to, amount)
        );
        require(ok && (data.length == 0 || abi.decode(data, (bool))), "transferFrom failed");
    }

    function _safeApprove(IPassTokenV3 token, address spender, uint256 amount) internal {
        (bool ok, bytes memory data) = address(token).call(
            abi.encodeWithSelector(IPassTokenV3.approve.selector, spender, amount)
        );
        require(ok && (data.length == 0 || abi.decode(data, (bool))), "approve failed");
    }
}
