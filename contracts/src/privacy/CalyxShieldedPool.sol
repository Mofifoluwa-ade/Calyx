// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./ProofEnvelopeLib.sol";
import "./IShieldVerifier.sol";

interface IERC20Minimal {
    function balanceOf(address account) external view returns (uint256);

    function transfer(address to, uint256 amount) external returns (bool);

    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/**
 * @title CalyxShieldedPool
 * @notice Phase 2 testnet pool core: commitments, an incremental Merkle tree
 * with a root window, single-use nullifiers, ASP root/label events, ragequit
 * and versioned proof-envelope verification.
 *
 * This first slice uses a Keccak-256 note commitment/hash scheme so the
 * transparent post-quantum path can be exercised without a trusted setup.
 * The Phase 0 dev Groth16 notes use Poseidon-BN254 and carry noteVersion 1;
 * these notes use noteVersion 2 and a versioned envelope. Nothing here is
 * production-ready, has not been audited and is testnet-only.
 *
 * Spending a note can create up to two output note commitments (in-pool
 * transfer/change) and can optionally make a public exit to a recipient with
 * a relayer fee. The exit is deliberately public: a token transfer reveals
 * its recipient and amount.
 *
 * Deliberately absent: any admin withdrawal function or arbitrary token
 * sweep. Owner powers are limited to verifier registration and ASP role
 * management; ASP changes emit events.
 */
contract CalyxShieldedPool {
    using ProofEnvelopeLib for ProofEnvelopeLib.ProofEnvelope;

    uint256 public constant TREE_DEPTH = 24;
    uint256 public constant ROOT_WINDOW = 64;
    uint32 public constant NOTE_VERSION = 2;
    bytes32 public constant NOTE_DOMAIN = keccak256("CalyxNote@2");
    uint256 public constant MAX_AMOUNT = (1 << 128) - 1;
    uint256 public constant SPEND_INPUTS = 9;

    struct DepositRecord {
        uint256 amount;
        bytes32 commitment;
        address depositor;
        bytes32 label;
        uint64 depositedAt;
        bool ragequit;
    }

    IERC20Minimal public immutable token;
    address public owner;
    address public pendingOwner;
    address public aspManager;
    uint64 public immutable ragequitDelay;

    bytes32[TREE_DEPTH + 1] private zeroHashes;
    mapping(uint256 => mapping(uint256 => bytes32)) private treeNodes;
    mapping(uint256 => bytes32) public leaves;
    uint256 public nextLeafIndex;
    bytes32 public currentRoot;
    bytes32[ROOT_WINDOW] private rootRing;
    mapping(bytes32 => uint256) private rootCounts;
    mapping(bytes32 => bool) public isKnownRoot;
    uint256 private rootCursor;

    mapping(uint256 => DepositRecord) public deposits;
    mapping(bytes32 => bool) public approvedLabels;
    mapping(bytes32 => bool) public approvedAspRoots;
    bytes32 public aspRoot;

    mapping(bytes32 => mapping(bytes32 => address)) public verifiers;
    mapping(bytes32 => bool) public nullifierSpent;
    bool private _locked;

    event DepositRecorded(
        uint256 indexed leafIndex,
        bytes32 indexed commitment,
        address indexed depositor,
        bytes32 label,
        uint256 amount,
        uint64 depositedAt
    );
    event Ragequit(uint256 indexed leafIndex, bytes32 indexed commitment, address indexed depositor, uint256 amount);
    event LabelApproved(bytes32 indexed label, bool approved, address indexed by);
    event AspRootUpdated(bytes32 indexed previousRoot, bytes32 indexed newRoot, address indexed by);
    event VerifierSet(bytes32 indexed circuitId, bytes32 indexed circuitVersion, address verifier, bool active);
    event NoteSpent(
        bytes32 indexed nullifier,
        bytes32 indexed root,
        bytes32 indexed aspRootUsed,
        bytes32 circuitId,
        bytes32 circuitVersion
    );
    event NoteOutput(uint256 indexed leafIndex, bytes32 indexed commitment);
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

    constructor(address token_, address aspManager_, uint64 ragequitDelay_) {
        require(token_ != address(0), "token");
        require(aspManager_ != address(0), "asp");
        token = IERC20Minimal(token_);
        owner = msg.sender;
        aspManager = aspManager_;
        ragequitDelay = ragequitDelay_;

        zeroHashes[0] = bytes32(0);
        for (uint256 level = 1; level <= TREE_DEPTH; level++) {
            zeroHashes[level] = _hashPair(zeroHashes[level - 1], zeroHashes[level - 1]);
        }
        currentRoot = zeroHashes[TREE_DEPTH];
        _recordRoot(currentRoot);
    }

    // ---------------------------------------------------------------------
    // Ownership / ASP administration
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
    }

    function setAspManager(address newManager) external onlyOwner {
        require(newManager != address(0), "zero asp");
        aspManager = newManager;
    }

    function setLabelApproved(bytes32 label, bool approved) external onlyAsp {
        approvedLabels[label] = approved;
        emit LabelApproved(label, approved, msg.sender);
    }

    function setAspRoot(bytes32 newRoot) external onlyAsp {
        require(newRoot != bytes32(0), "zero asp root");
        bytes32 previous = aspRoot;
        aspRoot = newRoot;
        approvedAspRoots[newRoot] = true;
        emit AspRootUpdated(previous, newRoot, msg.sender);
    }

