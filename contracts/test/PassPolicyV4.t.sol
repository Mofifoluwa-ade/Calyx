// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/privacy/CalyxShieldedPoolV4.sol";

contract PassPolicyV4Test is Test {
    CalyxPassesV4 private work;
    CalyxPassesV4 private gift;
    address private constant REQUESTER = address(123);
    uint64 private deadline;

    function setUp() public {
        work = new CalyxPassesV4(true);
        gift = new CalyxPassesV4(false);
        deadline = uint64(block.timestamp + 1 days);
        work.open(1, 8, 10, deadline, REQUESTER);
        gift.open(2, 8, 20, deadline, REQUESTER);
    }

    function testReleasedWorkSurvivesExpiry() public {
        vm.expectRevert();
        work.consume(1, 8);
        vm.expectRevert();
        work.release(1, address(444));
        vm.expectRevert();
        vm.prank(REQUESTER);
        work.release(1, REQUESTER);
        work.release(1, REQUESTER);
        vm.warp(deadline + 30 days);
        vm.expectRevert("reserved payout");
        work.refund(1);
        work.consume(1, 8);
        vm.expectRevert();
        work.consume(1, 8);
        vm.expectRevert();
        work.refund(1);
    }

    function testUnreleasedWorkAndGiftExpire() public {
        vm.expectRevert();
        work.refund(1);
        vm.warp(deadline);
        vm.expectRevert();
        work.release(1, REQUESTER);
        vm.expectRevert();
        gift.consume(2, 8);
        (address to, uint128 amount) = work.refund(1);
        assertEq(to, REQUESTER);
        assertEq(amount, 10);
        (to, amount) = gift.refund(2);
        assertEq(to, REQUESTER);
        assertEq(amount, 20);
        vm.expectRevert();
        gift.refund(2);
    }

    function testGiftCannotBeReused() public {
        gift.consume(2, 8);
        vm.expectRevert();
        gift.open(3, 8, 20, deadline, REQUESTER);
        vm.warp(deadline);
        vm.expectRevert();
        gift.refund(2);
    }
}
