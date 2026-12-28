// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/CalyxEscrow.sol";
import "./mocks/MockTIP20.sol";

/// @dev Token whose plain transfers to a blocked address return false, so
/// a payout leg lands in the escrow's claimable balance.
contract BlockableToken is MockTIP20 {
    mapping(address => bool) public blocked;

    function setBlocked(address account, bool value) external {
        blocked[account] = value;
    }

    function transfer(address recipient, uint256 amount) external override returns (bool) {
        if (blocked[recipient]) return false;
        require(balanceOf[msg.sender] >= amount, "Insufficient balance");
        balanceOf[msg.sender] -= amount;
        balanceOf[recipient] += amount;
        emit Transfer(msg.sender, recipient, amount);
        return true;
    }
}

/// @notice Calyx Shield Phase 1: worker actions authorized by signature and
/// submitted by a relayer, so the worker address never needs gas.
contract ShieldRelayedActionsTest is Test {
    CalyxEscrow escrow;
    BlockableToken token;

    uint256 constant REQUESTER_KEY = 0xA11CE;
    uint256 constant WORKER_KEY = 0xB0B5EC;
    uint256 constant OTHER_KEY = 0xBAD;
    address requester;
    address worker;
    address relayer = address(0x5E1A7);
    address feeRecipient = address(0x999);
    bytes32 constant SID = keccak256("shield-session");
    uint256 constant BUDGET = 100e6;

    function setUp() public {
        requester = vm.addr(REQUESTER_KEY);
        worker = vm.addr(WORKER_KEY);
        token = new BlockableToken();
        escrow = new CalyxEscrow(feeRecipient);
        escrow.setSupportedToken(address(token), true, false);
        token._mint(requester, 1000e6);
        vm.prank(requester);
        token.approve(address(escrow), type(uint256).max);
        vm.prank(requester);
        escrow.openSession(SID, address(0), address(token), BUDGET, 3600, keccak256("task"));
    }

    // ------------------------------------------------------------------ //
    // Signing helpers

    function sign(uint256 key, bytes32 structHash) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, escrow.hashTypedData(structHash));
        return abi.encodePacked(r, s, v);
    }

    function claimAuth(uint256 key, bytes32 sid, uint32 generation, address w, uint256 nonce, uint256 deadline)
        internal
        view
        returns (bytes memory)
    {
        return sign(key, keccak256(abi.encode(escrow.CLAIM_TYPEHASH(), sid, generation, w, nonce, deadline)));
    }

    function settleAuth(uint256 key, uint256 amount, bool isFinal, bytes memory memo, uint256 nonce, uint256 deadline)
        internal
        view
        returns (bytes memory)
    {
        return sign(
            key,
            keccak256(
                abi.encode(escrow.SETTLE_TYPEHASH(), SID, uint32(0), worker, amount, isFinal, keccak256(memo), nonce, deadline)
            )
        );
    }

    function voucher(uint256 amount, bool isFinal, bytes memory memo) internal view returns (bytes memory) {
        bytes32 digest = escrow.getVoucherHash(SID, 0, worker, amount, isFinal, memo);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(REQUESTER_KEY, digest);
        return abi.encodePacked(r, s, v);
    }

    function relayedClaim() internal {
        uint256 deadline = block.timestamp + 600;
        bytes memory sig = claimAuth(WORKER_KEY, SID, 0, worker, 1, deadline);
        vm.prank(relayer);
        escrow.claimSessionBySig(SID, worker, 1, deadline, sig);
    }

    // ------------------------------------------------------------------ //
    // Claim

    function test_RelayerClaimsForGaslessWorker() public {
        assertEq(worker.balance, 0);
        relayedClaim();
        (, , address assigned, , , , , , , , , , ) = escrow.sessions(SID);
        assertEq(assigned, worker);
        assertTrue(escrow.workerNonceUsed(worker, 1));
    }

    function test_ClaimNonceCannotBeReused() public {
        relayedClaim();
        uint256 deadline = block.timestamp + 600;
        bytes memory release = sign(
            WORKER_KEY, keccak256(abi.encode(escrow.RELEASE_TYPEHASH(), SID, uint32(0), worker, 2, deadline))
        );
        escrow.releaseClaimBySig(SID, 2, deadline, release);

        bytes memory sig = claimAuth(WORKER_KEY, SID, 0, worker, 1, deadline);
        vm.expectRevert("Nonce already used");
        escrow.claimSessionBySig(SID, worker, 1, deadline, sig);
    }

    function test_ClaimRejectsExpiredAuthorization() public {
        uint256 deadline = block.timestamp + 10;
        bytes memory sig = claimAuth(WORKER_KEY, SID, 0, worker, 1, deadline);
        vm.warp(deadline + 1);
        vm.expectRevert("Authorization expired");
        escrow.claimSessionBySig(SID, worker, 1, deadline, sig);
    }

    function test_ClaimRejectsSignatureFromAnotherKey() public {
        uint256 deadline = block.timestamp + 600;
        bytes memory sig = claimAuth(OTHER_KEY, SID, 0, worker, 1, deadline);
        vm.expectRevert("Invalid worker signature");
        escrow.claimSessionBySig(SID, worker, 1, deadline, sig);
    }

    function test_ClaimAuthorizationIsBoundToSession() public {
        bytes32 other = keccak256("other-session");
        vm.prank(requester);
        escrow.openSession(other, address(0), address(token), BUDGET, 3600, keccak256("task"));
        uint256 deadline = block.timestamp + 600;
        bytes memory sig = claimAuth(WORKER_KEY, SID, 0, worker, 1, deadline);
        vm.expectRevert("Invalid worker signature");
        escrow.claimSessionBySig(other, worker, 1, deadline, sig);
    }

    function test_ClaimAuthorizationIsBoundToGeneration() public {
        // Sign for generation 1 while the session is on generation 0.
        uint256 deadline = block.timestamp + 600;
        bytes memory sig = claimAuth(WORKER_KEY, SID, 1, worker, 1, deadline);
        vm.expectRevert("Invalid worker signature");
        escrow.claimSessionBySig(SID, worker, 1, deadline, sig);
    }

    function test_ClaimAuthorizationIsBoundToEscrowAndChain() public {
        CalyxEscrow second = new CalyxEscrow(feeRecipient);
        second.setSupportedToken(address(token), true, false);
        vm.prank(requester);
        token.approve(address(second), type(uint256).max);
        vm.prank(requester);
        second.openSession(SID, address(0), address(token), BUDGET, 3600, keccak256("task"));
        uint256 deadline = block.timestamp + 600;
        bytes memory sig = claimAuth(WORKER_KEY, SID, 0, worker, 1, deadline);
        vm.expectRevert("Invalid worker signature");
        second.claimSessionBySig(SID, worker, 1, deadline, sig);

        vm.chainId(block.chainid + 1);
        vm.expectRevert("Invalid worker signature");
        escrow.claimSessionBySig(SID, worker, 1, deadline, sig);
    }

    function test_RequesterCannotClaimBySig() public {
        uint256 deadline = block.timestamp + 600;
        bytes memory sig = claimAuth(REQUESTER_KEY, SID, 0, requester, 1, deadline);
        vm.expectRevert("Requester cannot claim");
        escrow.claimSessionBySig(SID, requester, 1, deadline, sig);
    }

    function test_FailedActionDoesNotBurnNonce() public {
        relayedClaim();
        // A second worker's claim fails because the session is taken; its nonce stays usable.
        address other = vm.addr(OTHER_KEY);
        uint256 deadline = block.timestamp + 600;
        bytes memory sig = claimAuth(OTHER_KEY, SID, 0, other, 7, deadline);
        vm.expectRevert("Worker already assigned");
        escrow.claimSessionBySig(SID, other, 7, deadline, sig);
        assertFalse(escrow.workerNonceUsed(other, 7));
    }

    // ------------------------------------------------------------------ //
    // Settle

    function test_RelayerSettlesPartialVoucherForWorker() public {
        relayedClaim();
        bytes memory v = voucher(40e6, false, "");
        uint256 deadline = block.timestamp + 600;
        bytes memory auth = settleAuth(WORKER_KEY, 40e6, false, "", 2, deadline);
        vm.prank(relayer);
        escrow.settleSessionBySig(SID, 40e6, false, v, "", 2, deadline, auth);
        // Credited, not pushed: the relayed worker address holds no gas.
        assertEq(token.balanceOf(worker), 0);
        assertEq(escrow.claimable(address(token), worker), 40e6 - 0.6e6);
        assertEq(token.balanceOf(relayer), 0);
    }

    function test_RelayerCannotSwapInADifferentVoucher() public {
        relayedClaim();
        // Worker authorizes cashing the 80 voucher; relayer tries a 10 final one.
        bytes memory small = voucher(10e6, true, "");
        uint256 deadline = block.timestamp + 600;
        bytes memory auth = settleAuth(WORKER_KEY, 80e6, false, "", 2, deadline);
        vm.prank(relayer);
        vm.expectRevert("Invalid worker signature");
        escrow.settleSessionBySig(SID, 10e6, true, small, "", 2, deadline, auth);
    }

    function test_SettleAuthorizationMustComeFromAssignedWorker() public {
        relayedClaim();
        bytes memory v = voucher(40e6, false, "");
        uint256 deadline = block.timestamp + 600;
        bytes memory auth = settleAuth(REQUESTER_KEY, 40e6, false, "", 2, deadline);
        vm.expectRevert("Invalid worker signature");
        escrow.settleSessionBySig(SID, 40e6, false, v, "", 2, deadline, auth);
    }

    function test_SettleBySigStillVerifiesRequesterVoucher() public {
        relayedClaim();
        bytes32 digest = escrow.getVoucherHash(SID, 0, worker, 40e6, false, "");
        (uint8 vv, bytes32 r, bytes32 s) = vm.sign(OTHER_KEY, digest);
        bytes memory forged = abi.encodePacked(r, s, vv);
        uint256 deadline = block.timestamp + 600;
        bytes memory auth = settleAuth(WORKER_KEY, 40e6, false, "", 2, deadline);
        vm.expectRevert("Invalid voucher signature");
        escrow.settleSessionBySig(SID, 40e6, false, forged, "", 2, deadline, auth);
    }

    function test_SettleBySigRequiresAssignedWorker() public {
        bytes memory v = voucher(40e6, false, "");
        uint256 deadline = block.timestamp + 600;
        bytes memory auth = settleAuth(WORKER_KEY, 40e6, false, "", 2, deadline);
        vm.expectRevert("Worker not assigned");
        escrow.settleSessionBySig(SID, 40e6, false, v, "", 2, deadline, auth);
    }

    function test_SettleAuthorizationCannotBeReplayedAfterReuse() public {
        relayedClaim();
        bytes memory v = voucher(BUDGET, true, "");
        uint256 deadline = block.timestamp + 600;
        bytes memory auth = settleAuth(WORKER_KEY, BUDGET, true, "", 2, deadline);
        escrow.settleSessionBySig(SID, BUDGET, true, v, "", 2, deadline, auth);
        vm.expectRevert("Nonce already used");
        escrow.settleSessionBySig(SID, BUDGET, true, v, "", 2, deadline, auth);
    }

    // ------------------------------------------------------------------ //
    // Release and withdraw

    function test_ReleaseBySigOnlyForAssignedWorker() public {
        relayedClaim();
        uint256 deadline = block.timestamp + 600;
        bytes memory bad = sign(
            OTHER_KEY, keccak256(abi.encode(escrow.RELEASE_TYPEHASH(), SID, uint32(0), worker, 3, deadline))
        );
        vm.expectRevert("Invalid worker signature");
        escrow.releaseClaimBySig(SID, 3, deadline, bad);

        bytes memory good = sign(
            WORKER_KEY, keccak256(abi.encode(escrow.RELEASE_TYPEHASH(), SID, uint32(0), worker, 3, deadline))
        );
        escrow.releaseClaimBySig(SID, 3, deadline, good);
        (, , address assigned, , , , , , , , , , ) = escrow.sessions(SID);
        assertEq(assigned, address(0));
    }

    function test_WithdrawClaimableBySigSendsToChosenAddress() public {
        relayedClaim();
        bytes memory v = voucher(50e6, false, "");
        uint256 deadline = block.timestamp + 600;
        escrow.settleSessionBySig(SID, 50e6, false, v, "", 2, deadline, settleAuth(WORKER_KEY, 50e6, false, "", 2, deadline));
        uint256 owed = escrow.claimable(address(token), worker);
        assertEq(owed, 50e6 - 0.75e6);

        address sweep = address(0x5EE9);
        bytes memory auth = sign(
            WORKER_KEY, keccak256(abi.encode(escrow.WITHDRAW_TYPEHASH(), address(token), worker, sweep, 4, deadline))
        );
        // Relayer cannot redirect the withdrawal.
        vm.expectRevert("Invalid worker signature");
        escrow.withdrawClaimableBySig(address(token), worker, relayer, 4, deadline, auth);

        vm.prank(relayer);
        escrow.withdrawClaimableBySig(address(token), worker, sweep, 4, deadline, auth);
        assertEq(token.balanceOf(sweep), owed);
        assertEq(escrow.claimable(address(token), worker), 0);
    }

    // ------------------------------------------------------------------ //
    // Direct paths are unchanged

    function test_DirectPathsStillWork() public {
        vm.prank(worker);
        escrow.claimSession(SID);
        bytes memory v = voucher(30e6, true, "");
        vm.prank(worker);
        escrow.settleSession(SID, 30e6, true, v, "");
        assertEq(token.balanceOf(worker), 30e6 - 0.45e6);
        assertEq(token.balanceOf(requester), 1000e6 - 30e6);
    }
}