    function setVerifier(bytes32 circuitId, bytes32 circuitVersion, address verifier, bool active) external onlyOwner {
        require(circuitId != bytes32(0) && circuitVersion != bytes32(0), "zero id");
        if (active) require(verifier != address(0), "zero verifier");
        verifiers[circuitId][circuitVersion] = active ? verifier : address(0);
        emit VerifierSet(circuitId, circuitVersion, verifier, active);
    }

    // ---------------------------------------------------------------------
    // Deposits and tree
    // ---------------------------------------------------------------------

    function computeCommitment(
        uint256 amount,
        bytes32 ownerKey,
        bytes32 blinding,
        bytes32 kind
    ) public view returns (bytes32) {
        return keccak256(abi.encode(NOTE_DOMAIN, address(token), amount, ownerKey, blinding, kind, NOTE_VERSION));
    }

    /// @notice Pulls `amount` and inserts the caller's note commitment.
    /// The commitment is computed off-chain so its preimage (owner key,
    /// blinding) never enters calldata. The balance-delta check rejects
    /// short/fee-on-transfer deposits.
    function deposit(
        uint256 amount,
        bytes32 commitment,
        bytes32 label
    ) external nonReentrant returns (uint256 leafIndex) {
        require(amount > 0 && amount <= MAX_AMOUNT, "amount");
        require(commitment != bytes32(0), "commitment");
        uint256 before = token.balanceOf(address(this));
        require(token.transferFrom(msg.sender, address(this), amount), "transfer failed");
        require(token.balanceOf(address(this)) - before == amount, "short deposit");

        leafIndex = _insert(commitment);
        deposits[leafIndex] = DepositRecord({
            amount: amount,
            commitment: commitment,
            depositor: msg.sender,
            label: label,
            depositedAt: uint64(block.timestamp),
            ragequit: false
        });
        emit DepositRecorded(leafIndex, commitment, msg.sender, label, amount, uint64(block.timestamp));
    }

    /// @notice Withdraws an unapproved deposit back to its original depositor
    /// after the ragequit delay. Approving the deposit label disables this
    /// path, so the ASP/owner can block ragequit by approving the label.
    function ragequit(uint256 leafIndex) external nonReentrant {
        DepositRecord storage entry = deposits[leafIndex];
        require(entry.depositor == msg.sender, "not depositor");
        require(entry.depositor != address(0), "no deposit");
        require(!entry.ragequit, "already ragequit");
        require(!approvedLabels[entry.label], "label approved");
        require(block.timestamp >= uint256(entry.depositedAt) + ragequitDelay, "delay");

        entry.ragequit = true;
        require(token.transfer(entry.depositor, entry.amount), "transfer failed");
        emit Ragequit(leafIndex, entry.commitment, entry.depositor, entry.amount);
    }

    function isKnownRootInWindow(bytes32 root) external view returns (bool) {
        return isKnownRoot[root];
    }

    // ---------------------------------------------------------------------
    // Spend verification, in-pool outputs and public exits
    // ---------------------------------------------------------------------

    /// @notice Verifies a versioned proof envelope, spends its nullifier,
    /// inserts up to two output note commitments and optionally withdraws
    /// tokens to a public recipient plus a relayer fee.
    ///
    /// Public inputs are:
    ///   [root, nullifier, aspRoot, outputCommitment0, outputCommitment1,
    ///    withdrawAmount, recipient, fee, relayer]
    ///
    /// Zero output commitments are skipped. A zero withdrawAmount means a
    /// pure in-pool transfer and requires recipient and relayer to be zero.
    /// Public exits deliberately reveal recipient, amount and relayer fee.
    function spend(ProofEnvelopeLib.ProofEnvelope calldata envelope) external nonReentrant returns (bytes32 nullifier) {
        envelope.validateEnvelope(address(this));
        bytes32[] calldata inputs = envelope.publicInputs;
        require(inputs.length == SPEND_INPUTS, "inputs");

        bytes32 root = inputs[0];
        nullifier = inputs[1];
        bytes32 aspRootUsed = inputs[2];
        bytes32 output0 = inputs[3];
        bytes32 output1 = inputs[4];
        uint256 withdrawAmount = uint256(inputs[5]);
        address recipient = _addressFromInput(inputs[6], "recipient");
        uint256 fee = uint256(inputs[7]);
        address relayer = _addressFromInput(inputs[8], "relayer");

        require(envelope.noteVersion == NOTE_VERSION, "note version");
        require(isKnownRoot[root], "unknown root");
        require(approvedAspRoots[aspRootUsed], "asp root");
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

        require(output0 != bytes32(0) || output1 != bytes32(0) || withdrawAmount > 0, "no outputs");
        require(output0 == bytes32(0) || output1 == bytes32(0) || output0 != output1, "duplicate output");

        address verifier = verifiers[envelope.circuitId][envelope.circuitVersion];
        require(verifier != address(0), "unknown verifier");
        require(
            IShieldVerifier(verifier).verifyProof(
                envelope.circuitId,
                envelope.circuitVersion,
                envelope.proof,
                inputs
            ),
            "invalid proof"
        );

        nullifierSpent[nullifier] = true;
        emit NoteSpent(nullifier, root, aspRootUsed, envelope.circuitId, envelope.circuitVersion);

        if (output0 != bytes32(0)) {
            uint256 index0 = _insert(output0);
            emit NoteOutput(index0, output0);
        }
        if (output1 != bytes32(0)) {
            uint256 index1 = _insert(output1);
            emit NoteOutput(index1, output1);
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
            bytes32 parent = (currentIndex & 1) == 0 ? _hashPair(currentHash, sibling) : _hashPair(sibling, currentHash);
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
}
