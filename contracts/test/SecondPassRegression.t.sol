// SPDX-License-Identifier: MIT
// Regression tests for the 2026-12-15 second-pass review Mediums:
// 1. Squatter re-claim loop: atomic cancel of a stale claim.
// 2. False-return token double-pay via claimable: payout legs are
//    measured by the escrow's own balance delta.
pragma solidity ^0.8.24;
import {Test} from "forge-std/Test.sol";
import "../src/CalyxEscrow.sol";
import "./mocks/MockTIP20.sol";

contract SPBaseToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    function _mint(address to, uint256 a) public { balanceOf[to] += a; }
    function approve(address sp, uint256 a) external returns (bool) { allowance[msg.sender][sp] = a; return true; }
    function transfer(address r, uint256 a) external virtual returns (bool) {
        require(balanceOf[msg.sender] >= a); balanceOf[msg.sender] -= a; balanceOf[r] += a; return true;
    }
    function transferFrom(address s, address r, uint256 a) external virtual returns (bool) {
        require(balanceOf[s] >= a && allowance[s][msg.sender] >= a);
        allowance[s][msg.sender] -= a; balanceOf[s] -= a; balanceOf[r] += a; return true;
    }
    function transferWithMemo(address r, uint256 a, bytes memory) external virtual returns (bool) {
        require(balanceOf[msg.sender] >= a); balanceOf[msg.sender] -= a; balanceOf[r] += a; return true;
    }
}

/// Moves funds but returns false on settle-memo transfers; returns true
/// for the "CLAIMABLE" memo used by withdrawClaimable.
contract SPFalseReturnToken is SPBaseToken {
    function transferWithMemo(address r, uint256 a, bytes memory memo) external override returns (bool) {
        require(balanceOf[msg.sender] >= a); balanceOf[msg.sender] -= a; balanceOf[r] += a;
        return keccak256(memo) == keccak256(bytes("CLAIMABLE"));
    }
}

/// Delivers only 60% of a payout leg and returns false. Deposits
/// (transferFrom) deliver in full so sessions can open.
contract SPPartialToken is SPBaseToken {
    function transferWithMemo(address r, uint256 a, bytes memory) external override returns (bool) {
        uint256 delivered = (a * 60) / 100;
        require(balanceOf[msg.sender] >= delivered);
        balanceOf[msg.sender] -= delivered; balanceOf[r] += delivered;
        return false;
    }
}

/// Returns true but moves nothing on payout legs.
contract SPNoMoveToken is SPBaseToken {
    function transferWithMemo(address, uint256, bytes memory) external pure override returns (bool) {
        return true;
    }
}

