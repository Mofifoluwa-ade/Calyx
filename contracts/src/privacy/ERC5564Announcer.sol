// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title ERC5564Announcer
 * @notice Reference ERC-5564 announcer. Canonical deployments exist at
 * 0x55649E01B5Df198D18D95b5cc5051630cfD45564 on many chains (including
 * Robinhood Chain Testnet); Calyx uses those where present and deploys this
 * only where the canonical contract is missing.
 *
 * A sender announces the stealth address it derived for a recipient, plus
 * the ephemeral public key the recipient needs to find and spend it.
 * Metadata byte 0 is the view tag (ERC-5564 scheme 1).
 */
contract ERC5564Announcer {
    event Announcement(
        uint256 indexed schemeId,
        address indexed stealthAddress,
        address indexed caller,
        bytes ephemeralPubKey,
        bytes metadata
    );

    function announce(
        uint256 schemeId,
        address stealthAddress,
        bytes memory ephemeralPubKey,
        bytes memory metadata
    ) external {
        emit Announcement(schemeId, stealthAddress, msg.sender, ephemeralPubKey, metadata);
    }
}
