// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/CalyxEscrow.sol";
import "../src/VerifierRegistry.sol";
import "./mocks/MockTIP20.sol";
import "./mocks/LegacyTestToken.sol";
import "./mocks/RevertDataToken.sol";

contract CalyxEscrowTest is Test {
    CalyxEscrow public escrow;
    VerifierRegistry public registry;
    MockTIP20 public token;

    uint256 internal requesterPrivateKey = 0xA11CE;
    uint256 internal workerPrivateKey = 0xB0B;

    address public requester;
    address public worker;
    address public feeRecipient = address(0x999);

    bytes32 public constant SESSION_ID = keccak256("SESSION_001");

    function setUp() public {
        requester = vm.addr(requesterPrivateKey);
        worker = vm.addr(workerPrivateKey);

        token = new MockTIP20();
        escrow = new CalyxEscrow(feeRecipient);
        escrow.setSupportedToken(address(token), true, true); // MockTIP20 supports memos
        registry = new VerifierRegistry();

        // Mint stablecoins to requester & approve escrow contract
        token._mint(requester, 1000 * 10**6);
        vm.prank(requester);
        token.approve(address(escrow), type(uint256).max);
    }

    function test_RejectsTokenThatIsNotAllowlisted() public {
        LegacyTestToken unsupported = new LegacyTestToken();
        unsupported.mint(requester, 100 * 10**6);
        vm.prank(requester);
        unsupported.approve(address(escrow), type(uint256).max);
        vm.expectRevert("Unsupported token");
        vm.prank(requester);
        escrow.openSession(keccak256("UNSUPPORTED"), worker, address(unsupported), 10 * 10**6, 3600, keccak256("TASK"));
    }

    function test_OpenSession() public {
        vm.prank(requester);
        bytes32 sId = escrow.openSession(
            SESSION_ID,
            worker,
            address(token),
            100 * 10**6,
            3600,
            keccak256("TASK_CODE_FIX_01")
        );

        assertEq(sId, SESSION_ID);
        assertEq(token.balanceOf(address(escrow)), 100 * 10**6);

        (
            bytes32 storedId,
            address req,
            address wrk,
            address tok,
            uint256 maxDep,
            uint256 claimed,
            ,
            CalyxEscrow.SessionState state,
            ,
            ,
            ,
            ,
        ) = escrow.sessions(SESSION_ID);

        assertEq(storedId, SESSION_ID);
        assertEq(req, requester);
        assertEq(wrk, worker);
        assertEq(tok, address(token));
        assertEq(maxDep, 100 * 10**6);
        assertEq(claimed, 0);
        assertEq(uint8(state), uint8(CalyxEscrow.SessionState.OPEN));
    }

    function test_SettleSessionWithValidVoucherSignature() public {
        // Open session for 100 tUSD
        vm.prank(requester);
        escrow.openSession(
            SESSION_ID,
            worker,
            address(token),
            100 * 10**6,
            3600,
            keccak256("TASK_CODE_FIX_01")
        );

        // Worker streams micro-vouchers, final cumulative amount = 60 tUSD
        uint256 cumulativeAmount = 60 * 10**6;

        // Compute voucher hash
        bytes memory tip20Memo = "CALYX_TASK_PASSED_VERIFIED";
        bytes32 voucherHash = escrow.getVoucherHash(SESSION_ID, 0, worker, cumulativeAmount, true, tip20Memo);

        // Requester signs voucher
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(requesterPrivateKey, voucherHash);
        bytes memory signature = abi.encodePacked(r, s, v);

        // Settle session (1.5% fee = 0.9 tUSD, net worker = 59.1 tUSD, refund requester = 40 tUSD)
        uint256 feeExpected = (60 * 10**6 * 150) / 10000; // 0.9 tUSD
        uint256 netWorkerExpected = 60 * 10**6 - feeExpected;
        uint256 refundExpected = 40 * 10**6;

        vm.prank(worker);
        escrow.settleSession(SESSION_ID, cumulativeAmount, true, signature, tip20Memo);

        assertEq(token.balanceOf(worker), netWorkerExpected);
        assertEq(token.balanceOf(feeRecipient), feeExpected);
        assertEq(token.balanceOf(requester), 900 * 10**6 + refundExpected); // 900 initial + 40 refund
        assertEq(token.balanceOf(address(escrow)), 0);
    }


    function test_OpenSessionWithoutAssignedWorkerAndAllowClaim() public {
        vm.prank(requester);
        escrow.openSession(SESSION_ID, address(0), address(token), 100 * 10**6, 3600, keccak256("OPEN_TASK"));
        vm.prank(worker);
        escrow.claimSession(SESSION_ID);
        (, , address assignedWorker, , , , , , , , , , ) = escrow.sessions(SESSION_ID);
        assertEq(assignedWorker, worker);
    }

    function test_RequesterCannotClaimOwnSession() public {
        vm.prank(requester);
        escrow.openSession(SESSION_ID, address(0), address(token), 100 * 10**6, 3600, keccak256("OPEN_TASK"));
        vm.expectRevert("Requester cannot claim");
        vm.prank(requester);
        escrow.claimSession(SESSION_ID);
    }

    function test_VoucherSignatureBindsMemo() public {
        vm.prank(requester);
        escrow.openSession(SESSION_ID, worker, address(token), 100 * 10**6, 3600, keccak256("TASK"));
        uint256 amount = 50 * 10**6;
        bytes memory signedMemo = "VERIFIED";
        bytes memory replacedMemo = "UNVERIFIED";
        bytes32 digest = escrow.getVoucherHash(SESSION_ID, 0, worker, amount, true, signedMemo);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(requesterPrivateKey, digest);
        vm.expectRevert("Invalid voucher signature");
        vm.prank(worker);
        escrow.settleSession(SESSION_ID, amount, true, abi.encodePacked(r, s, v), replacedMemo);
    }


    function test_CannotSettleBeforeWorkerIsAssigned() public {
        vm.prank(requester);
        escrow.openSession(SESSION_ID, address(0), address(token), 100 * 10**6, 3600, keccak256("OPEN_TASK"));
        bytes memory memo = "VERIFIED";
        bytes32 digest = escrow.getVoucherHash(SESSION_ID, 0, worker, 50 * 10**6, true, memo);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(requesterPrivateKey, digest);
        vm.expectRevert("Worker not assigned");
        escrow.settleSession(SESSION_ID, 50 * 10**6, true, abi.encodePacked(r, s, v), memo);
    }

    function test_FeeRateIsSnapshottedWhenSessionOpens() public {
        vm.prank(requester);
        escrow.openSession(SESSION_ID, worker, address(token), 100 * 10**6, 3600, keccak256("TASK"));
        escrow.setProtocolFeeBps(1000);

        bytes memory memo = "VERIFIED";
        uint256 amount = 60 * 10**6;
        bytes32 digest = escrow.getVoucherHash(SESSION_ID, 0, worker, amount, true, memo);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(requesterPrivateKey, digest);
        vm.prank(worker);
        escrow.settleSession(SESSION_ID, amount, true, abi.encodePacked(r, s, v), memo);

        uint256 feeAtOpen = (amount * 150) / 10000;
        assertEq(token.balanceOf(feeRecipient), feeAtOpen);
        assertEq(token.balanceOf(worker), amount - feeAtOpen);
    }


    function test_FallsBackToStandardTransferWhenMemoIsUnsupported() public {
        LegacyTestToken legacy = new LegacyTestToken();
        legacy.mint(requester, 1000 * 10**6);
        vm.prank(requester);
        legacy.approve(address(escrow), type(uint256).max);

        escrow.setSupportedToken(address(legacy), true);
        vm.prank(requester);
        escrow.openSession(SESSION_ID, worker, address(legacy), 100 * 10**6, 3600, keccak256("LEGACY_TASK"));

        bytes memory memo = "VERIFIED";
        uint256 amount = 60 * 10**6;
        bytes32 digest = escrow.getVoucherHash(SESSION_ID, 0, worker, amount, true, memo);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(requesterPrivateKey, digest);
        vm.prank(worker);
        escrow.settleSession(SESSION_ID, amount, true, abi.encodePacked(r, s, v), memo);

        uint256 fee = (amount * 150) / 10000;
        assertEq(legacy.balanceOf(worker), amount - fee);
        assertEq(legacy.balanceOf(feeRecipient), fee);
        assertEq(legacy.balanceOf(address(escrow)), 0);
    }

    function test_FallsBackWhenMemoRevertsWithData() public {
        RevertDataToken revertingToken = new RevertDataToken();
        revertingToken.mint(requester, 1000 * 10**6);
        vm.prank(requester);
        revertingToken.approve(address(escrow), type(uint256).max);

        escrow.setSupportedToken(address(revertingToken), true);
        vm.prank(requester);
        escrow.openSession(SESSION_ID, worker, address(revertingToken), 100 * 10**6, 3600, keccak256("REVERT_DATA_TASK"));

        bytes memory memo = "VERIFIED";
        uint256 amount = 60 * 10**6;
        bytes32 digest = escrow.getVoucherHash(SESSION_ID, 0, worker, amount, true, memo);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(requesterPrivateKey, digest);
        vm.prank(worker);
        escrow.settleSession(SESSION_ID, amount, true, abi.encodePacked(r, s, v), memo);

        uint256 fee = (amount * 150) / 10000;
        assertEq(revertingToken.balanceOf(worker), amount - fee);
        assertEq(revertingToken.balanceOf(feeRecipient), fee);
        assertEq(revertingToken.balanceOf(requester), 1000 * 10**6 - amount);
        assertEq(revertingToken.balanceOf(address(escrow)), 0);
    }

    function test_RefundExpiredSession() public {
        vm.prank(requester);
        escrow.openSession(
            SESSION_ID,
            worker,
            address(token),
            100 * 10**6,
            3600,
            keccak256("TASK_CODE_FIX_01")
        );

        // Warp time past expiry
        vm.warp(block.timestamp + 3601 + escrow.SETTLEMENT_GRACE());

        escrow.refundExpiredSession(SESSION_ID);

        assertEq(token.balanceOf(requester), 1000 * 10**6);
        assertEq(token.balanceOf(address(escrow)), 0);
    }

    function test_VerifierRegistryRegistration() public {
        address verifierNode = address(0x777);
        vm.prank(verifierNode);
        registry.registerVerifier("capability:code-fix-runner/v1", "https://verifier.calyx.xyz");

        (
            address vAddr,
            string memory cap,
            string memory ep,
            bool active,
            ,
            uint256 executed
        ) = registry.verifiers(verifierNode);

        assertEq(vAddr, verifierNode);
        assertEq(cap, "capability:code-fix-runner/v1");
        assertEq(ep, "https://verifier.calyx.xyz");
        assertFalse(active); // inactive until owner approves (M3)
        assertEq(executed, 0);
        registry.setVerifierStatus(verifierNode, true);

        vm.prank(verifierNode);
        registry.recordVerification(SESSION_ID, true);

        (, , , , , uint256 updatedExecuted) = registry.verifiers(verifierNode);
        assertEq(updatedExecuted, 1);
    }
}