contract SecondPassRegressionTest is Test {
    CalyxEscrow escrow;
    MockTIP20 token;
    address fee = address(0xFEE);
    uint256 reqPk = 0xA11CE;
    address requester;
    address worker = address(0xB0B);
    address squatter = address(0xBAD);

    function setUp() public {
        requester = vm.addr(reqPk);
        escrow = new CalyxEscrow(fee);
        token = new MockTIP20();
        escrow.setSupportedToken(address(token), true, true);
        token._mint(requester, 1_000_000);
    }

    function open(bytes32 id, address w, uint256 amt, uint64 dur) internal {
        vm.startPrank(requester);
        token.approve(address(escrow), amt);
        escrow.openSession(id, w, address(token), amt, dur, bytes32("task"));
        vm.stopPrank();
    }

    function openWith(address tok, bytes32 id, address w, uint256 amt, uint64 dur) internal {
        vm.startPrank(requester);
        SPBaseToken(tok).approve(address(escrow), amt);
        escrow.openSession(id, w, tok, amt, dur, bytes32("task"));
        vm.stopPrank();
    }

    function voucher(bytes32 id, address w, uint256 amt, bool fin) internal view returns (bytes memory) {
        (,,,,,,,,,,, uint32 gen,) = escrow.sessions(id);
        bytes32 h = escrow.getVoucherHash(id, gen, w, amt, fin, "");
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(reqPk, h);
        return abi.encodePacked(r, s, v);
    }

    // Medium 1: after the claim goes stale, cancel succeeds atomically
    // even though a worker is assigned — no reset/re-claim window.
    function test_StaleClaimCancellableAtomically() public {
        open("squat", address(0), 1000, 365 days);
        vm.prank(squatter);
        escrow.claimSession("squat");

        // Fresh claim: cancel still blocked.
        vm.prank(requester);
        vm.expectRevert("Worker already assigned");
        escrow.cancelSession("squat");

        // Squatter renews once via the old reset path...
        vm.warp(block.timestamp + 7 days + 1);
        vm.prank(requester);
        escrow.resetStaleClaim("squat");
        vm.prank(squatter);
        escrow.claimSession("squat");

        // ...but once stale again, one cancel tx ends it and refunds.
        vm.warp(block.timestamp + 7 days + 1);
        uint256 before = token.balanceOf(requester);
        vm.prank(requester);
        escrow.cancelSession("squat");
        assertEq(token.balanceOf(requester), before + 1000);
        (,,,,,,, CalyxEscrow.SessionState state,,,,,) = escrow.sessions("squat");
        assertEq(uint8(state), uint8(CalyxEscrow.SessionState.REFUNDED));
    }

    // Medium 1 guardrails: cancel before claim still works; cancel after
    // any settlement reverts even if the claim later goes stale.
    function test_CancelGuardrails() public {
        open("plain", address(0), 1000, 30 days);
        vm.prank(requester);
        escrow.cancelSession("plain");

        open("settling", worker, 1000, 365 days);
        bytes memory partialVoucher = voucher("settling", worker, 100, false);
        vm.prank(worker);
        escrow.settleSession("settling", 100, false, partialVoucher, "");
        vm.warp(block.timestamp + 30 days);
        vm.prank(requester);
        vm.expectRevert("Already settling");
        escrow.cancelSession("settling");
    }

    // Medium 2: false-return token pays once, no claimable credit, the
    // other session's funds stay whole.
    function test_FalseReturnPaysOnce() public {
        SPFalseReturnToken ft = new SPFalseReturnToken();
        escrow.setSupportedToken(address(ft), true, true);
        ft._mint(requester, 10000);
        openWith(address(ft), "victim", worker, 5000, 7 days);
        openWith(address(ft), "atk", worker, 1000, 7 days);

        escrow.settleSession("atk", 1000, true, voucher("atk", worker, 1000, true), "");

        assertEq(ft.balanceOf(worker), 985);
        assertEq(ft.balanceOf(fee), 15);
        assertEq(escrow.claimable(address(ft), worker), 0);
        assertEq(escrow.claimable(address(ft), fee), 0);
        assertEq(ft.balanceOf(address(escrow)), 5000);
    }

    // Medium 2: partial delivery credits only the shortfall, and the
    // shortfall is withdrawable.
    function test_PartialDeliveryCreditsShortfallOnly() public {
        SPPartialToken pt = new SPPartialToken();
        escrow.setSupportedToken(address(pt), true, true);
        pt._mint(requester, 10000);
        openWith(address(pt), "part", worker, 1000, 7 days);

        escrow.settleSession("part", 1000, true, voucher("part", worker, 1000, true), "");

        // Worker leg 985: 591 delivered, 394 claimable. Fee leg 15: 9/6.
        assertEq(pt.balanceOf(worker), 591);
        assertEq(escrow.claimable(address(pt), worker), 394);
        assertEq(escrow.claimable(address(pt), fee), 6);

        // Withdraw delivers 60% again and keeps the remainder claimable.
        vm.prank(worker);
        escrow.withdrawClaimable(address(pt));
        assertEq(pt.balanceOf(worker), 591 + 236);
        assertEq(escrow.claimable(address(pt), worker), 394 - 236);
    }

    // Medium 2 inverse: returns true, moves nothing -> full claimable.
    function test_TrueReturnNoMoveCreditsClaimable() public {
        SPNoMoveToken nt = new SPNoMoveToken();
        escrow.setSupportedToken(address(nt), true, true);
        nt._mint(requester, 10000);
        openWith(address(nt), "nomove", worker, 1000, 7 days);

        escrow.settleSession("nomove", 1000, true, voucher("nomove", worker, 1000, true), "");

        assertEq(nt.balanceOf(worker), 0);
        assertEq(escrow.claimable(address(nt), worker), 985);
        assertEq(escrow.claimable(address(nt), fee), 15);
    }
}
