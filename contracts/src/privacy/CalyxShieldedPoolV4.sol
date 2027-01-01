// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./ProofEnvelopeLib.sol";
import "./SparkTree.sol";

interface IV4Asset {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function transferFrom(address, address, uint256) external returns (bool);
}

interface IV4Spend {
    function verifyProof(uint256[2] calldata, uint256[2][2] calldata, uint256[2] calldata, uint256[20] calldata)
        external
        view
        returns (bool);
}

/// A proof opens the recipient's locked note. No public acceptance transition
/// can transfer title or disable a refund without completing redemption.
contract CalyxPassesV4 {
    address public immutable pool = msg.sender;
    bool public immutable work;

    struct Position {
        address requester;
        uint64 deadline;
        bool released;
        uint256 id;
        uint128 amount;
    }
    mapping(uint256 => Position) public positions;
    mapping(uint256 => bool) public used;
    event Released(uint256 indexed index);
    event Opened(uint256 indexed index, uint256 id, address requester, uint64 deadline);

    constructor(bool isWork) {
        work = isWork;
    }

    function open(uint256 index, uint256 id, uint128 amount, uint64 deadline, address requester) external {
        require(msg.sender == pool && !used[id] && id != 0 && amount != 0 && deadline > block.timestamp);
        used[id] = true;
        positions[index] = Position(requester, deadline, !work, id, amount);
        emit Opened(index, id, requester, deadline);
    }

    function release(uint256 index, address caller) external {
        Position storage p = positions[index];
        require(msg.sender == pool && work && !p.released && caller == p.requester && block.timestamp < p.deadline);
        p.released = true;
        emit Released(index);
    }

    function consume(uint256 index, uint256 id) external {
        Position memory p = positions[index];
        require(msg.sender == pool && p.id == id && p.released && (work || block.timestamp < p.deadline));
        delete positions[index];
    }

    function refund(uint256 index) external returns (address, uint128) {
        Position memory p = positions[index];
        require(msg.sender == pool && p.amount != 0 && block.timestamp >= p.deadline);
        require(!work || !p.released, "reserved payout");
        delete positions[index];
        return (p.requester, p.amount);
    }
}

