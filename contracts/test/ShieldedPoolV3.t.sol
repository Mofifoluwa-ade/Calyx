// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/privacy/CalyxShieldedPoolV3.sol";
import "../src/privacy/ProofEnvelopeLib.sol";
import "./mocks/MockTIP20.sol";
import "./mocks/MockContextVerifier.sol";

/// @notice CalyxShieldedPoolV3 tests: outer-leaf value binding, context-bound
/// verifier seam, timelocked verifier/ASP configuration, expiring ASP roots,
/// deposit-only pause, lock gating and proof-based mature-tree ragequit.
/// All proofs use MockContextVerifier; no real Spend relation exists yet.
contract ShieldedPoolV3Test is Test {
    CalyxShieldedPoolV3 pool;
    MockTIP20 token;
    MockContextVerifier verifier;

    address aspManager = address(0xA55);
    address depositor = address(0xD00);
    address reader = address(0x2222222222222222222222222222222222222222);

    bytes32 constant CIRCUIT_ID = keccak256("spend");
    bytes32 constant CIRCUIT_VERSION = keccak256("3");
    bytes32 constant ASP_ROOT = keccak256("asp-root-1");
    bytes32 constant LABEL_OPEN = keccak256("label-open");
    uint64 constant RAGEQUIT_DELAY = 1 hours;
    uint64 constant CONFIG_DELAY = 1 days;
    uint64 constant ASP_ROOT_TTL = 7 days;
    bytes32 constant ZERO32 = bytes32(0);

    function setUp() public {
        vm.warp(1_700_000_000);
        token = new MockTIP20();
        token.transfer(depositor, 1_000_000);
        verifier = new MockContextVerifier();
        pool = new CalyxShieldedPoolV3(
            address(token),
            aspManager,
            RAGEQUIT_DELAY,
            CONFIG_DELAY,
            ASP_ROOT_TTL
        );
        pool.queueVerifierSet(CIRCUIT_ID, CIRCUIT_VERSION, address(verifier), true);
        vm.warp(block.timestamp + CONFIG_DELAY);
        pool.executeVerifierSet(CIRCUIT_ID, CIRCUIT_VERSION);
        vm.prank(aspManager);
        pool.setAspRoot(ASP_ROOT);
        vm.prank(depositor);
        token.approve(address(pool), type(uint256).max);
    }

    function _commitment(uint256 amount) internal view returns (bytes32) {
        return pool.computeCommitment(
            amount,
            bytes32(uint256(7)),
            bytes32(uint256(11)),
            bytes32(uint256(0)),
            address(0),
            ZERO32
        );
    }

    function _deposit(uint256 amount, bytes32 label) internal returns (uint256 leafIndex, bytes32 commitment) {
        commitment = _commitment(amount);
        vm.prank(depositor);
        leafIndex = pool.deposit(amount, commitment, label);
    }

    function _inputs(
        bytes32 root,
        bytes32 nullifier,
        bytes32 aspRootUsed,
        bytes32 out0,
        bytes32 out1,
        uint256 withdrawAmount,
        address recipient,
        uint256 fee,
        address relayer,
        address lock,
        bytes32 lockId
    ) internal pure returns (bytes32[] memory) {
        return _inputsAt(root, nullifier, aspRootUsed, out0, out1, withdrawAmount, recipient, fee, relayer, lock, lockId, 0);
    }

    function _inputsAt(
        bytes32 root,
        bytes32 nullifier,
        bytes32 aspRootUsed,
        bytes32 out0,
        bytes32 out1,
        uint256 withdrawAmount,
        address recipient,
        uint256 fee,
        address relayer,
        address lock,
        bytes32 lockId,
        uint256 depositLeafIndex
    ) internal pure returns (bytes32[] memory inputs) {
        inputs = new bytes32[](12);
        inputs[0] = root;
        inputs[1] = nullifier;
        inputs[2] = aspRootUsed;
        inputs[3] = out0;
        inputs[4] = out1;
        inputs[5] = bytes32(withdrawAmount);
        inputs[6] = bytes32(uint256(uint160(recipient)));
        inputs[7] = bytes32(fee);
        inputs[8] = bytes32(uint256(uint160(relayer)));
        inputs[9] = bytes32(uint256(uint160(lock)));
        inputs[10] = lockId;
        inputs[11] = bytes32(depositLeafIndex);
    }

    function _contextHash(bytes32[] memory inputs, address contextReader, uint64 expiry)
        internal
        view
        returns (bytes32)
    {
        return ProofEnvelopeLib.contextHash(
            contextReader,
            expiry,
            block.chainid,
            address(pool),
            ProofEnvelopeLib.hashLabel("test:purpose"),
            CIRCUIT_ID,
            CIRCUIT_VERSION,
            keccak256(abi.encode(inputs))
        );
    }

    function _envelope(
        bytes32[] memory inputs,
        address contextReader,
        uint64 expiry,
        bool tamperContext
    ) internal view returns (ProofEnvelopeLib.ProofEnvelope memory env) {
        bytes32 context = _contextHash(inputs, contextReader, expiry);
        env = ProofEnvelopeLib.ProofEnvelope({
            envelopeVersion: 1,
            proofSystemId: keccak256("mock-context"),
            proofSystemVersion: keccak256("1"),
            circuitId: CIRCUIT_ID,
            circuitVersion: CIRCUIT_VERSION,
            chainId: block.chainid,
            pool: address(pool),
            reader: contextReader,
            expiry: expiry,
            purpose: "test:purpose",
            contextHash: tamperContext ? bytes32(uint256(1)) : context,
            noteVersion: 3,
            publicInputs: inputs,
            proof: hex"1234"
        });
    }

    function _readyEnvelope(bytes32[] memory inputs, uint64 expiry)
        internal
        returns (ProofEnvelopeLib.ProofEnvelope memory)
    {
        verifier.setExpectedContextHash(_contextHash(inputs, reader, expiry));
        return _envelope(inputs, reader, expiry, false);
    }

    function test_DepositBindsAmountIntoLeafAndRejectsBadDeposits() public {
        uint256 beforeBalance = token.balanceOf(address(pool));
        (uint256 leafIndex, bytes32 commitment) = _deposit(100, LABEL_OPEN);
        bytes32 expectedLeaf = pool.computeLeaf(100, commitment);

        assertEq(leafIndex, 0);
        assertEq(pool.leaves(0), expectedLeaf);
        assertEq(token.balanceOf(address(pool)), beforeBalance + 100);
        assertNotEq(pool.computeLeaf(99, commitment), expectedLeaf);
        assertNotEq(pool.computeLeaf(101, commitment), expectedLeaf);

        (
            uint256 amount,
            bytes32 recordedCommitment,
            bytes32 recordedLeaf,
            address who,
            bytes32 label,
            uint64 at,
            address lock,
            bytes32 lockId,
            bool consumed
        ) = pool.deposits(0);
        assertEq(amount, 100);
        assertEq(recordedCommitment, commitment);
        assertEq(recordedLeaf, expectedLeaf);
        assertEq(who, depositor);
        assertEq(label, LABEL_OPEN);
        assertEq(at, uint64(block.timestamp));
        assertEq(lock, address(0));
        assertEq(lockId, ZERO32);
        assertFalse(consumed);

        bytes32 lockCommitment = pool.computeCommitment(
            100,
            bytes32(uint256(7)),
            bytes32(uint256(11)),
            bytes32(uint256(0)),
            address(0xBEEF),
            bytes32(uint256(1))
        );
        assertNotEq(lockCommitment, commitment);

        vm.startPrank(depositor);
        vm.expectRevert(bytes("amount"));
        pool.deposit(0, commitment, LABEL_OPEN);
        vm.expectRevert(bytes("commitment"));
        pool.deposit(100, ZERO32, LABEL_OPEN);
        vm.stopPrank();

        vm.prank(address(0xBAD));
        vm.expectRevert();
        pool.deposit(100, commitment, LABEL_OPEN);
    }

    function test_InitialRootsMatchTreeZeroRoots() public view {
        bytes32 expectedZeroRoot = 0xcdc72595f74c7b1043d0e1ffbab734648c838dfb0527d971b602bc216c9619ef;
        assertEq(pool.currentRoot(), expectedZeroRoot);
        assertEq(pool.currentMatureRoot(), expectedZeroRoot);
        assertTrue(pool.isKnownRoot(expectedZeroRoot));
        assertTrue(pool.isKnownMatureRoot(expectedZeroRoot));
    }

    function test_CommitmentLeafAndNullifierVectorsMatchSdk() public {
        CalyxShieldedPoolV3 vectorPool = new CalyxShieldedPoolV3(
            address(0x1111111111111111111111111111111111111111),
            aspManager,
            RAGEQUIT_DELAY,
            CONFIG_DELAY,
            ASP_ROOT_TTL
        );
        bytes32 commitment = vectorPool.computeCommitment(
            100, bytes32(uint256(7)), bytes32(uint256(11)), bytes32(uint256(0)), address(0), ZERO32
        );
        assertEq(commitment, 0x32a3c9e391cad49a5d158c75f13b1211590c3774aed7701b5f10dd666df0e048);
        bytes32 leaf = vectorPool.computeLeaf(100, commitment);
        assertEq(leaf, 0x529c58719eeacfd715d5c3c2de58dbc8a1e136a31544942d25ca91fdb326c4b0);

        bytes32 locked = vectorPool.computeCommitment(
            100, bytes32(uint256(7)), bytes32(uint256(11)), bytes32(uint256(0)), address(0xBEEF), bytes32(uint256(1))
        );
        assertEq(locked, 0x140978a548c3ccb4605bc9d909833f35dc7b708bff25afa4e45f6de501695ff1);

        bytes32 nullifier = keccak256(
            abi.encode(
                keccak256("CalyxNullifier@3"),
                leaf,
                bytes32(uint256(5)),
                uint256(0)
            )
        );
        assertEq(nullifier, 0xc7529efb31e01f7fe8ec917b375533427abf6c935a6fc090151842104203a75a);
    }

    function test_VerifierChangesAreTimelockedAndQueuedByOwner() public {
        bytes32 nextVersion = keccak256("4");
        pool.queueVerifierSet(keccak256("other"), nextVersion, address(verifier), true);

        vm.expectRevert(bytes("timelock"));
        pool.executeVerifierSet(keccak256("other"), nextVersion);

        vm.warp(block.timestamp + CONFIG_DELAY);
        pool.executeVerifierSet(keccak256("other"), nextVersion);
        assertEq(pool.verifiers(keccak256("other"), nextVersion), address(verifier));

        vm.prank(aspManager);
        vm.expectRevert(bytes("not owner"));
        pool.queueVerifierSet(CIRCUIT_ID, keccak256("5"), address(verifier), true);

        pool.queueVerifierSet(keccak256("other"), nextVersion, address(0), false);
        pool.cancelVerifierSet(keccak256("other"), nextVersion);
        vm.expectRevert(bytes("no pending verifier"));
        pool.executeVerifierSet(keccak256("other"), nextVersion);
    }

    function test_OwnershipChangeInvalidatesOldOwnerQueuedActions() public {
        address newOwner = address(0x1234);
        pool.queueVerifierSet(CIRCUIT_ID, keccak256("stale"), address(verifier), true);
        pool.queueAspManager(address(0x7777));

        pool.transferOwnership(newOwner);
        vm.prank(newOwner);
        pool.acceptOwnership();

        vm.warp(block.timestamp + CONFIG_DELAY);
        vm.expectRevert(bytes("stale epoch"));
        pool.executeVerifierSet(CIRCUIT_ID, keccak256("stale"));
        vm.expectRevert(bytes("no pending asp"));
        pool.executeAspManager();

        vm.prank(newOwner);
        pool.queueVerifierSet(CIRCUIT_ID, keccak256("fresh"), address(verifier), true);
        vm.warp(block.timestamp + CONFIG_DELAY);
        pool.executeVerifierSet(CIRCUIT_ID, keccak256("fresh"));
        assertEq(pool.verifiers(CIRCUIT_ID, keccak256("fresh")), address(verifier));
    }

    function test_AspManagerChangesAreTimelocked() public {
        address newAsp = address(0x7777);
        pool.queueAspManager(newAsp);

        vm.expectRevert(bytes("timelock"));
        pool.executeAspManager();

        vm.warp(block.timestamp + CONFIG_DELAY);
        pool.executeAspManager();
        assertEq(pool.aspManager(), newAsp);

        vm.prank(aspManager);
        vm.expectRevert(bytes("not asp"));
        pool.setAspRoot(keccak256("old-asp-root"));

        vm.prank(newAsp);
        pool.setAspRoot(keccak256("new-asp-root"));
        assertEq(pool.aspRoot(), keccak256("new-asp-root"));

        pool.queueAspManager(address(0x8888));
        pool.cancelAspManager();
        vm.warp(block.timestamp + CONFIG_DELAY);
        vm.expectRevert(bytes("no pending asp"));
        pool.executeAspManager();
    }

    function test_DepositsPausedOnlyBlocksNewDeposits() public {
        (uint256 leafIndex, bytes32 commitment) = _deposit(100, LABEL_OPEN);

        pool.setDepositsPaused(true);
        assertTrue(pool.depositsPaused());
        vm.prank(depositor);
        vm.expectRevert(bytes("deposits paused"));
        pool.deposit(100, commitment, LABEL_OPEN);

        // Existing funds can still be spent / exited while deposits are paused.
        uint64 expiry = uint64(block.timestamp + 1 days);
        bytes32[] memory inputs = _inputs(
            pool.currentRoot(), keccak256("n-pause"), ASP_ROOT, keccak256("out-pause"), ZERO32, 0, address(0), 0, address(0), address(0), ZERO32
        );
        pool.spend(_readyEnvelope(inputs, expiry));
        assertTrue(pool.nullifierSpent(keccak256("n-pause")));

        vm.prank(aspManager);
        vm.expectRevert(bytes("not owner"));
        pool.setDepositsPaused(false);
        pool.setDepositsPaused(false);
        assertFalse(pool.depositsPaused());
        assertGt(pool.nextLeafIndex(), leafIndex);
    }

    function test_SpendUsesContextBoundVerifierAndRejectsRewrap() public {
        _deposit(100, LABEL_OPEN);
        uint64 expiry = uint64(block.timestamp + 1 days);
        bytes32[] memory inputs = _inputs(
            pool.currentRoot(), keccak256("nullifier-1"), ASP_ROOT, keccak256("out-1"), ZERO32, 0, address(0), 0, address(0), address(0), ZERO32
        );
        ProofEnvelopeLib.ProofEnvelope memory env = _readyEnvelope(inputs, expiry);

        // Same proof bytes/public inputs, different reader and a self-consistent
        // new context hash. The verifier expected the original context, so the
        // pool's context hash forwarding makes the rewrap fail before the
        // nullifier is consumed.
        address otherReader = address(0x3333333333333333333333333333333333333333);
        ProofEnvelopeLib.ProofEnvelope memory rewrapped = _envelope(inputs, otherReader, expiry, false);
        vm.expectRevert(bytes("invalid proof"));
        pool.spend(rewrapped);

        ProofEnvelopeLib.ProofEnvelope memory tampered = _envelope(inputs, reader, expiry, true);
        vm.expectRevert();
        pool.spend(tampered);

        bytes32 spent = pool.spend(env);
        assertEq(spent, keccak256("nullifier-1"));
        assertTrue(pool.nullifierSpent(spent));
        assertEq(pool.leaves(1), keccak256("out-1"));

        vm.expectRevert(bytes("nullifier spent"));
        pool.spend(env);
    }

    function test_SpendRejectsExpiredAspRootUntilRefreshed() public {
        _deposit(100, LABEL_OPEN);
        bytes32 nullifier = keccak256("n-expired-asp");
        uint64 expiry = uint64(block.timestamp + 30 days);

        vm.warp(block.timestamp + ASP_ROOT_TTL + 1);
        bytes32[] memory expiredInputs = _inputs(
            pool.currentRoot(), nullifier, ASP_ROOT, keccak256("out-asp"), ZERO32, 0, address(0), 0, address(0), address(0), ZERO32
        );
        bytes32 context = _contextHash(expiredInputs, reader, expiry);
        verifier.setExpectedContextHash(context);
        vm.expectRevert(bytes("asp root"));
        pool.spend(_envelope(expiredInputs, reader, expiry, false));

        bytes32 nextRoot = keccak256("asp-root-2");
        vm.prank(aspManager);
        pool.setAspRoot(nextRoot);
        bytes32[] memory freshInputs = _inputs(
            pool.currentRoot(), nullifier, nextRoot, keccak256("out-asp"), ZERO32, 0, address(0), 0, address(0), address(0), ZERO32
        );
        context = _contextHash(freshInputs, reader, expiry);
        verifier.setExpectedContextHash(context);
        pool.spend(_envelope(freshInputs, reader, expiry, false));
        assertTrue(pool.nullifierSpent(nullifier));
    }

    function test_LockedNoteRequiresLockContractCallerAndMatchingRecord() public {
        address lock = address(0xB0B);
        bytes32 lockId = keccak256("pass-7");
        token.transfer(lock, 1_000);
        vm.startPrank(lock);
        token.approve(address(pool), type(uint256).max);
        bytes32 lockedCommitment = pool.computeCommitment(
            100, bytes32(uint256(7)), bytes32(uint256(11)), bytes32(uint256(0)), lock, lockId
        );
        uint256 leafIndex = pool.depositLocked(100, lockedCommitment, LABEL_OPEN, lockId);
        vm.stopPrank();

        uint64 expiry = uint64(block.timestamp + 1 days);
        bytes32[] memory inputs = _inputsAt(
            pool.currentRoot(),
            keccak256("n-lock"),
            ASP_ROOT,
            keccak256("out-lock"),
            ZERO32,
            0,
            address(0),
            0,
            address(0),
            lock,
            lockId,
            leafIndex
        );
        ProofEnvelopeLib.ProofEnvelope memory env = _readyEnvelope(inputs, expiry);

        // Non-lock callers cannot spend a locked note, and cannot bypass the
        // lock by presenting zero lock fields with the locked deposit index.
        vm.expectRevert(bytes("lock"));
        pool.spend(env);
        bytes32[] memory unlockedView = _inputs(
            pool.currentRoot(), keccak256("n-unlocked-view"), ASP_ROOT, keccak256("out-lock"), ZERO32, 0, address(0), 0, address(0), address(0), ZERO32
        );
        unlockedView[11] = bytes32(uint256(1));
        ProofEnvelopeLib.ProofEnvelope memory unlockedEnv = _readyEnvelope(unlockedView, expiry);
        vm.expectRevert(bytes("leaf index"));
        pool.spend(unlockedEnv);

        // The lock contract can spend, but only once and only with the exact
        // recorded lock id and deposit leaf index.
        verifier.setExpectedContextHash(_contextHash(inputs, reader, expiry));
        vm.prank(lock);
        pool.spend(env);
        assertTrue(pool.nullifierSpent(keccak256("n-lock")));
        (,,,, , , address recordedLock, bytes32 recordedLockId, bool consumed) = pool.deposits(leafIndex);
        assertEq(recordedLock, lock);
        assertEq(recordedLockId, lockId);
        assertTrue(consumed);

        vm.prank(lock);
        vm.expectRevert(bytes("nullifier spent"));
        pool.spend(env);

        bytes32[] memory consumedInputs = _inputsAt(
            pool.currentRoot(),
            keccak256("n-consumed"),
            ASP_ROOT,
            keccak256("out-consumed"),
            ZERO32,
            0,
            address(0),
            0,
            address(0),
            lock,
            lockId,
            leafIndex
        );
        ProofEnvelopeLib.ProofEnvelope memory consumedEnv = _readyEnvelope(consumedInputs, expiry);
        vm.prank(lock);
        vm.expectRevert(bytes("consumed"));
        pool.spend(consumedEnv);

        bytes32[] memory badLockId = _inputsAt(
            pool.currentRoot(),
            keccak256("n-lock-id"),
            ASP_ROOT,
            keccak256("out-lock"),
            ZERO32,
            0,
            address(0),
            0,
            address(0),
            lock,
            keccak256("wrong-pass"),
            leafIndex
        );
        ProofEnvelopeLib.ProofEnvelope memory badEnv = _readyEnvelope(badLockId, expiry);
        vm.prank(lock);
        vm.expectRevert(bytes("lock record"));
        pool.spend(badEnv);

        bytes32[] memory badLeaf = _inputsAt(
            pool.currentRoot(),
            keccak256("n-lock-leaf"),
            ASP_ROOT,
            keccak256("out-lock"),
            ZERO32,
            0,
            address(0),
            0,
            address(0),
            lock,
            lockId,
            leafIndex + 1
        );
        ProofEnvelopeLib.ProofEnvelope memory badLeafEnv = _readyEnvelope(badLeaf, expiry);
        vm.prank(lock);
        vm.expectRevert(bytes("lock record"));
        pool.spend(badLeafEnv);

        vm.prank(lock);
        vm.expectRevert(bytes("lock id used"));
        pool.depositLocked(100, lockedCommitment, LABEL_OPEN, lockId);
    }

    function test_MatureRagequitRequiresDelayAndBypassesAsp() public {
        _deposit(77, LABEL_OPEN);
        (uint256 leafIndex,) = _deposit(100, LABEL_OPEN);
        bytes32 emptyMatureRoot = pool.currentMatureRoot();

        vm.expectRevert(bytes("delay"));
        pool.matureLeaf(leafIndex);

        vm.warp(block.timestamp + RAGEQUIT_DELAY + 1);
        pool.matureLeaf(leafIndex);
        assertEq(pool.nextMatureLeafIndex(), 1);
        assertEq(pool.matureLeaves(0), pool.leaves(leafIndex));
        assertTrue(pool.matureInserted(leafIndex));
        assertNotEq(pool.currentMatureRoot(), emptyMatureRoot);
        assertTrue(pool.isKnownMatureRoot(pool.currentMatureRoot()));
        assertNotEq(pool.currentMatureRoot(), pool.currentRoot());

        vm.expectRevert(bytes("already mature"));
        pool.matureLeaf(leafIndex);

        address recipient = address(0xBEEF);
        bytes32 nullifier = keccak256("n-ragequit");
        uint64 expiry = uint64(block.timestamp + 1 days);
        bytes32[] memory inputs = _inputs(
            pool.currentMatureRoot(), nullifier, ZERO32, ZERO32, ZERO32, 100, recipient, 0, address(0), address(0), ZERO32
        );
        ProofEnvelopeLib.ProofEnvelope memory env = _readyEnvelope(inputs, expiry);
        uint256 beforeBalance = token.balanceOf(recipient);

        pool.ragequitWithProof(env);
        assertEq(token.balanceOf(recipient), beforeBalance + 100);
        assertTrue(pool.nullifierSpent(nullifier));

        // Normal spend cannot use a mature-only root.
        bytes32[] memory mainInputs = _inputs(
            pool.currentMatureRoot(), keccak256("n-wrong-root"), ASP_ROOT, keccak256("out-mature"), ZERO32, 0, address(0), 0, address(0), address(0), ZERO32
        );
        ProofEnvelopeLib.ProofEnvelope memory mainEnv = _readyEnvelope(mainInputs, expiry);
        vm.expectRevert(bytes("unknown root"));
        pool.spend(mainEnv);

        // Same nullifier cannot be used again through the mature path.
        vm.expectRevert(bytes("nullifier spent"));
        pool.ragequitWithProof(env);
    }

    function test_MatureRagequitRejectsZeroWithdrawAspRootAndSpentNullifier() public {
        (uint256 leafIndex,) = _deposit(100, LABEL_OPEN);
        vm.warp(block.timestamp + RAGEQUIT_DELAY + 1);
        pool.matureLeaf(leafIndex);
        bytes32 matureRoot = pool.currentMatureRoot();
        uint64 expiry = uint64(block.timestamp + 1 days);

        bytes32[] memory zero =
            _inputs(matureRoot, keccak256("n-zero"), ZERO32, ZERO32, ZERO32, 0, address(0xBEEF), 0, address(0), address(0), ZERO32);
        ProofEnvelopeLib.ProofEnvelope memory zeroEnv = _readyEnvelope(zero, expiry);
        vm.expectRevert(bytes("withdraw"));
        pool.ragequitWithProof(zeroEnv);

        bytes32[] memory withAsp =
            _inputs(matureRoot, keccak256("n-asp"), ASP_ROOT, ZERO32, ZERO32, 100, address(0xBEEF), 0, address(0), address(0), ZERO32);
        ProofEnvelopeLib.ProofEnvelope memory aspEnv = _readyEnvelope(withAsp, expiry);
        vm.expectRevert(bytes("asp root"));
        pool.ragequitWithProof(aspEnv);

        bytes32 nullifier = keccak256("n-shared");
        bytes32[] memory mainSpend =
            _inputs(pool.currentRoot(), nullifier, ASP_ROOT, keccak256("out-shared"), ZERO32, 0, address(0), 0, address(0), address(0), ZERO32);
        pool.spend(_readyEnvelope(mainSpend, expiry));

        bytes32[] memory matureExit =
            _inputs(matureRoot, nullifier, ZERO32, ZERO32, ZERO32, 100, address(0xBEEF), 0, address(0), address(0), ZERO32);
        ProofEnvelopeLib.ProofEnvelope memory matureEnv = _readyEnvelope(matureExit, expiry);
        vm.expectRevert(bytes("nullifier spent"));
        pool.ragequitWithProof(matureEnv);
    }

    function test_LockedMatureNoteStillRequiresLockCaller() public {
        address lock = address(0xB0B);
        bytes32 lockId = keccak256("id");
        token.transfer(lock, 1_000);
        vm.startPrank(lock);
        token.approve(address(pool), type(uint256).max);
        bytes32 commitment = pool.computeCommitment(
            50, bytes32(uint256(7)), bytes32(uint256(11)), bytes32(uint256(0)), lock, lockId
        );
        uint256 leafIndex = pool.depositLocked(50, commitment, LABEL_OPEN, lockId);
        vm.stopPrank();
        vm.warp(block.timestamp + RAGEQUIT_DELAY + 1);
        pool.matureLeaf(leafIndex);

        uint64 expiry = uint64(block.timestamp + 1 days);
        bytes32[] memory inputs = _inputsAt(
            pool.currentMatureRoot(),
            keccak256("n-locked-mature"),
            ZERO32,
            ZERO32,
            ZERO32,
            50,
            address(0xBEEF),
            0,
            address(0),
            lock,
            lockId,
            leafIndex
        );
        ProofEnvelopeLib.ProofEnvelope memory env = _readyEnvelope(inputs, expiry);
        vm.expectRevert(bytes("lock"));
        pool.ragequitWithProof(env);

        vm.prank(lock);
        pool.ragequitWithProof(env);
        assertTrue(pool.nullifierSpent(keccak256("n-locked-mature")));
    }

    function test_LockedDepositRefundOnlyByLockAfterDelayOnce() public {
        address lock = address(0xB0B);
        bytes32 lockId = keccak256("refund-id");
        token.transfer(lock, 1_000);
        vm.startPrank(lock);
        token.approve(address(pool), type(uint256).max);
        bytes32 commitment = pool.computeCommitment(
            75, bytes32(uint256(7)), bytes32(uint256(11)), bytes32(uint256(0)), lock, lockId
        );
        uint256 leafIndex = pool.depositLocked(75, commitment, LABEL_OPEN, lockId);
        vm.stopPrank();

        vm.expectRevert(bytes("not lock"));
        pool.refundLockedDeposit(leafIndex);

        vm.prank(lock);
        vm.expectRevert(bytes("delay"));
        pool.refundLockedDeposit(leafIndex);

        vm.warp(block.timestamp + RAGEQUIT_DELAY + 1);
        // Once the lock contract refunds, the deposit cannot be matured or
        // spent through the proof path.
        uint256 beforeBalance = token.balanceOf(lock);
        vm.prank(lock);
        uint256 refunded = pool.refundLockedDeposit(leafIndex);
        assertEq(refunded, 75);
        assertEq(token.balanceOf(lock) - beforeBalance, 75);

        vm.prank(lock);
        vm.expectRevert(bytes("consumed"));
        pool.refundLockedDeposit(leafIndex);

        vm.expectRevert(bytes("consumed"));
        pool.matureLeaf(leafIndex);

        uint64 expiry = uint64(block.timestamp + 1 days);
        bytes32[] memory inputs = _inputsAt(
            pool.currentRoot(),
            keccak256("n-refunded"),
            ASP_ROOT,
            keccak256("out-refunded"),
            ZERO32,
            0,
            address(0),
            0,
            address(0),
            lock,
            lockId,
            leafIndex
        );
        ProofEnvelopeLib.ProofEnvelope memory env = _readyEnvelope(inputs, expiry);
        vm.prank(lock);
        vm.expectRevert(bytes("consumed"));
        pool.spend(env);
    }

    function test_SpendRejectsMalformedExitInputs() public {
        _deposit(100, LABEL_OPEN);
        uint64 expiry = uint64(block.timestamp + 1 days);
        address recipient = address(0xBEEF);
        address relayer = address(0xCAFE);

        bytes32[] memory noOutputs =
            _inputs(pool.currentRoot(), keccak256("n1"), ASP_ROOT, ZERO32, ZERO32, 0, address(0), 0, address(0), address(0), ZERO32);
        ProofEnvelopeLib.ProofEnvelope memory noOutputsEnv = _readyEnvelope(noOutputs, expiry);
        vm.expectRevert(bytes("no outputs"));
        pool.spend(noOutputsEnv);

        bytes32[] memory duplicate =
            _inputs(pool.currentRoot(), keccak256("n2"), ASP_ROOT, keccak256("same"), keccak256("same"), 0, address(0), 0, address(0), address(0), ZERO32);
        ProofEnvelopeLib.ProofEnvelope memory duplicateEnv = _readyEnvelope(duplicate, expiry);
        vm.expectRevert(bytes("duplicate output"));
        pool.spend(duplicateEnv);

        bytes32[] memory missingRecipient =
            _inputs(pool.currentRoot(), keccak256("n3"), ASP_ROOT, ZERO32, ZERO32, 10, address(0), 0, address(0), address(0), ZERO32);
        ProofEnvelopeLib.ProofEnvelope memory missingRecipientEnv = _readyEnvelope(missingRecipient, expiry);
        vm.expectRevert(bytes("recipient"));
        pool.spend(missingRecipientEnv);

        bytes32[] memory missingRelayer =
            _inputs(pool.currentRoot(), keccak256("n4"), ASP_ROOT, ZERO32, ZERO32, 10, recipient, 1, address(0), address(0), ZERO32);
        ProofEnvelopeLib.ProofEnvelope memory missingRelayerEnv = _readyEnvelope(missingRelayer, expiry);
        vm.expectRevert(bytes("relayer"));
        pool.spend(missingRelayerEnv);

        bytes32[] memory overdraw =
            _inputs(pool.currentRoot(), keccak256("n5"), ASP_ROOT, ZERO32, ZERO32, 90, recipient, 11, relayer, address(0), ZERO32);
        ProofEnvelopeLib.ProofEnvelope memory overdrawEnv = _readyEnvelope(overdraw, expiry);
        vm.expectRevert(bytes("pool balance"));
        pool.spend(overdrawEnv);

        bytes32[] memory wrongVersion = _inputs(
            pool.currentRoot(), keccak256("n6"), ASP_ROOT, keccak256("out"), ZERO32, 0, address(0), 0, address(0), address(0), ZERO32
        );
        ProofEnvelopeLib.ProofEnvelope memory wrongVersionEnv = _readyEnvelope(wrongVersion, expiry);
        wrongVersionEnv.noteVersion = 2;
        vm.expectRevert(bytes("note version"));
        pool.spend(wrongVersionEnv);

        bytes32[] memory unknownAsp =
            _inputs(pool.currentRoot(), keccak256("n7"), keccak256("no-asp"), keccak256("out"), ZERO32, 0, address(0), 0, address(0), address(0), ZERO32);
        ProofEnvelopeLib.ProofEnvelope memory unknownAspEnv = _readyEnvelope(unknownAsp, expiry);
        vm.expectRevert(bytes("asp root"));
        pool.spend(unknownAspEnv);
    }
}
