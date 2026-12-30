// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/privacy/CalyxPassesV3.sol";
import "../src/privacy/CalyxShieldedPoolV3.sol";
import "../src/privacy/ProofEnvelopeLib.sol";
import "./mocks/MockTIP20.sol";
import "./mocks/MockContextVerifier.sol";

/// @notice CalyxPassesV3 tests over CalyxShieldedPoolV3 locked deposits:
/// create/accept/redemption with lock-record binding, expiry reclaim, creator
/// ragequit and malformed envelope rejection. Proofs use MockContextVerifier;
/// no real Spend relation exists yet.
contract CalyxPassesV3Test is Test {
    MockTIP20 token;
    CalyxShieldedPoolV3 pool;
    CalyxPassesV3 passes;
    MockContextVerifier verifier;

    address aspManager = address(0xA55);
    address creator = address(0xC0FFEE);
    address recipient = address(0xBEEF);
    address stranger = address(0xBAD);
    address reader = address(0x2222222222222222222222222222222222222222);

    bytes32 constant CIRCUIT_ID = keccak256("spend");
    bytes32 constant CIRCUIT_VERSION = keccak256("3");
    bytes32 constant ASP_ROOT = keccak256("asp-root-1");
    bytes32 constant LABEL_OPEN = keccak256("pass-label-open");
    uint64 constant RAGEQUIT_DELAY = 1 hours;
    uint64 constant CONFIG_DELAY = 1 days;
    uint64 constant ASP_ROOT_TTL = 7 days;
    bytes32 constant SALT = keccak256("pass-salt");
    uint256 constant AMOUNT = 25_000_000;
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
        passes = new CalyxPassesV3(address(pool));
        token.transfer(creator, 1_000_000_000);
        vm.prank(creator);
        token.approve(address(passes), type(uint256).max);
    }

    function _commitment(uint256 passId, uint256 amount) internal view returns (bytes32) {
        return pool.computeCommitment(
            amount,
            bytes32(uint256(0x1234)),
            bytes32(uint256(0x5678)),
            bytes32(uint256(0)),
            address(passes),
            passes.passLockId(passId)
        );
    }

    function _create(
        CalyxPassesV3.PassKind kind,
        uint256 amount,
        bytes32 recipientHash,
        uint64 expiry
    ) internal returns (uint256 passId, bytes32 commitment) {
        passId = passes.passCount();
        commitment = _commitment(passId, amount);
        vm.prank(creator);
        passes.createPass(kind, amount, commitment, LABEL_OPEN, recipientHash, expiry, keccak256("meta"));
    }

    function _inputs(
        uint256 passId,
        uint256 leafIndex,
        bytes32 nullifier,
        bytes32 out0,
        uint256 withdrawAmount,
        address withdrawRecipient
    ) internal view returns (bytes32[] memory inputs) {
        inputs = new bytes32[](12);
        inputs[0] = pool.currentRoot();
        inputs[1] = nullifier;
        inputs[2] = ASP_ROOT;
        inputs[3] = out0;
        inputs[4] = ZERO32;
        inputs[5] = bytes32(withdrawAmount);
        inputs[6] = bytes32(uint256(uint160(withdrawRecipient)));
        inputs[7] = 0;
        inputs[8] = 0;
        inputs[9] = bytes32(uint256(uint160(address(passes))));
        inputs[10] = passes.passLockId(passId);
        inputs[11] = bytes32(leafIndex);
    }

    function _contextHash(bytes32[] memory inputs, uint64 expiry) internal view returns (bytes32) {
        return ProofEnvelopeLib.contextHash(
            reader,
            expiry,
            block.chainid,
            address(pool),
            ProofEnvelopeLib.hashLabel("pass:redeem"),
            CIRCUIT_ID,
            CIRCUIT_VERSION,
            keccak256(abi.encode(inputs))
        );
    }

    function _envelope(bytes32[] memory inputs, uint64 expiry)
        internal
        returns (ProofEnvelopeLib.ProofEnvelope memory env)
    {
        bytes32 context = _contextHash(inputs, expiry);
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
            purpose: "pass:redeem",
            contextHash: context,
            noteVersion: 3,
            publicInputs: inputs,
            proof: hex"1234"
        });
    }

    function test_CreatePassUsesLockedDepositAndRecordsPass() public {
        uint256 beforeBalance = token.balanceOf(creator);
        uint64 expiry = uint64(block.timestamp + 1 days);
        bytes32 recipientHash = passes.recipientHashOf(recipient, SALT);
        bytes32 commitment = _commitment(0, AMOUNT);

        vm.prank(creator);
        vm.expectEmit(true, true, true, true, address(passes));
        emit CalyxPassesV3.PassCreated(
            0,
            CalyxPassesV3.PassKind.Gift,
            creator,
            recipientHash,
            address(token),
            commitment,
            0,
            AMOUNT,
            expiry,
            keccak256("meta")
        );
        uint256 passId = passes.createPass(
            CalyxPassesV3.PassKind.Gift,
            AMOUNT,
            commitment,
            LABEL_OPEN,
            recipientHash,
            expiry,
            keccak256("meta")
        );

        assertEq(passId, 0);
        assertEq(passes.passCount(), 1);
        assertEq(passes.passLockId(0), bytes32(uint256(1)));
        assertEq(token.balanceOf(creator), beforeBalance - AMOUNT);
        assertEq(token.balanceOf(address(pool)), AMOUNT);
        assertEq(token.balanceOf(address(passes)), 0);
        assertEq(pool.leaves(0), pool.computeLeaf(AMOUNT, _commitment(0, AMOUNT)));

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
        assertEq(recordCommitment, _commitment(0, AMOUNT));
        assertEq(recordLeaf, pool.computeLeaf(AMOUNT, _commitment(0, AMOUNT)));
        assertEq(depositor, address(passes));
        assertEq(label, LABEL_OPEN);
        assertGt(at, 0);
        assertEq(lock, address(passes));
        assertEq(lockId, passes.passLockId(0));
        assertFalse(consumed);

        CalyxPassesV3.Pass memory p = passes.getPass(passId);
        assertEq(uint256(p.kind), uint256(CalyxPassesV3.PassKind.Gift));
        assertEq(uint256(p.state), uint256(CalyxPassesV3.PassState.Open));
        assertEq(p.creator, creator);
        assertEq(p.recipientHash, recipientHash);
        assertEq(p.token, address(token));
        assertEq(p.commitment, _commitment(0, AMOUNT));
        assertEq(p.leafIndex, 0);
        assertEq(p.amount, AMOUNT);
        assertEq(p.expiry, expiry);
        assertEq(p.metadataHash, keccak256("meta"));
        assertEq(p.acceptedBy, address(0));
        assertEq(p.redeemedBy, address(0));
        assertEq(p.spentNullifier, ZERO32);
    }

    function test_RecipientBoundPassRequiresMatchingSaltAndOpenPassAllowsAnyone() public {
        bytes32 recipientHash = passes.recipientHashOf(recipient, SALT);
        (uint256 boundPass,) = _create(CalyxPassesV3.PassKind.WorkPayment, AMOUNT, recipientHash, 0);

        vm.prank(stranger);
        vm.expectRevert(bytes("not recipient"));
        passes.acceptPass(boundPass, SALT);

        vm.prank(recipient);
        vm.expectRevert(bytes("not recipient"));
        passes.acceptPass(boundPass, keccak256("wrong-salt"));

        vm.prank(recipient);
        vm.expectEmit(true, true, true, true, address(passes));
        emit CalyxPassesV3.PassAccepted(boundPass, recipient);
        passes.acceptPass(boundPass, SALT);
        assertEq(passes.getPass(boundPass).acceptedBy, recipient);

        vm.prank(recipient);
        vm.expectRevert(bytes("not open"));
        passes.acceptPass(boundPass, SALT);

        (uint256 openPass,) = _create(CalyxPassesV3.PassKind.Gift, AMOUNT, ZERO32, 0);
        vm.prank(stranger);
        passes.acceptPass(openPass, ZERO32);
        assertEq(passes.getPass(openPass).acceptedBy, stranger);
    }

    function test_RedeemPassSpendsLockedNoteOnceAndPaysRecipient() public {
        (uint256 passId,) = _create(CalyxPassesV3.PassKind.Gift, AMOUNT, ZERO32, 0);
        vm.prank(recipient);
        passes.acceptPass(passId, ZERO32);

        uint64 expiry = uint64(block.timestamp + 1 days);
        bytes32 nullifier = keccak256("pass-nullifier-1");
        bytes32[] memory inputs = _inputs(passId, 0, nullifier, ZERO32, AMOUNT, recipient);
        ProofEnvelopeLib.ProofEnvelope memory env = _envelope(inputs, expiry);
        uint256 beforeBalance = token.balanceOf(recipient);

        vm.prank(recipient);
        vm.expectEmit(true, true, true, true, address(passes));
        emit CalyxPassesV3.PassRedeemed(passId, recipient, nullifier);
        bytes32 spent = passes.redeemPass(passId, env);

        assertEq(spent, nullifier);
        assertEq(token.balanceOf(recipient), beforeBalance + AMOUNT);
        assertEq(token.balanceOf(address(pool)), 0);
        assertTrue(pool.nullifierSpent(nullifier));
        assertTrue(passes.nullifierRecorded(nullifier));
        (,,,, , , , , bool consumed) = pool.deposits(0);
        assertTrue(consumed);

        CalyxPassesV3.Pass memory p = passes.getPass(passId);
        assertEq(uint256(p.state), uint256(CalyxPassesV3.PassState.Redeemed));
        assertEq(p.redeemedBy, recipient);
        assertGt(p.redeemedAt, 0);
        assertEq(p.spentNullifier, nullifier);

        vm.prank(recipient);
        vm.expectRevert(bytes("not accepted"));
        passes.redeemPass(passId, env);
    }

    function test_RedeemCanCreateInPoolOutputAndRejectsPassStateAndWrongLock() public {
        (uint256 passId,) = _create(CalyxPassesV3.PassKind.Gift, AMOUNT, ZERO32, 0);
        vm.prank(recipient);
        passes.acceptPass(passId, ZERO32);
        uint64 expiry = uint64(block.timestamp + 1 days);

        // Not-yet-accepted state rejects first on a second Pass.
        (uint256 openPass,) = _create(CalyxPassesV3.PassKind.Gift, AMOUNT, ZERO32, 0);
        bytes32[] memory openInputs = _inputs(openPass, 1, keccak256("n-open"), keccak256("out-open"), 0, address(0));
        ProofEnvelopeLib.ProofEnvelope memory openEnv = _envelope(openInputs, expiry);
        vm.expectRevert(bytes("not accepted"));
        passes.redeemPass(openPass, openEnv);

        // Wrong lock, lock id and leaf index are checked before calling the pool.
        bytes32[] memory inputs = _inputs(passId, 0, keccak256("n-inpool"), keccak256("out-inpool"), 0, address(0));
        bytes32[] memory wrongLockInputs = _inputs(passId, 0, keccak256("n-wrong-lock"), ZERO32, 0, address(0));
        wrongLockInputs[9] = bytes32(uint256(uint160(address(0x1234))));
        ProofEnvelopeLib.ProofEnvelope memory wrongLockEnv = _envelope(wrongLockInputs, expiry);
        vm.expectRevert(bytes("lock"));
        passes.redeemPass(passId, wrongLockEnv);

        bytes32[] memory wrongIdInputs = _inputs(passId, 0, keccak256("n-wrong-id"), ZERO32, 0, address(0));
        wrongIdInputs[10] = passes.passLockId(openPass);
        ProofEnvelopeLib.ProofEnvelope memory wrongIdEnv = _envelope(wrongIdInputs, expiry);
        vm.expectRevert(bytes("lock id"));
        passes.redeemPass(passId, wrongIdEnv);

        // A valid Pass id + lock id but another Pass's leaf cannot cross-redeem.
        bytes32[] memory wrongLeafInputs = _inputs(passId, 1, keccak256("n-wrong-leaf"), ZERO32, 0, address(0));
        ProofEnvelopeLib.ProofEnvelope memory wrongLeafEnv = _envelope(wrongLeafInputs, expiry);
        vm.expectRevert(bytes("leaf index"));
        passes.redeemPass(passId, wrongLeafEnv);

        // Correct locked in-pool spend inserts an output and does not transfer
        // any public token amount.
        uint256 poolBefore = token.balanceOf(address(pool));
        ProofEnvelopeLib.ProofEnvelope memory env = _envelope(inputs, expiry);
        bytes32 spent = passes.redeemPass(passId, env);
        assertEq(spent, keccak256("n-inpool"));
        assertEq(token.balanceOf(address(pool)), poolBefore);
        assertEq(pool.leaves(2), keccak256("out-inpool"));
        assertTrue(pool.nullifierSpent(keccak256("n-inpool")));
        assertEq(uint256(passes.getPass(passId).state), uint256(CalyxPassesV3.PassState.Redeemed));
    }

    function test_ExpiredAcceptedPassBecomesUnredeemableAndCanBeReclaimedToCreator() public {
        uint64 expiry = uint64(block.timestamp + 100);
        (uint256 passId,) = _create(CalyxPassesV3.PassKind.MilestonePayout, AMOUNT, ZERO32, expiry);
        vm.prank(recipient);
        passes.acceptPass(passId, ZERO32);

        // A second accepted Pass will be left unredeemed past expiry.
        (uint256 secondId,) = _create(CalyxPassesV3.PassKind.Gift, AMOUNT, ZERO32, expiry);
        vm.prank(recipient);
        passes.acceptPass(secondId, ZERO32);

        uint64 envelopeExpiry = uint64(block.timestamp + 30 days);
        bytes32[] memory inputs = _inputs(passId, 0, keccak256("n-expired"), ZERO32, AMOUNT, recipient);
        ProofEnvelopeLib.ProofEnvelope memory env = _envelope(inputs, envelopeExpiry);

        vm.expectRevert(bytes("not expired"));
        passes.reclaimExpiredPass(secondId);

        vm.warp(expiry);
        bytes32 spent = passes.redeemPass(passId, env);
        assertEq(spent, keccak256("n-expired"));
        vm.warp(expiry + 1);
        // A redeemed Pass is not reclaimable even after expiry.
        vm.expectRevert(bytes("not reclaimable"));
        passes.reclaimExpiredPass(passId);

        // The unredeemed Pass is expired but the pool's own refund delay still
        // applies; once both time conditions hold a third party can trigger a
        // refund that always goes to the creator.
        vm.expectRevert(bytes("delay"));
        passes.reclaimExpiredPass(secondId);

        vm.warp(expiry + RAGEQUIT_DELAY + 1);
        uint256 beforeBalance = token.balanceOf(creator);
        vm.prank(stranger);
        vm.expectEmit(true, true, true, true, address(passes));
        emit CalyxPassesV3.PassExpiredReclaimed(secondId, creator, stranger, AMOUNT);
        passes.reclaimExpiredPass(secondId);
        assertEq(token.balanceOf(creator), beforeBalance + AMOUNT);
        assertEq(uint256(passes.getPass(secondId).state), uint256(CalyxPassesV3.PassState.Cancelled));
        (,,,, , , , , bool consumed) = pool.deposits(1);
        assertTrue(consumed);

        vm.expectRevert(bytes("not reclaimable"));
        passes.reclaimExpiredPass(secondId);
    }

    function test_ExpiryBlocksAcceptanceAndRedemption() public {
        uint64 expiry = uint64(block.timestamp + 10);
        (uint256 passId,) = _create(CalyxPassesV3.PassKind.Gift, AMOUNT, ZERO32, expiry);
        vm.warp(expiry + 1);

        vm.prank(recipient);
        vm.expectRevert(bytes("expired"));
        passes.acceptPass(passId, ZERO32);

        bytes32[] memory inputs = _inputs(passId, 0, keccak256("n-late"), ZERO32, AMOUNT, recipient);
        ProofEnvelopeLib.ProofEnvelope memory env = _envelope(inputs, uint64(block.timestamp + 1 days));
        vm.expectRevert(bytes("not accepted"));
        passes.redeemPass(passId, env);
    }

    function test_OpenPassRagequitReturnsCreatorAndAcceptedPassCannotRagequit() public {
        (uint256 passId,) = _create(CalyxPassesV3.PassKind.EscrowBudget, AMOUNT, ZERO32, 0);
        uint256 beforeBalance = token.balanceOf(creator);

        vm.prank(creator);
        vm.expectRevert(bytes("delay"));
        passes.ragequitPass(passId);

        vm.warp(block.timestamp + RAGEQUIT_DELAY + 1);
        vm.prank(stranger);
        vm.expectRevert(bytes("not creator"));
        passes.ragequitPass(passId);

        vm.prank(creator);
        vm.expectEmit(true, true, true, true, address(passes));
        emit CalyxPassesV3.PassCancelled(passId, creator, AMOUNT);
        passes.ragequitPass(passId);

        assertEq(token.balanceOf(creator), beforeBalance + AMOUNT);
        assertEq(token.balanceOf(address(pool)), 0);
        assertEq(uint256(passes.getPass(passId).state), uint256(CalyxPassesV3.PassState.Cancelled));
        (,,,, , , , , bool consumed) = pool.deposits(0);
        assertTrue(consumed);

        vm.prank(creator);
        vm.expectRevert(bytes("not open"));
        passes.ragequitPass(passId);

        (uint256 acceptedPass,) = _create(CalyxPassesV3.PassKind.WorkPayment, AMOUNT, ZERO32, 0);
        vm.prank(recipient);
        passes.acceptPass(acceptedPass, ZERO32);
        vm.warp(block.timestamp + RAGEQUIT_DELAY + 1);
        vm.prank(creator);
        vm.expectRevert(bytes("not open"));
        passes.ragequitPass(acceptedPass);
    }

    function test_CreateRejectsInvalidInputsAndShortAllowance() public {
        bytes32 commitment = _commitment(0, 1);
        vm.startPrank(creator);
        vm.expectRevert(bytes("amount"));
        passes.createPass(CalyxPassesV3.PassKind.Gift, 0, commitment, LABEL_OPEN, ZERO32, 0, ZERO32);
        vm.expectRevert(bytes("commitment"));
        passes.createPass(CalyxPassesV3.PassKind.Gift, 1, ZERO32, LABEL_OPEN, ZERO32, 0, ZERO32);
        vm.expectRevert(bytes("expiry"));
        passes.createPass(
            CalyxPassesV3.PassKind.Gift,
            1,
            commitment,
            LABEL_OPEN,
            ZERO32,
            uint64(block.timestamp),
            ZERO32
        );
        vm.stopPrank();

        bytes32 strangerCommitment = _commitment(0, AMOUNT);
        vm.prank(stranger);
        vm.expectRevert();
        passes.createPass(CalyxPassesV3.PassKind.Gift, AMOUNT, strangerCommitment, LABEL_OPEN, ZERO32, 0, ZERO32);
        assertEq(pool.nextLeafIndex(), 0);
        assertEq(passes.passCount(), 0);
    }
}
