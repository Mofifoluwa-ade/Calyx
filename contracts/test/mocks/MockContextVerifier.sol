// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "../../src/privacy/IShieldContextVerifier.sol";

/// @notice Test-only context-aware verifier stand-in. Never deploy on a live
/// network. When expectedContextHash is set, it accepts only a matching
/// envelope context hash, which lets tests assert that the pool forwards the
/// validated context hash into verification.
contract MockContextVerifier is IShieldContextVerifier {
    bool public shouldVerify = true;
    bytes32 public expectedContextHash;

    function setShouldVerify(bool value) external {
        shouldVerify = value;
    }

    function setExpectedContextHash(bytes32 value) external {
        expectedContextHash = value;
    }

    function verifyProof(
        bytes32,
        bytes32,
        bytes32 contextHash,
        bytes calldata proof,
        bytes32[] calldata publicInputs
    ) external view returns (bool) {
        if (!shouldVerify || proof.length == 0 || publicInputs.length == 0) return false;
        return expectedContextHash == bytes32(0) || contextHash == expectedContextHash;
    }
}
