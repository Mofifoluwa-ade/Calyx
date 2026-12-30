// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/privacy/CalyxPrivateEscrow.sol";
import "../src/privacy/CalyxShieldedPoolV3.sol";
import "../src/privacy/ProofEnvelopeLib.sol";
import "./mocks/MockTIP20.sol";
import "./mocks/MockContextVerifier.sol";

/// @notice CalyxPrivateEscrow tests over CalyxShieldedPoolV3 locked deposits:
/// invite/market sessions, salted invite acceptance, worker claim, proof-bound
/// settlement, in-pool outputs, relayer fees and refunds. Proofs use
/// MockContextVerifier; no real Spend relation exists yet.
contract CalyxPrivateEscrowTest is Test {
    MockTIP20 token;
    CalyxShieldedPoolV3 pool;
    CalyxPrivateEscrow escrow;
    MockContextVerifier verifier;

    address aspManager = address(0xA55);
    address requester = address(0xC0FFEE);
    address worker = address(0xBEEF);
    address relayer = address(0xFEED);
    address stranger = address(0xBAD);
    address reader = address(0x2222222222222222222222222222222222222222);

    bytes32 constant CIRCUIT_ID = keccak256("spend");
    bytes32 constant CIRCUIT_VERSION = keccak256("3");
    bytes32 constant ASP_ROOT = keccak256("asp-root-1");
    bytes32 constant LABEL_OPEN = keccak256("escrow-label-open");
    uint64 constant RAGEQUIT_DELAY = 1 hours;
    uint64 constant CONFIG_DELAY = 1 days;
    uint64 constant ASP_ROOT_TTL = 7 days;
    bytes32 constant SALT = keccak256("invite-salt");
    uint256 constant AMOUNT = 40_000_000;
    bytes32 constant ZERO32 = bytes32(0);

    function setUp() public {
        vm.warp(1_700_000_000);
        token = new MockTIP20();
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
        escrow = new CalyxPrivateEscrow(address(pool));
        token.transfer(requester, 1_000_000_000);
        vm.prank(requester);
        token.approve(address(escrow), type(uint256).max);
    }

    function _commitment(uint256 sessionId, uint256 amount) internal view returns (bytes32) {
        return pool.computeCommitment(
            amount,
            bytes32(uint256(0x1234)),
            bytes32(uint256(0x5678)),
            bytes32(uint256(0)),
            address(escrow),
            escrow.sessionLockId(sessionId)
        );
    }

    function _createSession(
        CalyxPrivateEscrow.SessionMode mode,
        uint256 budget,
        uint256 minBudget,
        uint256 maxBudget,
        bytes32 inviteHash,
        uint64 expiry
    ) internal returns (uint256 sessionId, bytes32 commitment) {
        sessionId = escrow.sessionCount();
        commitment = _commitment(sessionId, budget);
        vm.prank(requester);
        escrow.createSession(
            mode,
            budget,
            minBudget,
            maxBudget,
            commitment,
            LABEL_OPEN,
            inviteHash,
            expiry,
            keccak256("session-meta")
        );
    }

    function _createInvite(uint256 budget, uint64 expiry) internal returns (uint256 sessionId) {
        (sessionId,) = _createSession(
            CalyxPrivateEscrow.SessionMode.Invite,
            budget,
            0,
            0,
            escrow.inviteHashOf(worker, SALT),
            expiry
        );
    }

    function _createMarket(uint256 budget, uint256 minBudget, uint256 maxBudget)
        internal
        returns (uint256 sessionId)
    {
        (sessionId,) = _createSession(
            CalyxPrivateEscrow.SessionMode.Market,
            budget,
            minBudget,
            maxBudget,
            ZERO32,
            uint64(block.timestamp + 1 days)
        );
    }

    function _inputs(
        uint256 sessionId,
        uint256 leafIndex,
        bytes32 nullifier,
        bytes32 out0,
        bytes32 out1,
        uint256 withdrawAmount,
        address recipient,
        uint256 fee,
        address feeRelayer
    ) internal view returns (bytes32[] memory inputs) {
        inputs = new bytes32[](12);
        inputs[0] = pool.currentRoot();
        inputs[1] = nullifier;
        inputs[2] = ASP_ROOT;
        inputs[3] = out0;
        inputs[4] = out1;
        inputs[5] = bytes32(withdrawAmount);
        inputs[6] = bytes32(uint256(uint160(recipient)));
        inputs[7] = bytes32(fee);
        inputs[8] = bytes32(uint256(uint160(feeRelayer)));
        inputs[9] = bytes32(uint256(uint160(address(escrow))));
        inputs[10] = escrow.sessionLockId(sessionId);
        inputs[11] = bytes32(leafIndex);
    }

    function _envelopeWithPurpose(bytes32[] memory inputs, uint64 expiry, string memory purpose)
        internal
        returns (ProofEnvelopeLib.ProofEnvelope memory env)
    {
        bytes32 context = ProofEnvelopeLib.contextHash(
            reader,
            expiry,
            block.chainid,
            address(pool),
            ProofEnvelopeLib.hashLabel(purpose),
            CIRCUIT_ID,
            CIRCUIT_VERSION,
            keccak256(abi.encode(inputs))
        );
        verifier.setExpectedContextHash(context);
        env = ProofEnvelopeLib.ProofEnvelope({
            envelopeVersion: 1,
            proofSystemId: keccak256("mock-context"),
            proofSystemVersion: keccak256("1"),
            circuitId: CIRCUIT_ID,
            circuitVersion: CIRCUIT_VERSION,
            chainId: block.chainid,
            pool: address(pool),
            reader: reader,
            expiry: expiry,
            purpose: purpose,
            contextHash: context,
            noteVersion: 3,
            publicInputs: inputs,
            proof: hex"1234"
        });
    }

    function _envelope(bytes32[] memory inputs, uint64 expiry)
        internal
        returns (ProofEnvelopeLib.ProofEnvelope memory)
    {
        return _envelopeWithPurpose(inputs, expiry, "escrow:settle");
    }

    function test_CreateInviteSessionUsesLockedDepositAndRecordsSession() public {
        uint64 expiry = uint64(block.timestamp + 1 days);
        uint256 beforeBalance = token.balanceOf(requester);
        bytes32 invitationHash = escrow.inviteHashOf(worker, SALT);
        bytes32 commitment = _commitment(0, AMOUNT);

        vm.prank(requester);
        vm.expectEmit(true, true, true, true, address(escrow));
        emit CalyxPrivateEscrow.SessionOpened(
            0,
            CalyxPrivateEscrow.SessionMode.Invite,
            requester,
            address(token),
            AMOUNT,
            0,
            0,
            commitment,
            0,
            invitationHash,
            keccak256("session-meta"),
            expiry
        );
        uint256 sessionId = escrow.createSession(
            CalyxPrivateEscrow.SessionMode.Invite,
            AMOUNT,
            0,
            0,
            commitment,
            LABEL_OPEN,
            invitationHash,
            expiry,
            keccak256("session-meta")
        );

        assertEq(sessionId, 0);
        assertEq(escrow.sessionCount(), 1);
        assertEq(escrow.sessionLockId(0), bytes32(uint256(1)));
        assertEq(token.balanceOf(requester), beforeBalance - AMOUNT);
        assertEq(token.balanceOf(address(pool)), AMOUNT);
        assertEq(token.balanceOf(address(escrow)), 0);
        assertEq(pool.leaves(0), pool.computeLeaf(AMOUNT, commitment));

        (
            uint256 deposited,
            bytes32 recordCommitment,
            bytes32 recordLeaf,
            address depositor,
            bytes32 label,
            uint64 at,
            address lock,
            bytes32 lockId,
            bool consumed
        ) = pool.deposits(0);
        assertEq(deposited, AMOUNT);
        assertEq(recordCommitment, commitment);
        assertEq(recordLeaf, pool.computeLeaf(AMOUNT, commitment));
        assertEq(depositor, address(escrow));
        assertEq(label, LABEL_OPEN);
        assertGt(at, 0);
        assertEq(lock, address(escrow));
        assertEq(lockId, escrow.sessionLockId(0));
        assertFalse(consumed);

        CalyxPrivateEscrow.Session memory session = escrow.getSession(sessionId);
        assertEq(uint256(session.mode), uint256(CalyxPrivateEscrow.SessionMode.Invite));
        assertEq(uint256(session.state), uint256(CalyxPrivateEscrow.SessionState.Open));
        assertEq(session.requester, requester);
        assertEq(session.worker, address(0));
        assertEq(session.token, address(token));
        assertEq(session.budget, AMOUNT);
        assertEq(session.minBudget, 0);
        assertEq(session.maxBudget, 0);
        assertEq(session.commitment, commitment);
        assertEq(session.leafIndex, 0);
        assertEq(session.inviteHash, invitationHash);
        assertEq(session.metadataHash, keccak256("session-meta"));
        assertEq(session.expiry, expiry);
        assertEq(session.createdAt, uint64(block.timestamp));
        assertEq(session.settledNullifier, ZERO32);
    }

    function test_CreateRejectsInvalidInputsAndShortAllowance() public {
        uint64 expiry = uint64(block.timestamp + 1 days);
        bytes32 commitment = _commitment(0, 1);

        vm.startPrank(requester);
        vm.expectRevert(bytes("budget"));
        escrow.createSession(
            CalyxPrivateEscrow.SessionMode.Invite, 0, 0, 0, commitment, LABEL_OPEN, keccak256("invite"), expiry, ZERO32
        );
        vm.expectRevert(bytes("commitment"));
        escrow.createSession(
            CalyxPrivateEscrow.SessionMode.Invite, 1, 0, 0, ZERO32, LABEL_OPEN, keccak256("invite"), expiry, ZERO32
        );
        vm.expectRevert(bytes("expiry"));
        escrow.createSession(
            CalyxPrivateEscrow.SessionMode.Invite,
            1,
            0,
            0,
            commitment,
            LABEL_OPEN,
            keccak256("invite"),
            uint64(block.timestamp),
            ZERO32
        );
        vm.expectRevert(bytes("invite hash"));
        escrow.createSession(
            CalyxPrivateEscrow.SessionMode.Invite, 1, 0, 0, commitment, LABEL_OPEN, ZERO32, expiry, ZERO32
        );
        vm.expectRevert(bytes("invite hash"));
        escrow.createSession(
            CalyxPrivateEscrow.SessionMode.Market,
            50,
            10,
            100,
            commitment,
            LABEL_OPEN,
            keccak256("invite"),
            expiry,
            ZERO32
        );
        vm.expectRevert(bytes("band"));
        escrow.createSession(
            CalyxPrivateEscrow.SessionMode.Market, 50, 0, 100, commitment, LABEL_OPEN, ZERO32, expiry, ZERO32
        );
        vm.expectRevert(bytes("band"));
        escrow.createSession(
            CalyxPrivateEscrow.SessionMode.Market, 50, 60, 100, commitment, LABEL_OPEN, ZERO32, expiry, ZERO32
        );
        vm.expectRevert(bytes("band"));
        escrow.createSession(
            CalyxPrivateEscrow.SessionMode.Market, 120, 10, 100, commitment, LABEL_OPEN, ZERO32, expiry, ZERO32
        );
        vm.stopPrank();

        bytes32 strangerCommitment = _commitment(0, AMOUNT);
        vm.prank(stranger);
        vm.expectRevert(bytes("transferFrom failed"));
        escrow.createSession(
            CalyxPrivateEscrow.SessionMode.Invite,
            AMOUNT,
            0,
            0,
            strangerCommitment,
            LABEL_OPEN,
            keccak256("stranger"),
            expiry,
            ZERO32
        );
        assertEq(escrow.sessionCount(), 0);
        assertEq(pool.nextLeafIndex(), 0);
    }

    function test_CreateMarketSessionValidatesBand() public {
        uint256 sessionId = _createMarket(50, 10, 100);
        CalyxPrivateEscrow.Session memory session = escrow.getSession(sessionId);
        assertEq(uint256(session.mode), uint256(CalyxPrivateEscrow.SessionMode.Market));
        assertEq(session.budget, 50);
        assertEq(session.minBudget, 10);
        assertEq(session.maxBudget, 100);
        assertEq(session.inviteHash, ZERO32);
        assertEq(session.worker, address(0));
        assertEq(pool.nextLeafIndex(), 1);
    }

    function test_AcceptInviteRequiresSaltedWorkerAndOpenState() public {
        uint64 expiry = uint64(block.timestamp + 1 days);
        uint256 sessionId = _createInvite(AMOUNT, expiry);

        vm.prank(stranger);
        vm.expectRevert(bytes("not invitee"));
        escrow.acceptInvite(sessionId, SALT);

        vm.prank(worker);
        vm.expectRevert(bytes("not invitee"));
        escrow.acceptInvite(sessionId, keccak256("wrong-salt"));

        vm.prank(worker);
        vm.expectEmit(true, true, true, true, address(escrow));
        emit CalyxPrivateEscrow.SessionJoined(
            sessionId, CalyxPrivateEscrow.SessionMode.Invite, worker
        );
        escrow.acceptInvite(sessionId, SALT);

        CalyxPrivateEscrow.Session memory session = escrow.getSession(sessionId);
        assertEq(uint256(session.state), uint256(CalyxPrivateEscrow.SessionState.Active));
        assertEq(session.worker, worker);

        vm.prank(worker);
        vm.expectRevert(bytes("not open"));
        escrow.acceptInvite(sessionId, SALT);

        vm.prank(stranger);
        vm.expectRevert(bytes("not market"));
        escrow.claimSession(sessionId);

        uint256 secondId = _createInvite(AMOUNT, uint64(block.timestamp + 100));
        vm.warp(block.timestamp + 101);
        vm.prank(worker);
        vm.expectRevert(bytes("expired"));
        escrow.acceptInvite(secondId, SALT);
    }

    function test_ClaimMarketSessionRequiresOpenExpiredAndNonRequester() public {
        uint256 sessionId = _createMarket(50, 10, 100);

        vm.prank(requester);
        vm.expectRevert(bytes("requester"));
        escrow.claimSession(sessionId);

        vm.prank(stranger);
        vm.expectEmit(true, true, true, true, address(escrow));
        emit CalyxPrivateEscrow.SessionJoined(
            sessionId, CalyxPrivateEscrow.SessionMode.Market, stranger
        );
        escrow.claimSession(sessionId);

        CalyxPrivateEscrow.Session memory session = escrow.getSession(sessionId);
        assertEq(uint256(session.state), uint256(CalyxPrivateEscrow.SessionState.Active));
        assertEq(session.worker, stranger);

        vm.prank(worker);
        vm.expectRevert(bytes("not open"));
        escrow.claimSession(sessionId);

        vm.prank(worker);
        vm.expectRevert(bytes("not invite"));
        escrow.acceptInvite(sessionId, ZERO32);

        uint256 expiredId = _createMarket(50, 10, 100);
        vm.warp(block.timestamp + 2 days);
        vm.prank(worker);
        vm.expectRevert(bytes("expired"));
        escrow.claimSession(expiredId);
    }

    function test_SettlePublicPayoutPaysWorkerAndConsumesLockedDeposit() public {
        uint256 sessionId = _createInvite(AMOUNT, uint64(block.timestamp + 1 days));
        vm.prank(worker);
        escrow.acceptInvite(sessionId, SALT);

        bytes32 nullifier = keccak256("escrow-nullifier-1");
        bytes32[] memory inputs = _inputs(
            sessionId, 0, nullifier, ZERO32, ZERO32, AMOUNT, worker, 0, address(0)
        );
        ProofEnvelopeLib.ProofEnvelope memory env = _envelope(inputs, uint64(block.timestamp + 30 days));
        uint256 beforeBalance = token.balanceOf(worker);

        // Anyone holding the requester's settlement envelope can submit it,
        // but it can only pay the assigned worker.
        vm.prank(stranger);
        vm.expectEmit(true, true, true, true, address(escrow));
        emit CalyxPrivateEscrow.SessionSettled(
            sessionId, worker, nullifier, AMOUNT, 0, ZERO32, ZERO32
        );
        bytes32 spent = escrow.settleSession(sessionId, env);

        assertEq(spent, nullifier);
        assertEq(token.balanceOf(worker), beforeBalance + AMOUNT);
        assertEq(token.balanceOf(address(pool)), 0);
        assertTrue(pool.nullifierSpent(nullifier));
        assertTrue(escrow.nullifierRecorded(nullifier));
        (,,,, , , , , bool consumed) = pool.deposits(0);
        assertTrue(consumed);

        CalyxPrivateEscrow.Session memory session = escrow.getSession(sessionId);
        assertEq(uint256(session.state), uint256(CalyxPrivateEscrow.SessionState.Settled));
        assertEq(session.settledNullifier, nullifier);
        assertEq(session.paidAmount, AMOUNT);
        assertEq(session.feeAmount, 0);
        assertEq(session.settledAt, uint64(block.timestamp));

        vm.prank(stranger);
        vm.expectRevert(bytes("not active"));
        escrow.settleSession(sessionId, env);
    }

    function test_SettleSupportsRelayerFeeAndPrivateInPoolOutput() public {
        uint256 sessionId = _createInvite(AMOUNT, uint64(block.timestamp + 1 days));
        vm.prank(worker);
        escrow.acceptInvite(sessionId, SALT);

        uint256 payout = AMOUNT - 1_000_000;
        uint256 fee = 1_000_000;
        bytes32 nullifier = keccak256("escrow-nullifier-fee");
        bytes32[] memory inputs = _inputs(
            sessionId, 0, nullifier, ZERO32, ZERO32, payout, worker, fee, relayer
        );
        ProofEnvelopeLib.ProofEnvelope memory env = _envelope(inputs, uint64(block.timestamp + 30 days));
        uint256 workerBefore = token.balanceOf(worker);
        uint256 relayerBefore = token.balanceOf(relayer);

        vm.prank(worker);
        escrow.settleSession(sessionId, env);
        assertEq(token.balanceOf(worker), workerBefore + payout);
        assertEq(token.balanceOf(relayer), relayerBefore + fee);
        assertEq(token.balanceOf(address(pool)), 0);

        uint256 secondId = _createInvite(AMOUNT, uint64(block.timestamp + 1 days));
        vm.prank(worker);
        escrow.acceptInvite(secondId, SALT);
        bytes32 workerOutput = keccak256("worker-private-output");
        bytes32 secondNullifier = keccak256("escrow-nullifier-inpool");
        bytes32[] memory privateInputs = _inputs(
            secondId, 1, secondNullifier, workerOutput, ZERO32, 0, address(0), 0, address(0)
        );
        ProofEnvelopeLib.ProofEnvelope memory privateEnv =
            _envelope(privateInputs, uint64(block.timestamp + 30 days));
        uint256 poolBefore = token.balanceOf(address(pool));

        vm.prank(stranger);
        vm.expectEmit(true, true, true, true, address(escrow));
        emit CalyxPrivateEscrow.SessionSettled(
            secondId, worker, secondNullifier, 0, 0, workerOutput, ZERO32
        );
        escrow.settleSession(secondId, privateEnv);

        assertEq(token.balanceOf(address(pool)), poolBefore);
        assertEq(pool.leaves(2), workerOutput);
        assertTrue(pool.nullifierSpent(secondNullifier));
        assertEq(uint256(escrow.getSession(secondId).state), uint256(CalyxPrivateEscrow.SessionState.Settled));
    }

    function test_SettleRejectsWrongBindingsAmountsAndMalformedEnvelopes() public {
        uint256 sessionId = _createInvite(AMOUNT, uint64(block.timestamp + 1 days));
        uint64 envelopeExpiry = uint64(block.timestamp + 30 days);

        // Still Open: settlement must not consume before a worker joins.
        bytes32[] memory openInputs = _inputs(
            sessionId, 0, keccak256("open"), ZERO32, ZERO32, AMOUNT, worker, 0, address(0)
        );
        ProofEnvelopeLib.ProofEnvelope memory openEnv = _envelope(openInputs, envelopeExpiry);
        vm.expectRevert(bytes("not active"));
        escrow.settleSession(sessionId, openEnv);

        vm.prank(worker);
        escrow.acceptInvite(sessionId, SALT);

        // Purpose is checked before calling the pool.
        bytes32[] memory purposeInputs = _inputs(
            sessionId, 0, keccak256("purpose"), ZERO32, ZERO32, AMOUNT, worker, 0, address(0)
        );
        ProofEnvelopeLib.ProofEnvelope memory purposeEnv =
            _envelopeWithPurpose(purposeInputs, envelopeExpiry, "escrow:other");
        vm.expectRevert(bytes("purpose"));
        escrow.settleSession(sessionId, purposeEnv);

        bytes32[] memory wrongLength = new bytes32[](11);
        ProofEnvelopeLib.ProofEnvelope memory wrongLengthEnv =
            _envelopeWithPurpose(wrongLength, envelopeExpiry, "escrow:settle");
        vm.expectRevert(bytes("inputs"));
        escrow.settleSession(sessionId, wrongLengthEnv);

        bytes32[] memory inputs = _inputs(
            sessionId, 0, keccak256("wrong-lock"), ZERO32, ZERO32, AMOUNT, worker, 0, address(0)
        );
        inputs[9] = bytes32(uint256(uint160(address(0x1234))));
        ProofEnvelopeLib.ProofEnvelope memory env = _envelope(inputs, envelopeExpiry);
        vm.expectRevert(bytes("lock"));
        escrow.settleSession(sessionId, env);

        uint256 wrongId = _createInvite(AMOUNT, uint64(block.timestamp + 1 days));
        inputs = _inputs(sessionId, 0, keccak256("wrong-id"), ZERO32, ZERO32, AMOUNT, worker, 0, address(0));
        inputs[10] = escrow.sessionLockId(wrongId);
        env = _envelope(inputs, envelopeExpiry);
        vm.expectRevert(bytes("lock id"));
        escrow.settleSession(sessionId, env);

        inputs = _inputs(sessionId, 1, keccak256("wrong-leaf"), ZERO32, ZERO32, AMOUNT, worker, 0, address(0));
        env = _envelope(inputs, envelopeExpiry);
        vm.expectRevert(bytes("leaf index"));
        escrow.settleSession(sessionId, env);

        inputs = _inputs(
            sessionId, 0, keccak256("wrong-recipient"), ZERO32, ZERO32, AMOUNT, stranger, 0, address(0)
        );
        env = _envelope(inputs, envelopeExpiry);
        vm.expectRevert(bytes("recipient"));
        escrow.settleSession(sessionId, env);

        inputs = _inputs(
            sessionId, 0, keccak256("over-budget"), ZERO32, ZERO32, AMOUNT + 1, worker, 0, address(0)
        );
        env = _envelope(inputs, envelopeExpiry);
        vm.expectRevert(bytes("amount"));
        escrow.settleSession(sessionId, env);

        inputs = _inputs(
            sessionId, 0, keccak256("partial-no-output"), ZERO32, ZERO32, AMOUNT - 1, worker, 0, address(0)
        );
        env = _envelope(inputs, envelopeExpiry);
        vm.expectRevert(bytes("not full settlement"));
        escrow.settleSession(sessionId, env);

        inputs = _inputs(
            sessionId, 0, keccak256("fee-no-withdraw"), ZERO32, keccak256("out"), 0, address(0), 1, relayer
        );
        env = _envelope(inputs, envelopeExpiry);
        vm.expectRevert(bytes("fee"));
        escrow.settleSession(sessionId, env);

        inputs = _inputs(
            sessionId, 0, keccak256("no-output"), ZERO32, ZERO32, 0, address(0), 0, address(0)
        );
        env = _envelope(inputs, envelopeExpiry);
        vm.expectRevert(bytes("no output"));
        escrow.settleSession(sessionId, env);

        inputs = _inputs(
            sessionId, 0, keccak256("private-recipient"), ZERO32, keccak256("out"), 0, worker, 0, address(0)
        );
        env = _envelope(inputs, envelopeExpiry);
        vm.expectRevert(bytes("recipient"));
        escrow.settleSession(sessionId, env);

        // A failed verifier check reverts the whole settlement.
        inputs = _inputs(
            sessionId, 0, keccak256("bad-proof"), ZERO32, ZERO32, AMOUNT, worker, 0, address(0)
        );
        env = _envelope(inputs, envelopeExpiry);
        verifier.setShouldVerify(false);
        vm.expectRevert(bytes("invalid proof"));
        escrow.settleSession(sessionId, env);
        verifier.setShouldVerify(true);

        CalyxPrivateEscrow.Session memory session = escrow.getSession(sessionId);
        assertEq(uint256(session.state), uint256(CalyxPrivateEscrow.SessionState.Active));
        assertEq(session.settledNullifier, ZERO32);
        assertEq(token.balanceOf(address(pool)), AMOUNT * 2);
    }

    function test_SettleRejectsExpiredSession() public {
        uint64 sessionExpiry = uint64(block.timestamp + 100);
        uint256 sessionId = _createInvite(AMOUNT, sessionExpiry);
        vm.prank(worker);
        escrow.acceptInvite(sessionId, SALT);

        vm.warp(sessionExpiry + 1);
        bytes32[] memory inputs = _inputs(
            sessionId, 0, keccak256("expired"), ZERO32, ZERO32, AMOUNT, worker, 0, address(0)
        );
        ProofEnvelopeLib.ProofEnvelope memory env = _envelope(inputs, uint64(block.timestamp + 30 days));
        vm.expectRevert(bytes("expired"));
        escrow.settleSession(sessionId, env);
    }

    function test_CancelOpenSessionOnlyRequesterAfterPoolDelay() public {
        uint256 sessionId = _createInvite(AMOUNT, uint64(block.timestamp + 1 days));
        uint256 beforeBalance = token.balanceOf(requester);

        vm.prank(requester);
        vm.expectRevert(bytes("delay"));
        escrow.cancelOpenSession(sessionId);

        vm.warp(block.timestamp + RAGEQUIT_DELAY + 1);
        vm.prank(stranger);
        vm.expectRevert(bytes("not requester"));
        escrow.cancelOpenSession(sessionId);

        vm.prank(requester);
        vm.expectEmit(true, true, true, true, address(escrow));
        emit CalyxPrivateEscrow.SessionRefunded(sessionId, requester, requester, AMOUNT);
        escrow.cancelOpenSession(sessionId);

        assertEq(token.balanceOf(requester), beforeBalance + AMOUNT);
        assertEq(token.balanceOf(address(pool)), 0);
        assertEq(uint256(escrow.getSession(sessionId).state), uint256(CalyxPrivateEscrow.SessionState.Refunded));
        (,,,, , , , , bool consumed) = pool.deposits(0);
        assertTrue(consumed);

        vm.prank(requester);
        vm.expectRevert(bytes("not open"));
        escrow.cancelOpenSession(sessionId);

        uint256 activeId = _createInvite(AMOUNT, uint64(block.timestamp + 1 days));
        vm.prank(worker);
        escrow.acceptInvite(activeId, SALT);
        vm.warp(block.timestamp + RAGEQUIT_DELAY + 1);
        vm.prank(requester);
        vm.expectRevert(bytes("not open"));
        escrow.cancelOpenSession(activeId);
    }

    function test_ReclaimExpiredSessionRefundsRequesterAndBlocksLateSettlement() public {
        uint64 expiry = uint64(block.timestamp + 100);
        uint256 sessionId = _createInvite(AMOUNT, expiry);
        vm.prank(worker);
        escrow.acceptInvite(sessionId, SALT);
        uint256 beforeBalance = token.balanceOf(requester);

        vm.expectRevert(bytes("not expired"));
        escrow.reclaimExpiredSession(sessionId);

        vm.warp(expiry + 1);
        // Expiry alone is not enough: the pool's delayed lock refund applies.
        vm.expectRevert(bytes("delay"));
        escrow.reclaimExpiredSession(sessionId);

        vm.warp(block.timestamp + RAGEQUIT_DELAY);
        // A late settlement envelope is rejected because the session expired.
        bytes32[] memory inputs = _inputs(
            sessionId, 0, keccak256("late"), ZERO32, ZERO32, AMOUNT, worker, 0, address(0)
        );
        ProofEnvelopeLib.ProofEnvelope memory env = _envelope(inputs, uint64(block.timestamp + 30 days));
        vm.expectRevert(bytes("expired"));
        escrow.settleSession(sessionId, env);

        vm.prank(stranger);
        vm.expectEmit(true, true, true, true, address(escrow));
        emit CalyxPrivateEscrow.SessionRefunded(sessionId, requester, stranger, AMOUNT);
        escrow.reclaimExpiredSession(sessionId);

        assertEq(token.balanceOf(requester), beforeBalance + AMOUNT);
        assertEq(uint256(escrow.getSession(sessionId).state), uint256(CalyxPrivateEscrow.SessionState.Refunded));
        (,,,, , , , , bool consumed) = pool.deposits(0);
        assertTrue(consumed);

        vm.expectRevert(bytes("not reclaimable"));
        escrow.reclaimExpiredSession(sessionId);
    }

    function test_SettledSessionCannotBeReclaimedAfterExpiry() public {
        uint64 expiry = uint64(block.timestamp + 100);
        uint256 sessionId = _createInvite(AMOUNT, expiry);
        vm.prank(worker);
        escrow.acceptInvite(sessionId, SALT);
        bytes32[] memory inputs = _inputs(
            sessionId, 0, keccak256("settled"), ZERO32, ZERO32, AMOUNT, worker, 0, address(0)
        );
        ProofEnvelopeLib.ProofEnvelope memory env = _envelope(inputs, uint64(block.timestamp + 30 days));
        escrow.settleSession(sessionId, env);

        vm.warp(expiry + RAGEQUIT_DELAY + 1);
        vm.expectRevert(bytes("not reclaimable"));
        escrow.reclaimExpiredSession(sessionId);
    }
}
