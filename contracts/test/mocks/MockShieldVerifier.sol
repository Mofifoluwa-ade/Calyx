// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "../../src/privacy/IShieldVerifier.sol";

/// @notice Test-only verifier stand-in. Never deploy on a live network.
contract MockShieldVerifier is IShieldVerifier {
    bool public shouldVerify = true;

    function setShouldVerify(bool value) external {
        shouldVerify = value;
    }

    function verifyProof(
        bytes32,
        bytes32,
        bytes calldata proof,
        bytes32[] calldata publicInputs
    ) external view returns (bool) {
        return shouldVerify && proof.length > 0 && publicInputs.length > 0;
    }
}
