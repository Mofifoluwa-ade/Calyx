// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/privacy/CalyxShieldedPool.sol";
import "../src/privacy/ProofEnvelopeLib.sol";
import "./mocks/MockTIP20.sol";
import "./mocks/MockShieldVerifier.sol";

/// @notice Phase 2 pool-core tests: commitments, root window, ASP events,
/// ragequit, versioned proof envelopes, in-pool output notes, public exits,
/// relayer fees and double-spend rejection.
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

    function _inputs(
        bytes32 root,
        bytes32 nullifier,
        bytes32 out0,
        bytes32 out1,
        uint256 withdrawAmount,
        address recipient,
        uint256 fee,
        address relayer
    ) internal pure returns (bytes32[] memory inputs) {
        inputs = new bytes32[](9);
        inputs[0] = root;
        inputs[1] = nullifier;
        inputs[2] = ASP_ROOT;
        inputs[3] = out0;
        inputs[4] = out1;
        inputs[5] = bytes32(withdrawAmount);
        inputs[6] = bytes32(uint256(uint160(recipient)));
        inputs[7] = bytes32(fee);
        inputs[8] = bytes32(uint256(uint160(relayer)));
    }

    function _envelope(
        bytes32[] memory inputs,
        address poolAddress,
        address contextPool,
        uint64 expiry,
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
        bytes32[] memory inputs = _inputs(
            pool.currentRoot(), keccak256("nullifier-1"), keccak256("out-1"), bytes32(0), 0, address(0), 0, address(0)
        );

        ProofEnvelopeLib.ProofEnvelope memory tampered =
            _envelope(inputs, address(pool), address(pool), uint64(block.timestamp + 1 days), true);
        vm.expectRevert();
        pool.spend(tampered);

        ProofEnvelopeLib.ProofEnvelope memory expired =
            _envelope(inputs, address(pool), address(pool), uint64(block.timestamp - 1), false);
        vm.expectRevert();
        pool.spend(expired);

        ProofEnvelopeLib.ProofEnvelope memory wrongPool =
            _envelope(inputs, address(pool), address(0x9999999999999999999999999999999999999999), uint64(block.timestamp + 1 days), false);
        vm.expectRevert();
        pool.spend(wrongPool);

        ProofEnvelopeLib.ProofEnvelope memory wrongChain =
            _envelope(inputs, address(pool), address(pool), uint64(block.timestamp + 1 days), false);
        wrongChain.chainId = block.chainid + 1;
        vm.expectRevert();
        pool.spend(wrongChain);
    }

    function test_SpendVerifiesEnvelopeAndRejectsDoubleSpend() public {
        _deposit(100, LABEL_OK);
        bytes32 nullifier = keccak256("nullifier-1");
        bytes32[] memory inputs = _inputs(
            pool.currentRoot(), nullifier, keccak256("out-1"), bytes32(0), 0, address(0), 0, address(0)
        );
        ProofEnvelopeLib.ProofEnvelope memory env =
            _envelope(inputs, address(pool), address(pool), uint64(block.timestamp + 1 days), false);

        bytes32 spent = pool.spend(env);
        assertEq(spent, nullifier);
        assertTrue(pool.nullifierSpent(nullifier));

        vm.expectRevert(bytes("nullifier spent"));
        pool.spend(env);
    }

    function test_SpendRejectsUnknownRootUnknownAspAndDisabledVerifier() public {
        _deposit(100, LABEL_OK);
        bytes32 nullifier = keccak256("nullifier-2");
        bytes32[] memory base = _inputs(
            pool.currentRoot(), nullifier, keccak256("out-2"), bytes32(0), 0, address(0), 0, address(0)
        );

        bytes32[] memory unknownRoot = _inputs(
            keccak256("not-a-root"), nullifier, keccak256("out-2"), bytes32(0), 0, address(0), 0, address(0)
        );
        ProofEnvelopeLib.ProofEnvelope memory env1 =
            _envelope(unknownRoot, address(pool), address(pool), uint64(block.timestamp + 1 days), false);
        vm.expectRevert(bytes("unknown root"));
        pool.spend(env1);

        bytes32[] memory unknownAsp = _inputs(
            pool.currentRoot(), nullifier, keccak256("out-2"), bytes32(0), 0, address(0), 0, address(0)
        );
        unknownAsp[2] = keccak256("not-an-asp-root");
        ProofEnvelopeLib.ProofEnvelope memory env2 =
            _envelope(unknownAsp, address(pool), address(pool), uint64(block.timestamp + 1 days), false);
        vm.expectRevert(bytes("asp root"));
        pool.spend(env2);

        verifier.setShouldVerify(false);
        ProofEnvelopeLib.ProofEnvelope memory env3 =
            _envelope(base, address(pool), address(pool), uint64(block.timestamp + 1 days), false);
        vm.expectRevert(bytes("invalid proof"));
        pool.spend(env3);
    }

    function test_SpendRejectsWrongNoteVersion() public {
        _deposit(100, LABEL_OK);
        bytes32[] memory inputs = _inputs(
            pool.currentRoot(), keccak256("nullifier-note-version"), keccak256("out-1"), bytes32(0), 0, address(0), 0, address(0)
        );
        ProofEnvelopeLib.ProofEnvelope memory env =
            _envelope(inputs, address(pool), address(pool), uint64(block.timestamp + 1 days), false);
        env.noteVersion = 1;
        vm.expectRevert(bytes("note version"));
        pool.spend(env);
    }

    function test_InPoolSpendInsertsOutputsWithoutMovingTokens() public {
        _deposit(100, LABEL_OK);
        bytes32 beforeRoot = pool.currentRoot();
        bytes32 out0 = keccak256("out-a");
        bytes32 out1 = keccak256("out-b");
        bytes32[] memory inputs = _inputs(
            beforeRoot, keccak256("nullifier-inpool"), out0, out1, 0, address(0), 0, address(0)
        );
        ProofEnvelopeLib.ProofEnvelope memory env =
            _envelope(inputs, address(pool), address(pool), uint64(block.timestamp + 1 days), false);

        pool.spend(env);
        assertEq(pool.leaves(1), out0);
        assertEq(pool.leaves(2), out1);
        assertEq(pool.nextLeafIndex(), 3);
        assertTrue(pool.currentRoot() != beforeRoot);
        assertEq(token.balanceOf(address(pool)), 100);
    }

    function test_WithdrawPaysRecipientAndRelayerFee() public {
        _deposit(100, LABEL_OK);
        address recipient = address(0xBEEF);
        address relayer = address(0xCAFE);
        bytes32 changeNote = keccak256("change-note");
        bytes32[] memory inputs = _inputs(
            pool.currentRoot(), keccak256("nullifier-withdraw"), changeNote, bytes32(0), 40, recipient, 5, relayer
        );
        ProofEnvelopeLib.ProofEnvelope memory env =
            _envelope(inputs, address(pool), address(pool), uint64(block.timestamp + 1 days), false);

        pool.spend(env);
        assertEq(token.balanceOf(recipient), 40);
        assertEq(token.balanceOf(relayer), 5);
        assertEq(token.balanceOf(address(pool)), 55);
        assertEq(pool.leaves(1), changeNote);
    }

    function test_SpendRejectsMalformedExitInputs() public {
        _deposit(100, LABEL_OK);
        address recipient = address(0xBEEF);
        address relayer = address(0xCAFE);
        uint64 expiry = uint64(block.timestamp + 1 days);

        bytes32[] memory missingRecipient =
            _inputs(pool.currentRoot(), keccak256("n1"), keccak256("o1"), bytes32(0), 10, address(0), 0, address(0));
        vm.expectRevert(bytes("recipient"));
        pool.spend(_envelope(missingRecipient, address(pool), address(pool), expiry, false));

        bytes32[] memory missingRelayer =
            _inputs(pool.currentRoot(), keccak256("n2"), keccak256("o1"), bytes32(0), 10, recipient, 1, address(0));
        vm.expectRevert(bytes("relayer"));
        pool.spend(_envelope(missingRelayer, address(pool), address(pool), expiry, false));

        bytes32[] memory zeroWithdrawWithRecipient =
            _inputs(pool.currentRoot(), keccak256("n3"), keccak256("o1"), bytes32(0), 0, recipient, 0, address(0));
        vm.expectRevert(bytes("recipient"));
        pool.spend(_envelope(zeroWithdrawWithRecipient, address(pool), address(pool), expiry, false));

        bytes32[] memory zeroWithdrawWithFee =
            _inputs(pool.currentRoot(), keccak256("n4"), keccak256("o1"), bytes32(0), 0, address(0), 1, relayer);
        vm.expectRevert(bytes("fee"));
        pool.spend(_envelope(zeroWithdrawWithFee, address(pool), address(pool), expiry, false));

        bytes32[] memory zeroWithdrawWithRelayer =
            _inputs(pool.currentRoot(), keccak256("n5"), keccak256("o1"), bytes32(0), 0, address(0), 0, relayer);
        vm.expectRevert(bytes("relayer"));
        pool.spend(_envelope(zeroWithdrawWithRelayer, address(pool), address(pool), expiry, false));

        bytes32[] memory noOutputs =
            _inputs(pool.currentRoot(), keccak256("n6"), bytes32(0), bytes32(0), 0, address(0), 0, address(0));
        vm.expectRevert(bytes("no outputs"));
        pool.spend(_envelope(noOutputs, address(pool), address(pool), expiry, false));

        bytes32[] memory duplicateOutputs =
            _inputs(pool.currentRoot(), keccak256("n7"), keccak256("same"), keccak256("same"), 0, address(0), 0, address(0));
        vm.expectRevert(bytes("duplicate output"));
        pool.spend(_envelope(duplicateOutputs, address(pool), address(pool), expiry, false));

        bytes32[] memory overdraw =
            _inputs(pool.currentRoot(), keccak256("n8"), keccak256("o1"), bytes32(0), 90, recipient, 11, relayer);
        vm.expectRevert(bytes("pool balance"));
        pool.spend(_envelope(overdraw, address(pool), address(pool), expiry, false));

        bytes32[] memory dirtyRecipient =
            _inputs(pool.currentRoot(), keccak256("n9"), keccak256("o1"), bytes32(0), 10, recipient, 0, address(0));
        dirtyRecipient[6] = bytes32((uint256(1) << 200) | uint256(uint160(recipient)));
        vm.expectRevert(bytes("recipient"));
        pool.spend(_envelope(dirtyRecipient, address(pool), address(pool), expiry, false));

        bytes32[] memory shortInputs = new bytes32[](3);
        shortInputs[0] = pool.currentRoot();
        shortInputs[1] = keccak256("n10");
        shortInputs[2] = ASP_ROOT;
        vm.expectRevert(bytes("inputs"));
        pool.spend(_envelope(shortInputs, address(pool), address(pool), expiry, false));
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
