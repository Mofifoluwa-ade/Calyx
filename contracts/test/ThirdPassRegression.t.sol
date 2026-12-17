// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/CalyxEscrow.sol";
import "./mocks/MockTIP20.sol";

/// @notice Third-pass audit (2026-12-17), Medium 1: only the worker may
/// settle a voucher below the full budget.
contract ThirdPassRegressionTest is Test {
    CalyxEscrow escrow;
    MockTIP20 token;
    uint256 constant REQUESTER_KEY = 0xA11CE;
    address requester;
    address worker = address(0xB0B);
    address fee = address(0x999);
    bytes32 constant SID = keccak256("third-pass");

    function setUp() public {
        requester = vm.addr(REQUESTER_KEY);
        token = new MockTIP20();
        escrow = new CalyxEscrow(fee);
        escrow.setSupportedToken(address(token), true, true);
        token._mint(requester, 1000e6);
        vm.prank(requester);
        token.approve(address(escrow), type(uint256).max);
        vm.prank(requester);
        escrow.openSession(SID, worker, address(token), 100e6, 3600, keccak256("task"));
    }

    function voucher(uint256 amount, bool isFinal) internal view returns (bytes memory) {
        bytes32 digest = escrow.getVoucherHash(SID, 0, worker, amount, isFinal, "");
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(REQUESTER_KEY, digest);
        return abi.encodePacked(r, s, v);
    }

    function test_RequesterCannotUndercutHeldVoucher() public {
        bytes memory owed = voucher(80e6, false);
        bytes memory cheap = voucher(1e6, true);
        vm.prank(requester);
        vm.expectRevert("Only worker can settle partial");
        escrow.settleSession(SID, 1e6, true, cheap, "");

        vm.prank(worker);
        escrow.settleSession(SID, 80e6, false, owed, "");
        assertEq(token.balanceOf(worker), 80e6 - 1.2e6);
    }

    function test_ThirdPartyCannotSubmitPartialVoucher() public {
        bytes memory v = voucher(50e6, false);
        vm.prank(address(0xCAFE));
        vm.expectRevert("Only worker can settle partial");
        escrow.settleSession(SID, 50e6, false, v, "");
    }

    function test_WorkerCanCloseWithFinalPartialVoucher() public {
        bytes memory v = voucher(60e6, true);
        vm.prank(worker);
        escrow.settleSession(SID, 60e6, true, v, "");
        assertEq(token.balanceOf(requester), 1000e6 - 60e6);
        assertEq(token.balanceOf(address(escrow)), 0);
    }

    function test_RequesterCanStillReleaseFullBudget() public {
        bytes memory v = voucher(100e6, true);
        vm.prank(requester);
        escrow.settleSession(SID, 100e6, true, v, "");
        assertEq(token.balanceOf(worker), 100e6 - 1.5e6);
        assertEq(token.balanceOf(fee), 1.5e6);
    }

    function test_RequesterCanFinishAfterWorkerPartial() public {
        bytes memory first = voucher(30e6, false);
        vm.prank(worker);
        escrow.settleSession(SID, 30e6, false, first, "");
        bytes memory rest = voucher(100e6, true);
        vm.prank(requester);
        escrow.settleSession(SID, 100e6, true, rest, "");
        assertEq(token.balanceOf(address(escrow)), 0);
    }
}
