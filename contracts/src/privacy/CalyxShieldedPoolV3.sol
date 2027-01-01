// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./ProofEnvelopeLib.sol";
import "./IShieldContextVerifier.sol";

interface IERC20MinimalV3 {
    function balanceOf(address account) external view returns (uint256);

    function transfer(address to, uint256 amount) external returns (bool);

    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/**
 * @title CalyxShieldedPoolV3
 * @notice Versioned successor to the deployed testnet pool. It fixes the
 * contract-level blockers recorded in docs/privacy/THREAT_MODEL.md while
 * keeping the deployed v2 contract untouched:
 *
 *  - Deposits insert a contract-computed outer leaf
 *      leaf = H("CalyxLeaf_v3", token, amount, innerCommitment)
 *    so a proof cannot open a small deposit to a larger note value.
 *  - Proof verification receives the validated envelope context hash through
 *    IShieldContextVerifier, so a real verifier can bind reader/expiry/purpose.
 *  - Verifier and ASP-manager changes are timelocked. Pausing affects deposits
 *    only; spends and proof-based exits are never paused.
 *  - ASP roots carry an expiry, so an old root cannot remain valid forever.
 *  - Ragequit is a delayed, proof-based exit against a separate "mature" tree
 *    that copies a deposit leaf only after ragequitDelay. It does not depend
 *    on label approval, shares the nullifier set with spends (so double claim
 *    is impossible), and can bypass ASP membership.
 *  - Spend public inputs add `lock`, `lockId` and `depositLeafIndex`. A
 *    non-zero lock requires the lock contract itself to submit the spend and
 *    requires the referenced locked deposit record to match. This allows Passes
 *    or private escrow contracts to enforce their state machine without letting
 *    the note owner bypass them. The Spend relation must bind lock/lockId into
 *    the note commitment and expose the full outer output leaves. Locked
 *    deposits also have a lock-only delayed refund path that shares the
 *    consumed flag with proof-based spends.
 *
 * This contract is not deployed and has no spend verifier. It is tested only
 * against a mock context verifier. The full transparent Spend relation,
 * verifier and audit remain prerequisites before any value-bearing use.
 */
contract CalyxShieldedPoolV3 {
    using ProofEnvelopeLib for ProofEnvelopeLib.ProofEnvelope;

    uint256 public constant TREE_DEPTH = 24;
    uint256 public constant ROOT_WINDOW = 64;
    uint32 public constant NOTE_VERSION = 3;
    bytes32 public constant NOTE_DOMAIN = keccak256("CalyxNote@3");
    bytes32 public constant LEAF_DOMAIN = keccak256("CalyxLeaf@3");
    uint256 public constant MAX_AMOUNT = (1 << 128) - 1;
    /// @dev [root, nullifier, aspRoot, outputLeaf0, outputLeaf1, withdrawAmount,
    ///       recipient, fee, relayer, lock, lockId, depositLeafIndex]
    uint256 public constant SPEND_INPUTS = 12;

    struct DepositRecord {
        uint256 amount;
        bytes32 commitment;
        bytes32 leaf;
        address depositor;
        bytes32 label;
        uint64 depositedAt;
        address lock;
        bytes32 lockId;
        bool consumed;
    }

    struct PendingVerifier {
        address verifier;
        bool active;
        bool exists;
        uint64 eta;
        uint64 epoch;
    }

    IERC20MinimalV3 public immutable token;
    address public owner;
    address public pendingOwner;
    address public aspManager;
    uint64 public immutable ragequitDelay;
    uint64 public immutable configDelay;
    uint64 public immutable aspRootTtl;
    uint64 public ownerEpoch;

    bytes32[TREE_DEPTH + 1] private zeroHashes;

    // Main deposit tree.
    mapping(uint256 => mapping(uint256 => bytes32)) private treeNodes;
    mapping(uint256 => bytes32) public leaves;
    uint256 public nextLeafIndex;
    bytes32 public currentRoot;
    bytes32[ROOT_WINDOW] private rootRing;
    mapping(bytes32 => uint256) private rootCounts;
    mapping(bytes32 => bool) public isKnownRoot;
    uint256 private rootCursor;

    // Mature tree used only by proof-based ragequit.
    mapping(uint256 => mapping(uint256 => bytes32)) private matureTreeNodes;
    mapping(uint256 => bytes32) public matureLeaves;
    uint256 public nextMatureLeafIndex;
    bytes32 public currentMatureRoot;
    bytes32[ROOT_WINDOW] private matureRootRing;
    mapping(bytes32 => uint256) private matureRootCounts;
    mapping(bytes32 => bool) public isKnownMatureRoot;
    uint256 private matureRootCursor;
    mapping(uint256 => bool) public matureInserted;

    mapping(uint256 => DepositRecord) public deposits;
    mapping(address => mapping(bytes32 => bool)) public lockIdUsed;
    mapping(bytes32 => bool) public approvedAspRoots;
    mapping(bytes32 => uint64) public aspRootExpiresAt;
    bytes32 public aspRoot;

    mapping(bytes32 => mapping(bytes32 => address)) public verifiers;
    mapping(bytes32 => mapping(bytes32 => PendingVerifier)) public pendingVerifiers;
    address public pendingAspManager;
    uint64 public pendingAspManagerEta;
    uint64 public pendingAspManagerEpoch;

    mapping(bytes32 => bool) public nullifierSpent;
    bool public depositsPaused;
    bool private _locked;

    event DepositRecorded(
        uint256 indexed leafIndex,
        bytes32 indexed commitment,
        bytes32 indexed leaf,
        address depositor,
        bytes32 label,
        uint256 amount,
        uint64 depositedAt
    );
    event MatureLeafInserted(uint256 indexed depositLeafIndex, uint256 indexed matureLeafIndex, bytes32 leaf);
    event LockedDepositRecorded(
        uint256 indexed leafIndex,
        address indexed lock,
        bytes32 indexed lockId,
        bytes32 commitment,
        uint256 amount
    );
    event LockedDepositRefunded(uint256 indexed leafIndex, address indexed lock, uint256 amount);
    event AspRootUpdated(bytes32 indexed previousRoot, bytes32 indexed newRoot, uint64 expiresAt, address indexed by);
    event VerifierQueued(
        bytes32 indexed circuitId, bytes32 indexed circuitVersion, address verifier, bool active, uint64 eta
    );
    event VerifierSet(bytes32 indexed circuitId, bytes32 indexed circuitVersion, address verifier, bool active);
    event VerifierQueueCancelled(bytes32 indexed circuitId, bytes32 indexed circuitVersion);
    event AspManagerQueued(address indexed newManager, uint64 eta);
    event AspManagerUpdated(address indexed previousManager, address indexed newManager);
    event AspManagerQueueCancelled();
    event DepositsPausedChanged(bool paused, address indexed by);
    event NoteSpent(
        bytes32 indexed nullifier,
        bytes32 indexed root,
        bytes32 indexed aspRootUsed,
        bytes32 circuitId,
        bytes32 circuitVersion,
        bool matureExit
    );
    event LockedNoteSpent(bytes32 indexed nullifier, address indexed lock, bytes32 indexed lockId);
    event NoteOutput(uint256 indexed leafIndex, bytes32 indexed leaf);
    event Withdrawal(bytes32 indexed nullifier, address indexed recipient, uint256 amount);
    event RelayerFee(bytes32 indexed nullifier, address indexed relayer, uint256 amount);
    event OwnershipTransferStarted(address indexed previousOwner, address indexed pendingOwner);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    modifier onlyAsp() {
        require(msg.sender == aspManager || msg.sender == owner, "not asp");
        _;
    }

    modifier nonReentrant() {
        require(!_locked, "reentrant");
        _locked = true;
        _;
        _locked = false;
    }

    constructor(address token_, address aspManager_, uint64 ragequitDelay_, uint64 configDelay_, uint64 aspRootTtl_) {
        // DEPRECATED local prototype superseded by CalyxShieldedPoolV4. Known
        // design flaws (H5): tree-index double-spend hazard and unmatureable
        // output notes. Keep local-only so it can never be deployed by accident.
        require(block.chainid == 31337, "local prototype only");
        require(token_ != address(0), "token");
        require(aspManager_ != address(0), "asp");
        require(ragequitDelay_ > 0, "ragequit delay");
        require(configDelay_ > 0, "config delay");
        require(aspRootTtl_ > 0, "asp ttl");
        token = IERC20MinimalV3(token_);
        owner = msg.sender;
        aspManager = aspManager_;
        ragequitDelay = ragequitDelay_;
        configDelay = configDelay_;
        aspRootTtl = aspRootTtl_;

        zeroHashes[0] = bytes32(0);
        for (uint256 level = 1; level <= TREE_DEPTH; level++) {
            zeroHashes[level] = _hashPair(zeroHashes[level - 1], zeroHashes[level - 1]);
        }
        currentRoot = zeroHashes[TREE_DEPTH];
        _recordRoot(currentRoot);
        currentMatureRoot = zeroHashes[TREE_DEPTH];
        _recordMatureRoot(currentMatureRoot);
    }

    // ---------------------------------------------------------------------
    // Ownership and timelocked configuration
    // ---------------------------------------------------------------------

    function transferOwnership(address newOwner) external onlyOwner {
        require(newOwner != address(0), "zero owner");
        pendingOwner = newOwner;
        emit OwnershipTransferStarted(owner, newOwner);
    }

    function acceptOwnership() external {
        require(msg.sender == pendingOwner, "not pending owner");
        emit OwnershipTransferred(owner, pendingOwner);
        owner = pendingOwner;
        pendingOwner = address(0);
        ownerEpoch += 1;
        _clearPendingAspManager();
    }

    function queueAspManager(address newManager) external onlyOwner {
        require(newManager != address(0), "zero asp");
        uint64 eta = uint64(block.timestamp) + configDelay;
        pendingAspManager = newManager;
        pendingAspManagerEta = eta;
        pendingAspManagerEpoch = ownerEpoch;
        emit AspManagerQueued(newManager, eta);
    }

    function cancelAspManager() external onlyOwner {
        require(pendingAspManager != address(0), "no pending asp");
        _clearPendingAspManager();
        emit AspManagerQueueCancelled();
    }

    function executeAspManager() external {
        address next = pendingAspManager;
        require(next != address(0), "no pending asp");
        require(pendingAspManagerEpoch == ownerEpoch, "stale epoch");
        require(block.timestamp >= pendingAspManagerEta, "timelock");
        address previous = aspManager;
        aspManager = next;
        _clearPendingAspManager();
        emit AspManagerUpdated(previous, next);
    }

    function _clearPendingAspManager() internal {
        pendingAspManager = address(0);
        pendingAspManagerEta = 0;
        pendingAspManagerEpoch = 0;
    }

    function queueVerifierSet(bytes32 circuitId, bytes32 circuitVersion, address verifier, bool active)
        external
        onlyOwner
    {
        require(circuitId != bytes32(0) && circuitVersion != bytes32(0), "zero id");
        if (active) require(verifier != address(0), "zero verifier");
        uint64 eta = uint64(block.timestamp) + configDelay;
        pendingVerifiers[circuitId][circuitVersion] = PendingVerifier({
            verifier: verifier,
            active: active,
            exists: true,
            eta: eta,
            epoch: ownerEpoch
        });
        emit VerifierQueued(circuitId, circuitVersion, verifier, active, eta);
    }

    function cancelVerifierSet(bytes32 circuitId, bytes32 circuitVersion) external onlyOwner {
        PendingVerifier storage pending = pendingVerifiers[circuitId][circuitVersion];
        require(pending.exists, "no pending verifier");
        delete pendingVerifiers[circuitId][circuitVersion];
        emit VerifierQueueCancelled(circuitId, circuitVersion);
    }

    function executeVerifierSet(bytes32 circuitId, bytes32 circuitVersion) external {
        PendingVerifier memory pending = pendingVerifiers[circuitId][circuitVersion];
        require(pending.exists, "no pending verifier");
        require(pending.epoch == ownerEpoch, "stale epoch");
        require(block.timestamp >= pending.eta, "timelock");
        delete pendingVerifiers[circuitId][circuitVersion];
        verifiers[circuitId][circuitVersion] = pending.active ? pending.verifier : address(0);
        emit VerifierSet(circuitId, circuitVersion, pending.verifier, pending.active);
    }

    function setDepositsPaused(bool paused) external onlyOwner {
        depositsPaused = paused;
        emit DepositsPausedChanged(paused, msg.sender);
    }

    function setAspRoot(bytes32 newRoot) external onlyAsp {
        require(newRoot != bytes32(0), "zero asp root");
        bytes32 previous = aspRoot;
        uint64 expiresAt = uint64(block.timestamp) + aspRootTtl;
        aspRoot = newRoot;
        approvedAspRoots[newRoot] = true;
        aspRootExpiresAt[newRoot] = expiresAt;
        emit AspRootUpdated(previous, newRoot, expiresAt, msg.sender);
    }

    // ---------------------------------------------------------------------
    // Deposits, trees and mature leaves
    // ---------------------------------------------------------------------

    /// @notice Inner note commitment. `lock` and `lockId` bind a note to an
    /// optional gating contract and its local id (zero for ordinary notes).
    function computeCommitment(
        uint256 amount,
        bytes32 ownerKey,
        bytes32 blinding,
        bytes32 kind,
        address lock,
        bytes32 lockId
    ) public view returns (bytes32) {
        return keccak256(
            abi.encode(
                NOTE_DOMAIN, address(token), amount, ownerKey, blinding, kind, lock, lockId, NOTE_VERSION
            )
        );
    }

    /// @notice Outer leaf inserted into the tree. Binding the public deposit
    /// amount here is what fixes the value-backing gap in the v2 pool.
    function computeLeaf(uint256 amount, bytes32 commitment) public view returns (bytes32) {
        return keccak256(abi.encode(LEAF_DOMAIN, address(token), amount, commitment));
    }

    function deposit(uint256 amount, bytes32 commitment, bytes32 label)
        external
        nonReentrant
        returns (uint256 leafIndex)
    {
        leafIndex = _deposit(amount, commitment, label, address(0), bytes32(0));
    }

    /// @notice Creates a note locked to the calling contract. Only this lock
    /// contract can spend the note or refund the deposit; the lock id binds a
    /// local object such as a Pass id or escrow session id. Locked-note spends
    /// expose their deposit leaf index so the pool can enforce the lock record
    /// and one-time consumption without relying only on the verifier.
    function depositLocked(uint256 amount, bytes32 commitment, bytes32 label, bytes32 lockId)
        external
        nonReentrant
        returns (uint256 leafIndex)
    {
        require(lockId != bytes32(0), "lock id");
        require(!lockIdUsed[msg.sender][lockId], "lock id used");
        lockIdUsed[msg.sender][lockId] = true;
        leafIndex = _deposit(amount, commitment, label, msg.sender, lockId);
        emit LockedDepositRecorded(leafIndex, msg.sender, lockId, commitment, amount);
    }

    function _deposit(
        uint256 amount,
        bytes32 commitment,
        bytes32 label,
        address lock,
        bytes32 lockId
    ) internal returns (uint256 leafIndex) {
        require(!depositsPaused, "deposits paused");
        require(amount > 0 && amount <= MAX_AMOUNT, "amount");
        require(commitment != bytes32(0), "commitment");

        uint256 before = token.balanceOf(address(this));
        require(token.transferFrom(msg.sender, address(this), amount), "transfer failed");
        require(token.balanceOf(address(this)) - before == amount, "short deposit");

        bytes32 leaf = computeLeaf(amount, commitment);
        leafIndex = _insert(leaf);
        uint64 now_ = uint64(block.timestamp);
        deposits[leafIndex] = DepositRecord({
            amount: amount,
            commitment: commitment,
            leaf: leaf,
            depositor: msg.sender,
            label: label,
            depositedAt: now_,
            lock: lock,
            lockId: lockId,
            consumed: false
        });
        emit DepositRecorded(leafIndex, commitment, leaf, msg.sender, label, amount, now_);
    }

    /// @notice Copies an existing deposit leaf into the mature tree after the
    /// ragequit delay. Permissionless: eligibility depends only on chain time,
    /// not on label approval. A consumed/refunded locked deposit cannot be
    /// matured. The mature tree has its own root window.
    function matureLeaf(uint256 depositLeafIndex)
        external
        nonReentrant
        returns (uint256 matureLeafIndex)
    {
        DepositRecord storage entry = deposits[depositLeafIndex];
        require(entry.depositor != address(0), "no deposit");
        require(!entry.consumed, "consumed");
        require(!matureInserted[depositLeafIndex], "already mature");
        require(block.timestamp >= uint256(entry.depositedAt) + ragequitDelay, "delay");
        matureInserted[depositLeafIndex] = true;
        matureLeafIndex = _insertMature(entry.leaf);
        emit MatureLeafInserted(depositLeafIndex, matureLeafIndex, entry.leaf);
    }

    /// @notice Refunds a locked deposit to its lock contract after the pool's
    /// ragequit delay. Only the lock contract that created the deposit can
    /// call this, it can happen once, and label approval or ASP state cannot
    /// block it. The lock contract is responsible for its own product rules
    /// (for example, only cancelling an unaccepted Pass) before calling.
    function refundLockedDeposit(uint256 depositLeafIndex)
        external
        nonReentrant
        returns (uint256 amount)
    {
        DepositRecord storage entry = deposits[depositLeafIndex];
        require(entry.depositor != address(0), "no deposit");
        require(entry.lock != address(0) && entry.lock == msg.sender && entry.depositor == msg.sender, "not lock");
        require(!entry.consumed, "consumed");
        require(block.timestamp >= uint256(entry.depositedAt) + ragequitDelay, "delay");

        entry.consumed = true;
        amount = entry.amount;
        require(token.transfer(msg.sender, amount), "transfer failed");
        emit LockedDepositRefunded(depositLeafIndex, msg.sender, amount);
    }

    function isKnownRootInWindow(bytes32 root) external view returns (bool) {
        return isKnownRoot[root];
    }

    function isKnownMatureRootInWindow(bytes32 root) external view returns (bool) {
        return isKnownMatureRoot[root];
    }

    // ---------------------------------------------------------------------
    // Spend and proof-based mature exit
    // ---------------------------------------------------------------------

    /// @notice Verifies a versioned proof envelope against the main deposit
    /// tree and an unexpired ASP root, spends the nullifier, inserts output
    /// leaves and optionally exits tokens to a public recipient with a fee.
    function spend(ProofEnvelopeLib.ProofEnvelope calldata envelope)
        external
        nonReentrant
        returns (bytes32 nullifier)
    {
        nullifier = _spend(envelope, false);
    }

    /// @notice Delayed exit for a matured deposit note. Uses the same verifier
    /// and nullifier set as `spend`, but proves membership in the mature tree
    /// and does not require an ASP root. A matured exit must withdraw a
    /// positive amount; ordinary in-pool transfers go through `spend`.
    function ragequitWithProof(ProofEnvelopeLib.ProofEnvelope calldata envelope)
        external
        nonReentrant
        returns (bytes32 nullifier)
    {
        nullifier = _spend(envelope, true);
    }

    function _spend(ProofEnvelopeLib.ProofEnvelope calldata envelope, bool matureExit)
        internal
        returns (bytes32 nullifier)
    {
        envelope.validateEnvelope(address(this));
        bytes32[] calldata inputs = envelope.publicInputs;
        require(inputs.length == SPEND_INPUTS, "inputs");

        bytes32 root = inputs[0];
        nullifier = inputs[1];
        bytes32 aspRootUsed = inputs[2];
        bytes32 outputLeaf0 = inputs[3];
        bytes32 outputLeaf1 = inputs[4];
        uint256 withdrawAmount = uint256(inputs[5]);
        address recipient = _addressFromInput(inputs[6], "recipient");
        uint256 fee = uint256(inputs[7]);
        address relayer = _addressFromInput(inputs[8], "relayer");
        address lock = _addressFromInput(inputs[9], "lock");
        bytes32 lockId = inputs[10];
        uint256 depositLeafIndex = uint256(inputs[11]);

        require(envelope.noteVersion == NOTE_VERSION, "note version");
        if (lock == address(0)) {
            require(lockId == bytes32(0), "lock id");
            require(depositLeafIndex == 0, "leaf index");
        } else {
            require(msg.sender == lock, "lock");
        }

        if (matureExit) {
            require(withdrawAmount > 0, "withdraw");
            require(isKnownMatureRoot[root], "unknown mature root");
            require(aspRootUsed == bytes32(0), "asp root");
        } else {
            require(isKnownRoot[root], "unknown root");
            require(
                approvedAspRoots[aspRootUsed] && aspRootExpiresAt[aspRootUsed] >= block.timestamp,
                "asp root"
            );
        }
        require(!nullifierSpent[nullifier], "nullifier spent");
        require(withdrawAmount <= MAX_AMOUNT && fee <= MAX_AMOUNT, "amount");

        if (withdrawAmount == 0) {
            require(recipient == address(0), "recipient");
            require(fee == 0, "fee");
            require(relayer == address(0), "relayer");
        } else {
            require(recipient != address(0), "recipient");
            if (fee > 0) require(relayer != address(0), "relayer");
            else require(relayer == address(0), "relayer");
            require(withdrawAmount + fee <= token.balanceOf(address(this)), "pool balance");
        }

        require(outputLeaf0 != bytes32(0) || outputLeaf1 != bytes32(0) || withdrawAmount > 0, "no outputs");
        require(
            outputLeaf0 == bytes32(0) || outputLeaf1 == bytes32(0) || outputLeaf0 != outputLeaf1,
            "duplicate output"
        );

        address verifier = verifiers[envelope.circuitId][envelope.circuitVersion];
        require(verifier != address(0), "unknown verifier");
        require(
            IShieldContextVerifier(verifier).verifyProof(
                envelope.circuitId,
                envelope.circuitVersion,
                envelope.contextHash,
                envelope.proof,
                inputs
            ),
            "invalid proof"
        );

        if (lock != address(0)) {
            require(depositLeafIndex < nextLeafIndex, "lock record");
            DepositRecord storage entry = deposits[depositLeafIndex];
            require(
                entry.depositor == lock && entry.lock == lock && entry.lockId == lockId,
                "lock record"
            );
            require(!entry.consumed, "consumed");
            entry.consumed = true;
            emit LockedNoteSpent(nullifier, lock, lockId);
        }

        nullifierSpent[nullifier] = true;
        emit NoteSpent(
            nullifier, root, aspRootUsed, envelope.circuitId, envelope.circuitVersion, matureExit
        );

        if (outputLeaf0 != bytes32(0)) {
            uint256 index0 = _insert(outputLeaf0);
            emit NoteOutput(index0, outputLeaf0);
        }
        if (outputLeaf1 != bytes32(0)) {
            uint256 index1 = _insert(outputLeaf1);
            emit NoteOutput(index1, outputLeaf1);
        }

        if (withdrawAmount > 0) {
            require(token.transfer(recipient, withdrawAmount), "transfer failed");
            emit Withdrawal(nullifier, recipient, withdrawAmount);
        }
        if (fee > 0) {
            require(token.transfer(relayer, fee), "fee transfer failed");
            emit RelayerFee(nullifier, relayer, fee);
        }
    }

    // ---------------------------------------------------------------------
    // Internal helpers
    // ---------------------------------------------------------------------

    function _addressFromInput(bytes32 value, string memory field) internal pure returns (address) {
        uint256 raw = uint256(value);
        address decoded = address(uint160(raw));
        require(raw == uint256(uint160(decoded)), field);
        return decoded;
    }

    function _hashPair(bytes32 left, bytes32 right) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked(left, right));
    }

    function _insert(bytes32 leaf) internal returns (uint256 index) {
        index = nextLeafIndex;
        require(index < (1 << TREE_DEPTH), "tree full");
        nextLeafIndex = index + 1;
        leaves[index] = leaf;
        treeNodes[0][index] = leaf;

        uint256 currentIndex = index;
        bytes32 currentHash = leaf;
        for (uint256 level = 0; level < TREE_DEPTH; level++) {
            bytes32 sibling = treeNodes[level][currentIndex ^ 1];
            if (sibling == bytes32(0)) sibling = zeroHashes[level];
            bytes32 parent = (currentIndex & 1) == 0
                ? _hashPair(currentHash, sibling)
                : _hashPair(sibling, currentHash);
            currentIndex >>= 1;
            currentHash = parent;
            treeNodes[level + 1][currentIndex] = parent;
        }
        currentRoot = currentHash;
        _recordRoot(currentHash);
    }

    function _recordRoot(bytes32 root) internal {
        rootCounts[root] += 1;
        isKnownRoot[root] = true;
        uint256 slot = rootCursor % ROOT_WINDOW;
        if (rootCursor >= ROOT_WINDOW) {
            bytes32 old = rootRing[slot];
            if (rootCounts[old] > 0) {
                rootCounts[old] -= 1;
                if (rootCounts[old] == 0) isKnownRoot[old] = false;
            }
        }
        rootRing[slot] = root;
        rootCursor += 1;
    }

    function _insertMature(bytes32 leaf) internal returns (uint256 index) {
        index = nextMatureLeafIndex;
        require(index < (1 << TREE_DEPTH), "mature tree full");
        nextMatureLeafIndex = index + 1;
        matureLeaves[index] = leaf;
        matureTreeNodes[0][index] = leaf;

        uint256 currentIndex = index;
        bytes32 currentHash = leaf;
        for (uint256 level = 0; level < TREE_DEPTH; level++) {
            bytes32 sibling = matureTreeNodes[level][currentIndex ^ 1];
            if (sibling == bytes32(0)) sibling = zeroHashes[level];
            bytes32 parent = (currentIndex & 1) == 0
                ? _hashPair(currentHash, sibling)
                : _hashPair(sibling, currentHash);
            currentIndex >>= 1;
            currentHash = parent;
            matureTreeNodes[level + 1][currentIndex] = parent;
        }
        currentMatureRoot = currentHash;
        _recordMatureRoot(currentHash);
    }

    function _recordMatureRoot(bytes32 root) internal {
        matureRootCounts[root] += 1;
        isKnownMatureRoot[root] = true;
        uint256 slot = matureRootCursor % ROOT_WINDOW;
        if (matureRootCursor >= ROOT_WINDOW) {
            bytes32 old = matureRootRing[slot];
            if (matureRootCounts[old] > 0) {
                matureRootCounts[old] -= 1;
                if (matureRootCounts[old] == 0) isKnownMatureRoot[old] = false;
            }
        }
        matureRootRing[slot] = root;
        matureRootCursor += 1;
    }
}
