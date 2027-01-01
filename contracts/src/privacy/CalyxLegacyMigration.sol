// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./CalyxPasses.sol";
import "./CalyxShieldedPoolV4.sol";

/// Local v2 -> v4 redeposit after the original wallet completed a public
/// refund. Never treats a note opening or a refund event as token backing.
contract CalyxLegacyMigration {
    CalyxShieldedPool public immutable legacy;
    CalyxPasses public immutable passes;
    CalyxShieldedPoolV4 public immutable destination;
    IPassToken public immutable token;
    mapping(uint256 => bool) public migrated;
    bool private busy;
    event Migrated(uint256 indexed oldIndex, uint256 indexed newIndex, uint256 amount);

    constructor(CalyxPasses source, CalyxShieldedPoolV4 target) {
        require(block.chainid == 31337);
        passes = source;
        legacy = source.pool();
        destination = target;
        token = IPassToken(address(legacy.token()));
        require(address(token) == address(target.token()));
    }

    function redeposit(uint256 index, bool viaPass, uint256 passId, uint256 commitment, bytes calldata ciphertext)
        external
    {
        require(!busy && !migrated[index], "already migrated");
        busy = true;
        (uint256 amount, bytes32 oldCommitment, address depositor,,, bool refunded) = legacy.deposits(index);
        require(refunded && amount != 0 && amount <= type(uint128).max, "refund required");
        if (viaPass) {
            CalyxPasses.Pass memory p = passes.getPass(passId);
            require(depositor == address(passes) && p.state == CalyxPasses.PassState.Cancelled &&
                p.creator == msg.sender && p.leafIndex == index && p.commitment == oldCommitment &&
                p.amount == amount && p.token == address(token), "wrong pass");
        } else {
            require(depositor == msg.sender && passId == 0, "wrong depositor");
        }
        migrated[index] = true;
        uint256 balance = token.balanceOf(address(this));
        require(token.transferFrom(msg.sender, address(this), amount));
        require(token.balanceOf(address(this)) == balance + amount);
        require(token.approve(address(destination), amount));
        uint256 next = destination.nextIndex();
        destination.depositWithDelivery(uint128(amount), commitment, ciphertext);
        require(token.approve(address(destination), 0));
        require(token.balanceOf(address(this)) == balance && destination.nextIndex() == next + 1);
        emit Migrated(index, next, amount);
        busy = false;
    }
}
