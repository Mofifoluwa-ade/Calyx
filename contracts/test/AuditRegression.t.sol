// SPDX-License-Identifier: MIT
// Regression tests for the 2026-12-15 audit fixes (H1-H4, M1-M6).
pragma solidity ^0.8.24;
import {Test} from "forge-std/Test.sol";
import "../src/CalyxEscrow.sol";
import "../src/VerifierRegistry.sol";
import "./mocks/MockTIP20.sol";


contract BaseToken {
    mapping(address=>uint256) public balanceOf;
    mapping(address=>mapping(address=>uint256)) public allowance;
    function _mint(address to,uint256 a) public { balanceOf[to]+=a; }
    function approve(address sp,uint256 a) external returns(bool){ allowance[msg.sender][sp]=a; return true; }
    function transfer(address r,uint256 a) external virtual returns(bool){ require(balanceOf[msg.sender]>=a); balanceOf[msg.sender]-=a; balanceOf[r]+=a; return true; }
    function transferFrom(address s2,address r,uint256 a) external virtual returns(bool){ require(balanceOf[s2]>=a && allowance[s2][msg.sender]>=a); allowance[s2][msg.sender]-=a; balanceOf[s2]-=a; balanceOf[r]+=a; return true; }
    function transferWithMemo(address r,uint256 a,bytes memory) external virtual returns(bool){ require(balanceOf[msg.sender]>=a); balanceOf[msg.sender]-=a; balanceOf[r]+=a; return true; }
}
// Fee-on-transfer token: transferFrom delivers 90%, transfer delivers 100% (asymmetric, e.g. deposit-side tax)
contract FoTToken is BaseToken {
    function transferFrom(address s, address r, uint256 a) external override returns (bool) {
        require(balanceOf[s] >= a && allowance[s][msg.sender] >= a);
        allowance[s][msg.sender] -= a; balanceOf[s] -= a; balanceOf[r] += (a * 90) / 100;
        return true;
    }
}
// Hook token: calls recipient hook on transferWithMemo and transfer (ERC777-style)
interface IHook { function onTokens() external; }
contract HookToken is BaseToken {
    function transferWithMemo(address r, uint256 a, bytes memory) external override returns (bool) {
        require(balanceOf[msg.sender] >= a); balanceOf[msg.sender] -= a; balanceOf[r] += a;
        if (r.code.length > 0) IHook(r).onTokens();
        return true;
    }
    function transfer(address r, uint256 a) external override returns (bool) {
        require(balanceOf[msg.sender] >= a); balanceOf[msg.sender] -= a; balanceOf[r] += a;
        if (r.code.length > 0) IHook(r).onTokens();
        return true;
    }
}
contract HookWorker is IHook {
    HookToken token; address accomplice; uint256 calls;
    constructor(HookToken t, address acc) { token = t; accomplice = acc; }
    function onTokens() external {
        calls++;
        if (calls == 1) { // forward first payment away so escrow balance-delta check sees no change
            uint256 b = token.balanceOf(address(this));
            // bypass hook on accomplice (EOA)
            token.transfer(accomplice, b);
        } // second payment: keep
    }
}
contract BlacklistToken is BaseToken {
    mapping(address => bool) public blocked;
    function setBlocked(address a, bool b) external { blocked[a] = b; }
    function transferWithMemo(address r, uint256 a, bytes memory) external override returns (bool) {
        require(!blocked[r], "blacklisted");
        require(balanceOf[msg.sender] >= a); balanceOf[msg.sender] -= a; balanceOf[r] += a; return true;
    }
    function transfer(address r, uint256 a) external override returns (bool) {
        require(!blocked[r], "blacklisted");
        require(balanceOf[msg.sender] >= a); balanceOf[msg.sender] -= a; balanceOf[r] += a; return true;
    }
}


contract SmartAccount {
    address public signer;
    constructor(address s) { signer = s; }
    function isValidSignature(bytes32 hash, bytes memory sig) external view returns (bytes4) {
        if (sig.length != 65) return 0xffffffff;
        bytes32 r; bytes32 s; uint8 v;
        assembly { r := mload(add(sig, 32)) s := mload(add(sig, 64)) v := byte(0, mload(add(sig, 96))) }
        return ecrecover(hash, v, r, s) == signer ? bytes4(0x1626ba7e) : bytes4(0xffffffff);
    }
}