/// Local-only integration pending independent setup, policy and deployment pins.
/// Exact-transfer tokens only. No admin withdrawal or verifier replacement.
contract CalyxShieldedPoolV4 is SparkTree {
    struct Terms {
        address wrapper;
        uint256 id;
        uint128 amount;
        uint256 kind;
        uint64 deadline;
        address refund;
    }
    IV4Asset public immutable token;
    IV4Spend public immutable verifier;
    uint256 public immutable scope;
    uint128 public immutable minimumDeposit;
    /// Distinct reviewers required to activate an ASP root. Even a compromised
    /// reviewer cannot publish a root alone; production sets should also keep a
    /// published bitmap and a minimum approved-set floor in the wallet.
    uint256 public immutable threshold;
    mapping(address => bool) public isReviewer;
    CalyxPassesV4 public immutable gifts;
    CalyxPassesV4 public immutable escrow;
    mapping(uint256 => CalyxPassesV4) public wrapperAt;
    mapping(uint256 => bytes32) public workDelivery;
    mapping(uint256 => bool) public acknowledged;
    // Retain a settlement commitment only for proof-consumed work, never
    // for Gifts, acknowledgement alone, requester release or refunds.
    mapping(uint256 => bytes32) public settledWork;
    event WorkSettled(uint256 indexed index, bytes32 nullifier);
    struct Milestone {
        bytes32 session;
        bytes32 submission;
    }
    mapping(uint256 => Milestone) public milestones;
    mapping(uint256 => address) public arbitrator;
    mapping(uint256 => bool) public refundAwarded;
    event ArbitratorAppointed(uint256 indexed index, address indexed judge);
    event Award(uint256 indexed index, bool workerWins, bytes32 decision);
    mapping(bytes32 => bool) public sessions;
    event SessionFunded(bytes32 indexed session, bytes32 terms, uint256[] indices, uint256 budget);
    event Submitted(uint256 indexed index, bytes32 commitment);
    event Acknowledged(uint256 indexed index, bytes32 delivery);
    mapping(bytes32 => bool) public spent;
    mapping(uint256 => bool) public roots;
    mapping(uint256 => uint256) public rootSize;
    mapping(uint256 => uint256) public eligibleAt;
    mapping(uint256 => uint256) public leaves;
    mapping(uint256 => bool) public delivered;
    mapping(uint256 => bool) public matureRoots;
    uint256 public matureRoot;
    bytes32 public approvedRoot;
    bytes32 public approvedPoolRoot;
    uint256 public approvedCount;
    uint256 public validUntil;
    uint256 public approvalRound;
    struct Vote {
        bytes32 proposal;
        uint256 expires;
    }
    address[] private committee;
    mapping(address => Vote) private votesByReviewer;
    uint256 internal spendCount;
    uint256 private lockChanges;
    bytes32 internal history;
    bool private busy;
    event Verification(uint256 gasUsed);
    event Delivery(uint256 indexed index, uint256 leaf, bytes ciphertext);
    event Spent(bytes32 indexed nullifier);
    event LockOpened(uint256 index, address wrapper, uint256 id, uint128 amount, uint256 kind);
    event LockClosed(uint256 index);
    event Screened(bytes32 root, bytes32 poolRoot, uint256 count, uint256 expiry);
    event ReviewerApproved(bytes32 indexed proposal, address indexed reviewer, uint256 approvals);
    event Matured(uint256 index, uint256 root);

    modifier guarded() {
        require(!busy);
        busy = true;
        _;
        busy = false;
    }

    constructor(
        address a,
        address b,
        IV4Asset asset,
        IV4Spend v,
        bytes32 pin,
        address[] memory reviewers,
        uint256 threshold_,
        uint128 minimumDeposit_
    ) SparkTree(a, b) {
        require(block.chainid == 31337 && address(v).code.length > 0 && address(v).codehash == pin);
        require(address(asset).code.length > 0 && minimumDeposit_ > 0);
        require(reviewers.length >= 2 && reviewers.length <= 10 && threshold_ >= 2 && threshold_ <= reviewers.length);
        for (uint256 i; i < reviewers.length; ++i) {
            require(reviewers[i] != address(0) && !isReviewer[reviewers[i]]);
            isReviewer[reviewers[i]] = true;
            committee.push(reviewers[i]);
        }
        token = asset;
        verifier = v;
        threshold = threshold_;
        minimumDeposit = minimumDeposit_;
        gifts = new CalyxPassesV4(false);
        escrow = new CalyxPassesV4(true);
        matureRoot = root;
        scope = _hash(
            _parameters(), [uint256(401), block.chainid, uint160(address(this)), uint160(address(asset)), 0, 0, 0, 0]
        );
    }

    function checkpoint() external view returns (uint256, uint256, bytes32, uint256, uint256, uint256, bytes32) {
        require(block.timestamp < validUntil);
        return (nextIndex, root, approvedRoot, spendCount, lockChanges, scope, history);
    }

    // Recovery must remain possible even when no reviewer is available.
    function exitCheckpoint() external view returns (uint256, uint256, bytes32, uint256, uint256, uint256, bytes32) {
        return (nextIndex, root, bytes32(0), spendCount, lockChanges, scope, history);
    }

    /// Threshold approval over one published review snapshot. Each reviewer
    /// submits the same (aspRoot, poolRoot, approvedCount) tuple. The tuple is
    /// activated only when `threshold` distinct reviewers agree.
    function approveRoot(bytes32 value, uint256 reviewedRoot, uint256 approvedCount_) external {
        require(isReviewer[msg.sender] && value != 0 && uint256(value) < FIELD);
        require(roots[reviewedRoot], "unknown review snapshot");
        require(approvedCount_ > 0 && approvedCount_ <= rootSize[reviewedRoot], "invalid approved count");
        if (
            approvedRoot == value && approvedPoolRoot == bytes32(reviewedRoot) && approvedCount == approvedCount_
                && block.timestamp < validUntil
        ) return;
        bytes32 proposal = keccak256(abi.encode(value, reviewedRoot, approvedCount_, approvalRound));
        // One outstanding vote per reviewer, replaceable and time bounded.
        Vote storage prior = votesByReviewer[msg.sender];
        require(prior.proposal != proposal || prior.expires <= block.timestamp, "already reviewed");
        votesByReviewer[msg.sender] = Vote(proposal, block.timestamp + 1 hours);
        uint256 votes;
        for (uint256 i; i < committee.length; ++i) {
            Vote storage vote = votesByReviewer[committee[i]];
            if (vote.proposal == proposal && vote.expires > block.timestamp) ++votes;
        }
        emit ReviewerApproved(proposal, msg.sender, votes);
        if (votes == threshold) {
            approvedRoot = value;
            approvedPoolRoot = bytes32(reviewedRoot);
            approvedCount = approvedCount_;
            validUntil = block.timestamp + 1 days;
            ++approvalRound;
            emit Screened(value, bytes32(reviewedRoot), approvedCount_, validUntil);
        }
    }

    function deliver(uint256 index, uint256 leaf, bytes calldata ciphertext) internal virtual {
        require(ciphertext.length == 221);
        require(!delivered[leaf], "duplicate delivery");
        delivered[leaf] = true;
        leaves[index] = leaf;
        eligibleAt[index] = block.timestamp + 7 days;
        history = keccak256(abi.encode(history, uint256(1), index, leaf, keccak256(ciphertext)));
        emit Delivery(index, leaf, ciphertext);
    }

    function depositWithDelivery(uint128 amount, uint256 commitment, bytes calldata ciphertext) external guarded {
        require(amount >= minimumDeposit);
        uint256 balance = token.balanceOf(address(this));
        require(token.transferFrom(msg.sender, address(this), amount));
        require(token.balanceOf(address(this)) == balance + amount);
        bytes memory params = _parameters();
        uint256 leaf = _depositLeaf(params, scope, amount, commitment, address(0), 0);
        deliver(_append(params, leaf), leaf, ciphertext);
        roots[root] = true;
        rootSize[root] = nextIndex;
    }

    // Permissionless sparse insertion at the original position. Prove the
    // slot empty against the current mature root before updating the path.
    function mature(uint256 index, uint256[24] calldata path) external guarded {
        require(index < nextIndex && block.timestamp >= eligibleAt[index]);
        bytes memory params = _parameters();
        uint256 node = _hash(params, [uint256(407), index, leaves[index], 0, 0, 0, 0, 0]);
        uint256 empty;
        for (uint256 i; i < DEPTH; ++i) {
            uint256 s = path[i];
            require(s < FIELD);
            bool right = ((index >> i) & 1) == 1;
            empty = _hash(params, [uint256(405), i, right ? s : empty, right ? empty : s, 0, 0, 0, 0]);
            node = _hash(params, [uint256(405), i, right ? s : node, right ? node : s, 0, 0, 0, 0]);
        }
        require(empty == matureRoot);
        matureRoot = node;
        matureRoots[node] = true;
        emit Matured(index, node);
    }

    /// Verify ownership of the exact locked input without spending it. The
    /// dedicated purpose is never accepted by spend(). The receipt signer
    /// commits to the delivered ciphertext and all public funding terms.
    function acknowledge(ProofEnvelopeLib.ProofEnvelope calldata e, bytes calldata signature) external guarded {
        ProofEnvelopeLib.validateEnvelope(e, address(this));
        bytes32[] calldata w = e.publicInputs;
        require(e.reader == address(this) && e.noteVersion == 4 && w.length == 12 && !spent[w[1]]);
        require(e.expiry <= block.timestamp + 1 hours && keccak256(bytes(e.purpose)) == keccak256("work:ack:v1"));
        require(roots[uint256(w[0])] && w[2] == approvedRoot && block.timestamp < validUntil);
        uint256 index = uint256(w[11]);
        require(wrapperAt[index] == escrow && uint256(w[9]) == uint160(address(escrow)) && !acknowledged[index]);
        (, uint64 deadline, bool released, uint256 id,) = escrow.positions(index);
        require(!released && block.timestamp < deadline && id == uint256(w[10]));
        bytes32 delivery = workDelivery[index];
        bytes32 digest = keccak256(abi.encode(keccak256("CalyxWorkReceipt@1"), block.chainid, address(this), delivery, e.contextHash));
        require(_workerSigned(id, digest, signature), "receipt signer");
        Terms memory empty;
        verify(e, empty, _parameters());
        acknowledged[index] = true;
        emit Acknowledged(index, delivery);
    }

    /// Group already funded, acknowledged work notes into a fixed budget.
    /// Terms commit to the private agreement, including a fresh random salt.
    /// Each per-note worker key must sign the complete ordered schedule.
    function registerSession(bytes32 terms, uint256[] calldata indices, bytes[] calldata signatures)
        external guarded returns (bytes32 session)
    {
        require(terms != 0 && indices.length > 0 && indices.length <= 32 && indices.length == signatures.length);
        bytes32[] memory deliveries = new bytes32[](indices.length);
        for (uint256 i; i < indices.length; ++i) deliveries[i] = workDelivery[indices[i]];
        session = keccak256(abi.encode(keccak256("CalyxMilestones@1"), block.chainid, address(this),
            msg.sender, terms, indices, deliveries));
        require(!sessions[session]);
        sessions[session] = true;
        uint256 budget;
        for (uint256 i; i < indices.length; ++i) {
            uint256 index = indices[i];
            (address requester, uint64 deadline, bool released, uint256 id, uint128 amount) = escrow.positions(index);
            require(requester == msg.sender && !released && block.timestamp < deadline && acknowledged[index]);
            require(milestones[index].session == 0 && _workerSigned(id, session, signatures[i]));
            milestones[index].session = session;
            budget += amount;
        }
        emit SessionFunded(session, terms, indices, budget);
    }

    function _workerSigned(uint256 id, bytes32 digest, bytes calldata sig) private pure returns (bool) {
        if (sig.length != 65 || uint160(id) == 0) return false;
        bytes32 signed = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", digest));
        bytes32 s = bytes32(sig[32:64]);
        return uint256(s) <= 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0 &&
            ecrecover(signed, uint8(sig[64]), bytes32(sig[:32]), s) == address(uint160(id));
    }

    function submitMilestone(uint256 index, bytes32 commitment, bytes calldata signature) external guarded {
        Milestone storage m = milestones[index];
        (, uint64 deadline, bool released, uint256 id,) = escrow.positions(index);
        require(m.session != 0 && commitment != 0 && !released && block.timestamp < deadline && m.submission == 0);
        require(_workerSigned(id, keccak256(abi.encode(keccak256("CalyxSubmission@1"), m.session, index, commitment)), signature));
        m.submission = commitment;
        emit Submitted(index, commitment);
    }

    /// Both parties opt in before submission. The signed session commits
    /// to the deployment, parties, work note and immutable refund deadline.
    function appoint(uint256 index, address judge, bytes calldata signature) external guarded {
        Milestone memory m = milestones[index];
        (address requester, uint64 end, bool paid, uint256 id,) = escrow.positions(index);
        require(requester == msg.sender && block.timestamp < end && !paid && m.session != 0 && m.submission == 0);
        require(judge != address(0) && judge != requester && judge != address(uint160(id)) && arbitrator[index] == address(0));
        require(_workerSigned(id, keccak256(abi.encode(keccak256("CalyxArbitrator@1"), m.session, index, judge)), signature));
        arbitrator[index] = judge;
        emit ArbitratorAppointed(index, judge);
    }

    /// An encrypted ruling is committed by hash. A refund award keeps the
    /// original deadline. An absent arbitrator cannot block a normal expiry.
    function rule(uint256 index, bool workerWins, bytes32 decision) external guarded {
        (address requester, uint64 end, bool paid,,) = escrow.positions(index);
        require(msg.sender == arbitrator[index] && milestones[index].submission != 0 && decision != 0);
        require(block.timestamp < end && !paid && !refundAwarded[index]);
        if (workerWins) escrow.release(index, requester);
        else refundAwarded[index] = true;
        emit Award(index, workerWins, decision);
    }

    function release(uint256 index) external guarded {
        require(!refundAwarded[index]);
        require(wrapperAt[index] == escrow && acknowledged[index], "unacknowledged work");
        require(milestones[index].session == 0 || milestones[index].submission != 0, "missing submission");
        escrow.release(index, msg.sender);
    }

    function close(uint256 index) private {
        delete wrapperAt[index];
        history = keccak256(abi.encode(history, uint256(4), index));
        emit LockClosed(index);
        ++lockChanges;
    }

    function pay(address recipient, uint256 amount) private {
        require(recipient != address(0) && recipient != address(this));
        uint256 balance = token.balanceOf(address(this));
        uint256 received = token.balanceOf(recipient);
        require(token.transfer(recipient, amount));
        require(token.balanceOf(address(this)) == balance - amount && token.balanceOf(recipient) == received + amount);
    }

    function refund(uint256 index) external guarded {
        (address recipient, uint128 amount) = wrapperAt[index].refund(index);
        close(index);
        pay(recipient, amount);
    }

    function verify(ProofEnvelopeLib.ProofEnvelope calldata e, Terms memory t, bytes memory params) internal {
        require(e.proofSystemId == keccak256("calyx-groth16-dev") && e.proofSystemVersion == keccak256("2"));
        require(e.circuitId == keccak256("spend") && e.circuitVersion == keccak256("4-groth16-dev-2"));
        require(e.proof.length == 256);
        (uint256[2] memory a, uint256[2][2] memory b, uint256[2] memory c) =
            abi.decode(e.proof, (uint256[2], uint256[2][2], uint256[2]));
        uint256[20] memory f;
        for (uint256 i; i < 12; ++i) {
            require(uint256(e.publicInputs[i]) < FIELD);
            f[i] = uint256(e.publicInputs[i]);
        }
        f[12] = scope;
        f[13] = uint256(e.contextHash) >> 128;
        f[14] = uint128(uint256(e.contextHash));
        f[15] = _hash(params, [uint256(409), scope, f[13], f[14], f[1], f[6], f[8], 0]);
        f[16] = uint160(t.wrapper);
        f[17] = t.id;
        f[18] = t.amount;
        f[19] = t.kind;
        uint256 beforeGas = gasleft();
        require(verifier.verifyProof(a, b, c, f), "proof");
        emit Verification(beforeGas - gasleft());
    }

    function spend(ProofEnvelopeLib.ProofEnvelope calldata e, bytes[] calldata messages, Terms calldata t)
        external
        guarded
    {
        ProofEnvelopeLib.validateEnvelope(e, address(this));
        require(e.expiry <= block.timestamp + 1 hours);
        bytes32[] calldata w = e.publicInputs;
        require(e.reader == address(this) && e.noteVersion == 4 && w.length == 12 && !spent[w[1]]);
        string memory action = "shield:spend";
        if (w[2] == 0) {
            require(matureRoots[uint256(w[0])] && w[5] != 0 && w[3] == 0 && w[4] == 0);
            require(w[9] == 0 || uint256(w[9]) == uint160(address(escrow)));
            action = "shield:mature";
        } else {
            require(roots[uint256(w[0])] && w[2] == approvedRoot && block.timestamp < validUntil);
        }
        CalyxPassesV4 consumedWrapper;
        uint256 consumedIndex;
        if (w[9] != 0) {
            consumedIndex = uint256(w[11]);
            consumedWrapper = wrapperAt[consumedIndex];
            require(
                address(consumedWrapper) != address(0) &&
                    uint160(address(consumedWrapper)) == uint256(w[9])
            );
            if (w[2] != 0) action = consumedWrapper == gifts ? "gift:redeem" : "escrow:settle";
        }
        CalyxPassesV4 openedWrapper;
        if (t.wrapper != address(0)) {
            require(t.refund == msg.sender && t.kind <= 2);
            openedWrapper = t.kind == 0 ? gifts : escrow;
            require(t.wrapper == address(openedWrapper));
            if (t.kind != 0) require(t.id >> 160 != 0 && t.id >> 252 == 0 && uint160(t.id) != 0);
            action = "lock:fund";
        } else {
            require(t.deadline == 0 && t.refund == address(0) && t.id == 0 && t.amount == 0 && t.kind == 0);
        }
        bytes32 digest = keccak256(abi.encode(messages, t.deadline, uint160(t.refund)));
        bytes memory hexed = new bytes(64);
        bytes16 digits = "0123456789abcdef";
        for (uint256 i; i < 32; ++i) {
            hexed[2 * i] = digits[uint8(digest[i]) >> 4];
            hexed[2 * i + 1] = digits[uint8(digest[i]) & 15];
        }
        require(keccak256(bytes(e.purpose)) == keccak256(abi.encodePacked(action, ":0x", hexed)));
        bytes memory params = _parameters();
        // Verify before touching wrapper, nullifier, tree or payout state.
        verify(e, t, params);
        if (w[9] != 0) {
            consumedWrapper.consume(consumedIndex, uint256(w[10]));
            if (consumedWrapper == escrow) {
                settledWork[consumedIndex] = keccak256(abi.encode(workDelivery[consumedIndex], w[10], w[1]));
                history = keccak256(abi.encode(history, uint256(5), consumedIndex, w[1]));
                emit WorkSettled(consumedIndex, w[1]);
            }
            close(consumedIndex);
        }
        if (t.wrapper != address(0)) {
            if (t.kind != 0) {
                workDelivery[nextIndex] = keccak256(abi.encode(
                    nextIndex, w[3], keccak256(messages[0]), t.id, t.amount, t.kind, t.deadline, t.refund
                ));
            }
            openedWrapper.open(nextIndex, t.id, t.amount, t.deadline, t.refund);
            wrapperAt[nextIndex] = openedWrapper;
            history = keccak256(abi.encode(history, uint256(3), nextIndex, t.wrapper, t.id, t.amount, t.kind));
            ++lockChanges;
            emit LockOpened(nextIndex, t.wrapper, t.id, t.amount, t.kind);
        }
        spent[w[1]] = true;
        ++spendCount;
        history = keccak256(abi.encode(history, uint256(2), w[1]));
        emit Spent(w[1]);
        uint256 x = uint256(w[3]);
        uint256 y = uint256(w[4]);
        if (x != 0 && y != 0) {
            require(messages.length == 2);
            uint256 start = _appendPair(params, x, y);
            deliver(start, x, messages[0]);
            deliver(start + 1, y, messages[1]);
        } else if (x != 0 || y != 0) {
            require(messages.length == 1);
            deliver(_append(params, x + y), x + y, messages[0]);
        } else {
            require(messages.length == 0);
        }
        roots[root] = true;
        rootSize[root] = nextIndex;
        if (w[5] != 0) pay(address(uint160(uint256(w[6]))), uint256(w[5]));
        if (w[7] != 0) pay(address(uint160(uint256(w[8]))), uint256(w[7]));
    }
}
