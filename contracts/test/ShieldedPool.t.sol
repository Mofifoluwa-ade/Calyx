// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/privacy/CalyxShieldedPool.sol";
import "../src/privacy/ProofEnvelopeLib.sol";
import "./mocks/MockTIP20.sol";
import "./mocks/MockShieldVerifier.sol";

/// @notice Phase 2 pool-core tests: commitments, root window, ASP events,
/// ragequit, versioned proof envelopes and double-spend rejection.
contract ShieldedPoolTest is Test {
    CalyxShieldedPool pool;
    MockTIP20 token;
    MockShieldVerifier verifier;

    address aspManager = address(0xA55);
    address depositor = address(0xD00);
    address reader = address(0x2222222222222222222222222222222222222222);

    bytes32 constant CIRCUIT_ID = keccak256("spend");
    bytes32 constant CIRCUIT_VERSION = keccak256("1");
    bytes32 constant ASP_ROOT = keccak256("asp-root-1");
    bytes32 constant LABEL_OK = keccak256("label-ok");
    bytes32 constant LABEL_BLOCKED = keccak256("label-blocked");
    uint64 constant RAGEQUIT_DELAY = 1 hours;

    function setUp() public {
        token = new MockTIP20();
        token.transfer(depositor, 1_000_000);
        verifier = new MockShieldVerifier();
        pool = new CalyxShieldedPool(address(token), aspManager, RAGEQUIT_DELAY);
        pool.setVerifier(CIRCUIT_ID, CIRCUIT_VERSION, address(verifier), true);
        vm.prank(aspManager);
        pool.setAspRoot(ASP_ROOT);
        vm.prank(depositor);
        token.approve(address(pool), type(uint256).max);
    }

    function _deposit(uint256 amount, bytes32 label) internal returns (uint256 leafIndex, bytes32 commitment) {
        commitment = pool.computeCommitment(amount, bytes32(uint256(7)), bytes32(uint256(11)), bytes32(uint256(0)));
        vm.prank(depositor);
        leafIndex = pool.deposit(amount, commitment, label);
    }

    function _envelope(
        bytes32[] memory inputs,
        address poolAddress,
        address contextPool,
        uint64 expiry,
        bytes32 nullifierOverride,
        bool tamperContext
    ) internal view returns (ProofEnvelopeLib.ProofEnvelope memory env) {
        bytes32 context = ProofEnvelopeLib.contextHash(
            reader,
            expiry,
            block.chainid,
            contextPool,
            ProofEnvelopeLib.hashLabel("test:purpose"),
            CIRCUIT_ID,
            CIRCUIT_VERSION,
            keccak256(abi.encode(inputs))
        );
        env = ProofEnvelopeLib.ProofEnvelope({
            envelopeVersion: 1,
            proofSystemId: keccak256("mock"),
            proofSystemVersion: keccak256("1"),
            circuitId: CIRCUIT_ID,
            circuitVersion: CIRCUIT_VERSION,
            chainId: block.chainid,
            pool: poolAddress,
            reader: reader,
            expiry: expiry,
            purpose: "test:purpose",
            contextHash: tamperContext ? bytes32(uint256(1)) : context,
            noteVersion: 2,
            publicInputs: inputs,
            proof: hex"1234"
        });
        if (nullifierOverride != bytes32(0)) {
            env.publicInputs[1] = nullifierOverride;
        }
    }

    function test_CommitmentAndInitialRootMatchSdkVectors() public {
        CalyxShieldedPool vectorPool =
            new CalyxShieldedPool(address(0x1111111111111111111111111111111111111111), aspManager, RAGEQUIT_DELAY);
        assertEq(vectorPool.currentRoot(), 0xcdc72595f74c7b1043d0e1ffbab734648c838dfb0527d971b602bc216c9619ef);
        assertEq(
            vectorPool.computeCommitment(100, bytes32(uint256(7)), bytes32(uint256(11)), bytes32(uint256(0))),
            0x7d477676e8fc35b1efe6d344c6988e40bcb41db1ec58bd80ca2c9070f97ecfb8
        );
    }

    function test_DepositInsertsCommitmentAndRoot() public {
        uint256 beforeBalance = token.balanceOf(address(pool));
        (uint256 leafIndex, bytes32 commitment) = _deposit(100, LABEL_OK);
        assertEq(leafIndex, 0);
        assertEq(token.balanceOf(address(pool)), beforeBalance + 100);
        assertEq(pool.leaves(0), commitment);
        assertEq(pool.computeCommitment(100, bytes32(uint256(7)), bytes32(uint256(11)), bytes32(uint256(0))), commitment);
        assertTrue(pool.isKnownRoot(pool.currentRoot()));
        assertTrue(pool.isKnownRootInWindow(pool.currentRoot()));
    }

    function test_DepositRejectsZeroAndShortTransfer() public {
        bytes32 commitment = pool.computeCommitment(100, bytes32(uint256(7)), bytes32(uint256(11)), bytes32(uint256(0)));
        vm.prank(depositor);
        vm.expectRevert(bytes("amount"));
        pool.deposit(0, commitment, LABEL_OK);

        vm.prank(depositor);
        vm.expectRevert(bytes("commitment"));
        pool.deposit(100, bytes32(0), LABEL_OK);

        vm.prank(address(0xBAD));
        vm.expectRevert();
        pool.deposit(100, commitment, LABEL_OK); // no allowance/balance
    }

    function test_SpendRejectsTamperedContextAndExpiredProof() public {
        _deposit(100, LABEL_OK);
        bytes32[] memory inputs = new bytes32[](3);
        inputs[0] = pool.currentRoot();
        inputs[1] = keccak256("nullifier-1");
        inputs[2] = ASP_ROOT;

        ProofEnvelopeLib.ProofEnvelope memory tampered =
            _envelope(inputs, address(pool), address(pool), uint64(block.timestamp + 1 days), bytes32(0), true);
        vm.expectRevert();
        pool.spend(tampered);

        ProofEnvelopeLib.ProofEnvelope memory expired =
            _envelope(inputs, address(pool), address(pool), uint64(block.timestamp - 1), bytes32(0), false);
        vm.expectRevert();
        pool.spend(expired);

        ProofEnvelopeLib.ProofEnvelope memory wrongPool =
            _envelope(inputs, address(pool), address(0x9999999999999999999999999999999999999999), uint64(block.timestamp + 1 days), bytes32(0), false);
        vm.expectRevert();
        pool.spend(wrongPool);

        ProofEnvelopeLib.ProofEnvelope memory wrongChain =
            _envelope(inputs, address(pool), address(pool), uint64(block.timestamp + 1 days), bytes32(0), false);
        wrongChain.chainId = block.chainid + 1;
        vm.expectRevert();
        pool.spend(wrongChain);
    }

    function test_SpendVerifiesEnvelopeAndRejectsDoubleSpend() public {
        _deposit(100, LABEL_OK);
        bytes32[] memory inputs = new bytes32[](3);
        inputs[0] = pool.currentRoot();
        bytes32 nullifier = keccak256("nullifier-1");
        inputs[1] = nullifier;
        inputs[2] = ASP_ROOT;
        ProofEnvelopeLib.ProofEnvelope memory env =
            _envelope(inputs, address(pool), address(pool), uint64(block.timestamp + 1 days), bytes32(0), false);

        bytes32 spent = pool.spend(env);
        assertEq(spent, nullifier);
        assertTrue(pool.nullifierSpent(nullifier));

        vm.expectRevert(bytes("nullifier spent"));
        pool.spend(env);
    }

    function test_SpendRejectsUnknownRootUnknownAspAndDisabledVerifier() public {
        _deposit(100, LABEL_OK);
        bytes32[] memory inputs = new bytes32[](3);
        inputs[0] = pool.currentRoot();
        inputs[1] = keccak256("nullifier-2");
        inputs[2] = ASP_ROOT;

        bytes32[] memory unknownRoot = new bytes32[](3);
        unknownRoot[0] = keccak256("not-a-root");
        unknownRoot[1] = inputs[1];
        unknownRoot[2] = ASP_ROOT;
        ProofEnvelopeLib.ProofEnvelope memory env1 =
            _envelope(unknownRoot, address(pool), address(pool), uint64(block.timestamp + 1 days), bytes32(0), false);
        vm.expectRevert(bytes("unknown root"));
        pool.spend(env1);

        bytes32[] memory unknownAsp = new bytes32[](3);
        unknownAsp[0] = inputs[0];
        unknownAsp[1] = inputs[1];
        unknownAsp[2] = keccak256("not-an-asp-root");
        ProofEnvelopeLib.ProofEnvelope memory env2 =
            _envelope(unknownAsp, address(pool), address(pool), uint64(block.timestamp + 1 days), bytes32(0), false);
        vm.expectRevert(bytes("asp root"));
        pool.spend(env2);

        verifier.setShouldVerify(false);
        ProofEnvelopeLib.ProofEnvelope memory env3 =
            _envelope(inputs, address(pool), address(pool), uint64(block.timestamp + 1 days), bytes32(0), false);
        vm.expectRevert(bytes("invalid proof"));
        pool.spend(env3);
    }

    function test_SpendRejectsWrongNoteVersion() public {
        _deposit(100, LABEL_OK);
        bytes32[] memory inputs = new bytes32[](3);
        inputs[0] = pool.currentRoot();
        inputs[1] = keccak256("nullifier-note-version");
        inputs[2] = ASP_ROOT;
        ProofEnvelopeLib.ProofEnvelope memory env =
            _envelope(inputs, address(pool), address(pool), uint64(block.timestamp + 1 days), bytes32(0), false);
        env.noteVersion = 1;
        vm.expectRevert(bytes("note version"));
        pool.spend(env);
    }

    function test_AspEventsAndRagequit() public {
        (uint256 okIndex,) = _deposit(100, LABEL_OK);
        (uint256 blockedIndex,) = _deposit(250, LABEL_BLOCKED);

        vm.prank(aspManager);
        vm.expectEmit(true, true, true, true, address(pool));
        emit CalyxShieldedPool.LabelApproved(LABEL_OK, true, aspManager);
        pool.setLabelApproved(LABEL_OK, true);

        vm.warp(block.timestamp + RAGEQUIT_DELAY + 1);

        vm.prank(depositor);
        vm.expectRevert(bytes("label approved"));
        pool.ragequit(okIndex);

        uint256 beforeBalance = token.balanceOf(depositor);
        vm.prank(depositor);
        pool.ragequit(blockedIndex);
        assertEq(token.balanceOf(depositor), beforeBalance + 250);
        (,,,,, bool ragequit) = pool.deposits(blockedIndex);
        assertTrue(ragequit);

        vm.prank(depositor);
        vm.expectRevert(bytes("already ragequit"));
        pool.ragequit(blockedIndex);

        vm.prank(address(0xBAD));
        vm.expectRevert(bytes("not depositor"));
        pool.ragequit(okIndex);
    }

    function test_RagequitRequiresDelay() public {
        (uint256 index,) = _deposit(100, LABEL_BLOCKED);
        vm.prank(depositor);
        vm.expectRevert(bytes("delay"));
        pool.ragequit(index);
    }

    function test_AspRootUpdateEmitsEvent() public {
        bytes32 nextRoot = keccak256("asp-root-2");
        vm.prank(aspManager);
        vm.expectEmit(true, true, true, true, address(pool));
        emit CalyxShieldedPool.AspRootUpdated(ASP_ROOT, nextRoot, aspManager);
        pool.setAspRoot(nextRoot);
        assertEq(pool.aspRoot(), nextRoot);
        assertTrue(pool.approvedAspRoots(nextRoot));
    }

    function test_RootWindowExpiresOldRoots() public {
        _deposit(100, LABEL_OK);
        bytes32 firstRoot = pool.currentRoot();
        assertTrue(pool.isKnownRoot(firstRoot));

        for (uint256 i = 0; i < 64; i++) {
            _deposit(1, LABEL_OK);
        }
        // 65 roots total recorded (initial zero root + 65 deposits); the
        // initial and first-deposit roots have fallen out of the 64-root window.
        assertFalse(pool.isKnownRoot(firstRoot));
        assertTrue(pool.isKnownRoot(pool.currentRoot()));
    }

    function test_VerifierRegistrationAndOwnershipAreGuarded() public {
        vm.prank(aspManager);
        vm.expectRevert(bytes("not owner"));
        pool.setVerifier(keccak256("other"), CIRCUIT_VERSION, address(verifier), true);

        address newOwner = address(0x1234);
        pool.transferOwnership(newOwner);
        assertEq(pool.pendingOwner(), newOwner);
        vm.prank(newOwner);
        pool.acceptOwnership();
        assertEq(pool.owner(), newOwner);

        vm.prank(aspManager);
        vm.expectRevert(bytes("not owner"));
        pool.setAspManager(address(0x7777));
    }
}
