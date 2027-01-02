// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "../src/privacy/CalyxShieldedPoolV4.sol";

/// Disposable Anvil experiment. The controller is created once by the pool.
/// Neither branch is inserted until the outcome is final.
contract ConditionalPool is CalyxShieldedPoolV4 {
    ConditionalEscrow public immutable controller;
    uint256 public reserved;

    constructor(address a, address b, IV4Asset asset, IV4Spend v, bytes32 pin, address[] memory reviewers)
        CalyxShieldedPoolV4(a, b, asset, v, pin, reviewers, 2, 1)
    {
        controller = new ConditionalEscrow(this);
    }

    function deliver(uint256 index, uint256 leaf, bytes calldata ciphertext) internal override {
        require(nextIndex + reserved <= 1 << DEPTH);
        super.deliver(index, leaf, ciphertext);
    }

    function reserve(
        ProofEnvelopeLib.ProofEnvelope calldata payProof,
        ProofEnvelopeLib.ProofEnvelope calldata returnProof,
        bytes calldata change
    ) external guarded {
        require(msg.sender == address(controller));
        bytes32[] calldata w = payProof.publicInputs;
        require(!spent[w[1]] && roots[uint256(w[0])] && w[2] == approvedRoot && block.timestamp < validUntil);
        bytes memory params = _parameters();
        Terms memory empty;
        verify(payProof, empty, params);
        verify(returnProof, empty, params);
        spent[w[1]] = true;
        ++spendCount;
        history = keccak256(abi.encode(history, uint256(2), w[1]));
        emit Spent(w[1]);
        uint256 worker = uint256(w[3]);
        uint256 refundLeaf = uint256(returnProof.publicInputs[3]);
        require(!delivered[worker] && !delivered[refundLeaf]);
        delivered[worker] = delivered[refundLeaf] = true;
        ++reserved;
        // Each reservation needs one future outcome slot; change needs its own.
        require(nextIndex + reserved + (w[4] == 0 ? 0 : 1) <= 1 << DEPTH);
        if (w[4] != 0) insert(uint256(w[4]), change);
        else require(change.length == 0);
    }

    function resolve(uint256 selected, uint256 discarded, bytes calldata message) external guarded {
        require(msg.sender == address(controller));
        --reserved;
        delete delivered[selected];
        delete delivered[discarded];
        insert(selected, message);
    }

    function insert(uint256 leaf, bytes calldata message) private {
        deliver(_append(_parameters(), leaf), leaf, message);
        roots[root] = true;
        rootSize[root] = nextIndex;
    }
}

contract ConditionalEscrow {
    struct Job {
        address requester;
        address worker;
        bool accepted;
        bytes32 deadlineHash;
        uint256 payout;
        uint256 refund;
        bytes32 payoutHash;
        bytes32 refundHash;
    }
    ConditionalPool public immutable pool;
    mapping(bytes32 => Job) public jobs;
    event Funded(bytes32 indexed id, bytes payout, bytes refund);
    event Accepted(bytes32 indexed id);
    event Resolved(bytes32 indexed id, bool paid);

    constructor(ConditionalPool parent) {
        pool = parent;
    }

    function open(
        ProofEnvelopeLib.ProofEnvelope calldata a,
        ProofEnvelopeLib.ProofEnvelope calldata b,
        address worker,
        bytes32 deadlineHash,
        bytes[3] calldata messages
    ) external {
        require(worker != address(0) && worker != msg.sender && deadlineHash != 0);
        require(messages[0].length == 221 && messages[1].length == 221);
        bytes32[] calldata x = a.publicInputs;
        bytes32[] calldata y = b.publicInputs;
        require(x.length == 12 && y.length == 12 && x[2] != 0 && x[3] != 0 && y[3] != 0 && x[3] != y[3]);
        // Same root, nullifier, ASP and change. No withdrawals, fees or wrapper inputs.
        for (uint256 i; i < 12; ++i) {
            if (i != 3) require(x[i] == y[i]);
            if (i >= 5) require(x[i] == 0);
        }
        bytes32 digest = keccak256(abi.encode(msg.sender, worker, deadlineHash, x[3], y[3], messages));
        bytes memory hexed = new bytes(64);
        bytes16 digits = "0123456789abcdef";
        for (uint256 i; i < 32; ++i) {
            hexed[2 * i] = digits[uint8(digest[i]) >> 4];
            hexed[2 * i + 1] = digits[uint8(digest[i]) & 15];
        }
        bytes32 purpose = keccak256(abi.encodePacked("escrow:choice:v2:0x", hexed));
        validate(a, purpose);
        validate(b, purpose);
        pool.reserve(a, b, messages[2]);
        jobs[x[1]] = Job(
            msg.sender,
            worker,
            false,
            deadlineHash,
            uint256(x[3]),
            uint256(y[3]),
            keccak256(messages[0]),
            keccak256(messages[1])
        );
        emit Funded(x[1], messages[0], messages[1]);
    }

    function validate(ProofEnvelopeLib.ProofEnvelope calldata e, bytes32 purpose) private view {
        ProofEnvelopeLib.validateEnvelope(e, address(pool));
        require(e.reader == address(this) && e.noteVersion == 4 && e.expiry <= block.timestamp + 1 hours);
        require(keccak256(bytes(e.purpose)) == purpose);
    }

    // Worker must compare the funded leaf and ciphertext to their private signed request.
    // The hidden deadline is verified locally against deadlineHash before accepting.
    function accept(bytes32 id, uint256 expectedLeaf, bytes32 expectedCiphertext) external {
        Job storage job = jobs[id];
        require(msg.sender == job.worker && !job.accepted);
        require(job.payout == expectedLeaf && job.payoutHash == expectedCiphertext);
        job.accepted = true;
        emit Accepted(id);
    }

    function finish(bytes32 id, bool payWorker, bytes calldata message, uint64 deadline, bytes32 salt) external {
        Job memory job = jobs[id];
        require(job.requester != address(0));
        require(keccak256(abi.encode(deadline, salt)) == job.deadlineHash);
        if (payWorker) {
            require(msg.sender == job.requester && job.accepted && block.timestamp < deadline);
        } else {
            require(block.timestamp >= deadline);
        }
        require(keccak256(message) == (payWorker ? job.payoutHash : job.refundHash));
        delete jobs[id];
        pool.resolve(payWorker ? job.payout : job.refund, payWorker ? job.refund : job.payout, message);
        emit Resolved(id, payWorker);
    }
}
