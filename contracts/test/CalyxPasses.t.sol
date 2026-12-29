// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/privacy/CalyxShieldedPool.sol";
import "../src/privacy/CalyxPasses.sol";
import "./mocks/MockTIP20.sol";

/// @notice Calyx Passes: value-backed pool deposits with a Pass kind, optional
/// salted recipient binding, expiry and creator ragequit of unaccepted Passes.
contract CalyxPassesTest is Test {
    MockTIP20 token;
    CalyxShieldedPool pool;
    CalyxPasses passes;

    address aspManager = address(0xA55);
    address creator = address(0xC0FFEE);
    address recipient = address(0xBEEF);
    address stranger = address(0xBAD);

    bytes32 constant LABEL_OPEN = keccak256("pass-label-open");
    bytes32 constant LABEL_APPROVED = keccak256("pass-label-approved");
    uint64 constant RAGEQUIT_DELAY = 1 hours;
    bytes32 constant SALT = keccak256("pass-salt");
    uint256 constant AMOUNT = 25_000_000;

    function setUp() public {
        token = new MockTIP20();
        pool = new CalyxShieldedPool(address(token), aspManager, RAGEQUIT_DELAY);
        passes = new CalyxPasses(address(pool));
        token.transfer(creator, 1_000_000_000);
        vm.prank(creator);
        token.approve(address(passes), type(uint256).max);
    }

    function _commitment(uint256 amount) internal view returns (bytes32) {
        return pool.computeCommitment(amount, bytes32(uint256(0x1234)), bytes32(uint256(0x5678)), bytes32(uint256(0)));
    }

    function _create(
        CalyxPasses.PassKind kind,
        uint256 amount,
        bytes32 label,
        bytes32 recipientHash,
        uint64 expiry
    ) internal returns (uint256 passId) {
        bytes32 commitment = _commitment(amount);
        vm.prank(creator);
        passId = passes.createPass(kind, amount, commitment, label, recipientHash, expiry, keccak256("meta"));
    }

    function test_CreatePassDepositsIntoPoolAndRecordsLabel() public {
        uint256 beforeBalance = token.balanceOf(creator);
        bytes32 commitment = _commitment(AMOUNT);
        uint64 expiry = uint64(block.timestamp + 1 days);
        bytes32 recipientHash = passes.recipientHashOf(recipient, SALT);

        vm.prank(creator);
        vm.expectEmit(true, true, true, true, address(passes));
        emit CalyxPasses.PassCreated(
            0,
            CalyxPasses.PassKind.Gift,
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
            CalyxPasses.PassKind.Gift,
            AMOUNT,
            commitment,
            LABEL_OPEN,
            recipientHash,
            expiry,
            keccak256("meta")
        );

        assertEq(passId, 0);
        assertEq(passes.passCount(), 1);
        assertEq(token.balanceOf(creator), beforeBalance - AMOUNT);
        assertEq(token.balanceOf(address(pool)), AMOUNT);
        assertEq(token.balanceOf(address(passes)), 0);
        assertEq(pool.leaves(0), commitment);
        (uint256 deposited, bytes32 recordCommitment, address depositor, bytes32 label, uint64 at, bool ragequit) =
            pool.deposits(0);
        assertEq(deposited, AMOUNT);
        assertEq(recordCommitment, commitment);
        assertEq(depositor, address(passes));
        assertEq(label, LABEL_OPEN);
        assertGt(at, 0);
        assertFalse(ragequit);

        CalyxPasses.Pass memory p = passes.getPass(passId);
        assertEq(uint256(p.kind), uint256(CalyxPasses.PassKind.Gift));
        assertEq(uint256(p.state), uint256(CalyxPasses.PassState.Open));
        assertEq(p.creator, creator);
        assertEq(p.recipientHash, recipientHash);
        assertEq(p.token, address(token));
        assertEq(p.commitment, commitment);
        assertEq(p.leafIndex, 0);
        assertEq(p.amount, AMOUNT);
        assertEq(p.expiry, expiry);
        assertEq(p.metadataHash, keccak256("meta"));
        assertEq(p.acceptedBy, address(0));
        assertGt(p.createdAt, 0);
    }

    function test_RecipientBoundPassRequiresMatchingSaltAndAddress() public {
        bytes32 recipientHash = passes.recipientHashOf(recipient, SALT);
        uint256 passId = _create(CalyxPasses.PassKind.WorkPayment, AMOUNT, LABEL_OPEN, recipientHash, 0);

        vm.prank(stranger);
        vm.expectRevert(bytes("not recipient"));
        passes.acceptPass(passId, SALT);

        vm.prank(recipient);
        vm.expectRevert(bytes("not recipient"));
        passes.acceptPass(passId, keccak256("wrong-salt"));

        vm.prank(recipient);
        vm.expectEmit(true, true, true, true, address(passes));
        emit CalyxPasses.PassAccepted(passId, recipient);
        passes.acceptPass(passId, SALT);

        assertEq(passes.getPass(passId).acceptedBy, recipient);

        vm.prank(recipient);
        vm.expectRevert(bytes("not open"));
        passes.acceptPass(passId, SALT);
    }

    function test_OpenPassCanBeAcceptedByAnyone() public {
        uint256 passId = _create(CalyxPasses.PassKind.Gift, AMOUNT, LABEL_OPEN, bytes32(0), 0);
        vm.prank(stranger);
        passes.acceptPass(passId, bytes32(0));
        assertEq(passes.getPass(passId).acceptedBy, stranger);
    }

    function test_ExpiryBlocksAcceptanceButNotCreatorRagequit() public {
        uint64 expiry = uint64(block.timestamp + 10);
        uint256 passId = _create(CalyxPasses.PassKind.MilestonePayout, AMOUNT, LABEL_OPEN, bytes32(0), expiry);
        vm.warp(expiry + 1);

        vm.prank(recipient);
        vm.expectRevert(bytes("expired"));
        passes.acceptPass(passId, bytes32(0));

        vm.warp(expiry + 1 + RAGEQUIT_DELAY);
        uint256 beforeBalance = token.balanceOf(creator);
        vm.prank(creator);
        passes.ragequitPass(passId);
        assertEq(token.balanceOf(creator), beforeBalance + AMOUNT);
    }

    function test_CreateRejectsZeroAmountsCommitmentsAndPastExpiry() public {
        bytes32 commitment = _commitment(1);
        vm.startPrank(creator);
        vm.expectRevert(bytes("amount"));
        passes.createPass(CalyxPasses.PassKind.Gift, 0, commitment, LABEL_OPEN, bytes32(0), 0, bytes32(0));
        vm.expectRevert(bytes("commitment"));
        passes.createPass(CalyxPasses.PassKind.Gift, 1, bytes32(0), LABEL_OPEN, bytes32(0), 0, bytes32(0));
        vm.expectRevert(bytes("expiry"));
        passes.createPass(
            CalyxPasses.PassKind.Gift,
            1,
            commitment,
            LABEL_OPEN,
            bytes32(0),
            uint64(block.timestamp),
            bytes32(0)
        );
        vm.stopPrank();
    }

    function test_RagequitReturnsUnacceptedUnapprovedPassAfterDelay() public {
        uint256 passId = _create(CalyxPasses.PassKind.EscrowBudget, AMOUNT, LABEL_OPEN, bytes32(0), 0);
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
        emit CalyxPasses.PassCancelled(passId, creator, AMOUNT);
        passes.ragequitPass(passId);

        assertEq(token.balanceOf(creator), beforeBalance + AMOUNT);
        (,,,, , bool ragequit) = pool.deposits(0);
        assertTrue(ragequit);
        CalyxPasses.Pass memory cancelled = passes.getPass(passId);
        assertEq(uint256(cancelled.kind), uint256(CalyxPasses.PassKind.EscrowBudget));
        assertEq(uint256(cancelled.state), uint256(CalyxPasses.PassState.Cancelled));

        vm.prank(creator);
        vm.expectRevert(bytes("not open"));
        passes.ragequitPass(passId);
    }

    function test_AcceptedPassCannotBeRagequitAndApprovedLabelCannotRagequit() public {
        uint256 acceptedPass = _create(CalyxPasses.PassKind.WorkPayment, AMOUNT, LABEL_OPEN, bytes32(0), 0);
        vm.prank(recipient);
        passes.acceptPass(acceptedPass, bytes32(0));
        vm.warp(block.timestamp + RAGEQUIT_DELAY + 1);
        vm.prank(creator);
        vm.expectRevert(bytes("not open"));
        passes.ragequitPass(acceptedPass);

        uint256 approvedPass = _create(CalyxPasses.PassKind.Gift, AMOUNT, LABEL_APPROVED, bytes32(0), 0);
        vm.prank(aspManager);
        pool.setLabelApproved(LABEL_APPROVED, true);
        vm.warp(block.timestamp + RAGEQUIT_DELAY + 1);
        vm.prank(creator);
        vm.expectRevert(bytes("label approved"));
        passes.ragequitPass(approvedPass);
    }

    function test_ShortAllowanceRevertsAndLeavesPoolUnchanged() public {
        bytes32 commitment = _commitment(AMOUNT);
        vm.prank(stranger);
        vm.expectRevert();
        passes.createPass(CalyxPasses.PassKind.Gift, AMOUNT, commitment, LABEL_OPEN, bytes32(0), 0, bytes32(0));
        assertEq(pool.nextLeafIndex(), 0);
    }
}