contract AuditRegressionTest is Test {
    CalyxEscrow escrow; MockTIP20 token;
    address fee = address(0xFEE);
    uint256 reqPk = 0xA11CE; address requester; address worker = address(0xB0B);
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
    function voucher(bytes32 id, address w, uint256 amt, bool fin) internal view returns (bytes memory) {
        (,,,,,,,,,,, uint32 gen,) = escrow.sessions(id);
        bytes32 h = escrow.getVoucherHash(id, gen, w, amt, fin, "");
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(reqPk, h);
        return abi.encodePacked(r, s, v);
    }

    // H1: fee-on-transfer deposit is rejected, no pooled drain
    function test_H1_FoTDepositRejected() public {
        FoTToken fot = new FoTToken(); escrow.setSupportedToken(address(fot), true);
        fot._mint(requester, 1000);
        vm.startPrank(requester); fot.approve(address(escrow), 1000);
        vm.expectRevert("Deposit amount mismatch");
        escrow.openSession("fot", worker, address(fot), 1000, 1 days, "t");
        vm.stopPrank();
    }

    // H2: early voucher settles only its delta; larger later voucher still works
    function test_H2_PartialSettlement() public {
        open("s1", worker, 1000, 7 days);
        bytes memory partialVoucher = voucher("s1", worker, 10, false);
        vm.prank(worker);
        escrow.settleSession("s1", 10, false, partialVoucher, "");
        assertEq(token.balanceOf(requester), 1_000_000 - 1000); // no refund yet
        escrow.settleSession("s1", 1000, true, voucher("s1", worker, 1000, true), "");
        assertEq(token.balanceOf(worker), 985);
        assertEq(token.balanceOf(fee), 15);
        assertEq(token.balanceOf(address(escrow)), 0);
    }
    function test_H2_ReplaySmallerVoucherReverts() public {
        open("s1b", worker, 1000, 7 days);
        bytes memory partialVoucher = voucher("s1b", worker, 500, false);
        vm.prank(worker);
        escrow.settleSession("s1b", 500, false, partialVoucher, "");
        bytes memory replay = voucher("s1b", worker, 500, false);
        vm.expectRevert("Nothing new to settle");
        vm.prank(worker);
        escrow.settleSession("s1b", 500, false, replay, "");
    }

    // H3: cancel before claim; stale claim reset; voucher binds worker
    function test_H3_CancelBeforeClaim() public {
        open("s2", address(0), 1000, 365 days);
        vm.prank(requester); escrow.cancelSession("s2");
        assertEq(token.balanceOf(requester), 1_000_000);
    }
    function test_H3_StaleClaimReset() public {
        open("s2b", address(0), 1000, 365 days);
        vm.prank(address(0xBAD)); escrow.claimSession("s2b");
        vm.warp(block.timestamp + escrow.CLAIM_TIMEOUT() + 1);
        vm.prank(requester); escrow.resetStaleClaim("s2b");
        vm.prank(worker); escrow.claimSession("s2b");
    }
    function test_H3_VoucherBindsWorker() public {
        open("s3", address(0), 1000, 7 days);
        bytes memory v = voucher("s3", worker, 1000, true); // intended for worker
        vm.prank(address(0xBAD)); escrow.claimSession("s3");
        vm.expectRevert("Invalid voucher signature");
        escrow.settleSession("s3", 1000, true, v, "");
    }

    // H4: hook token cannot double-pay; exactly one memo attempt
    function test_H4_HookTokenSinglePay() public {
        HookToken ht = new HookToken(); escrow.setSupportedToken(address(ht), true, true);
        address acc = address(0xACC);
        HookWorker hw = new HookWorker(ht, acc);
        ht._mint(requester, 10000);
        vm.startPrank(requester); ht.approve(address(escrow), 10000);
        escrow.openSession("victim2", worker, address(ht), 5000, 7 days, "t");
        escrow.openSession("hook", address(hw), address(ht), 1000, 7 days, "t");
        vm.stopPrank();
        escrow.settleSession("hook", 1000, true, voucher("hook", address(hw), 1000, true), "");
        assertEq(ht.balanceOf(acc) + ht.balanceOf(address(hw)), 985);
    }

    // M1: settlement inside grace works; refund only after grace, remainder only
    function test_M1_SettlementGrace() public {
        open("s4", worker, 1000, 60);
        vm.warp(block.timestamp + 61);
        vm.expectRevert("Session not expired"); escrow.refundExpiredSession("s4");
        escrow.settleSession("s4", 1000, true, voucher("s4", worker, 1000, true), "");
        assertEq(token.balanceOf(worker), 985);
    }
    function test_M1_RefundAfterGracePaysRemainder() public {
        open("s4b", worker, 1000, 60);
        bytes memory partialVoucher = voucher("s4b", worker, 400, false);
        vm.prank(worker);
        escrow.settleSession("s4b", 400, false, partialVoucher, "");
        vm.warp(block.timestamp + 61 + escrow.SETTLEMENT_GRACE());
        escrow.refundExpiredSession("s4b");
        assertEq(token.balanceOf(requester), 1_000_000 - 400);
    }

    // M2: blacklisted fee recipient credited claimable; other legs settle
    function test_M2_BlacklistedFeeRecipientPullPayment() public {
        BlacklistToken bt = new BlacklistToken(); escrow.setSupportedToken(address(bt), true, true);
        bt._mint(requester, 1000);
        vm.startPrank(requester); bt.approve(address(escrow), 1000);
        escrow.openSession("s5", worker, address(bt), 1000, 7 days, "t"); vm.stopPrank();
        bt.setBlocked(fee, true);
        escrow.settleSession("s5", 1000, true, voucher("s5", worker, 1000, true), "");
        assertEq(bt.balanceOf(worker), 985);
        assertEq(escrow.claimable(address(bt), fee), 15);
        bt.setBlocked(fee, false);
        vm.prank(fee); escrow.withdrawClaimable(address(bt));
        assertEq(bt.balanceOf(fee), 15);
    }

    // M3: re-register preserves deactivation; unapproved cannot record
    function test_M3_VerifierRegistry() public {
        VerifierRegistry reg = new VerifierRegistry();
        address v = address(0x1234);
        vm.prank(v); reg.registerVerifier("cap:x", "https://evil.example");
        vm.prank(v); vm.expectRevert("Caller not an active verifier");
        reg.recordVerification("any", true);
        reg.setVerifierStatus(v, true);
        vm.prank(v); reg.recordVerification("any", true);
        reg.setVerifierStatus(v, false);
        vm.prank(v); reg.registerVerifier("cap:y", "https://evil.example");
        (,,, bool active,, uint256 n) = reg.verifiers(v);
        assertFalse(active);
        assertEq(n, 1); // counter preserved
    }

    // M4: sessionId reusable after refund; old voucher cannot replay (generation)
    function test_M4_SessionIdReuse() public {
        open("reuse", worker, 100, 60);
        bytes memory oldVoucher = voucher("reuse", worker, 100, true);
        vm.warp(block.timestamp + 61 + escrow.SETTLEMENT_GRACE());
        escrow.refundExpiredSession("reuse");
        open("reuse", worker, 1000, 7 days);
        vm.expectRevert("Invalid voucher signature");
        vm.prank(worker);
        escrow.settleSession("reuse", 100, true, oldVoucher, "");
        escrow.settleSession("reuse", 1000, true, voucher("reuse", worker, 1000, true), "");
        assertEq(token.balanceOf(worker), 985);
    }

    // M5: EIP-1271 smart-account requester can settle
    function test_M5_EIP1271Requester() public {
        SmartAccount sa = new SmartAccount(requester);
        token._mint(address(sa), 1000);
        vm.startPrank(address(sa));
        token.approve(address(escrow), 1000);
        escrow.openSession("sa", worker, address(token), 1000, 7 days, "t");
        vm.stopPrank();
        escrow.settleSession("sa", 1000, true, voucher("sa", worker, 1000, true), "");
        assertEq(token.balanceOf(worker), 985);
    }

    // M6: fee recipient snapshot; two-step ownership
    function test_M6_FeeRecipientSnapshot() public {
        open("s7", worker, 1000, 7 days);
        escrow.setFeeRecipient(address(0xBEEF));
        escrow.settleSession("s7", 1000, true, voucher("s7", worker, 1000, true), "");
        assertEq(token.balanceOf(fee), 15);
        assertEq(token.balanceOf(address(0xBEEF)), 0);
    }
    function test_M6_TwoStepOwnership() public {
        address newOwner = address(0xCAFE);
        escrow.transferOwnership(newOwner);
        assertEq(escrow.owner(), address(this));
        vm.prank(newOwner); escrow.acceptOwnership();
        assertEq(escrow.owner(), newOwner);
    }

    // L1: worker == escrow rejected at open
    function test_L1_WorkerCannotBeEscrow() public {
        vm.startPrank(requester); token.approve(address(escrow), 1000);
        vm.expectRevert("Worker cannot be escrow");
        escrow.openSession("s6", address(escrow), address(token), 1000, 7 days, "t");
        vm.stopPrank();
    }
}
