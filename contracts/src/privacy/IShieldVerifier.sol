// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Versioned proof verifier interface. The pool selects a verifier by
/// (circuitId, circuitVersion), so a dev Groth16 verifier can later be
/// replaced by a transparent hash-based verifier without changing the pool.
interface IShieldVerifier {
    function verifyProof(
        bytes32 circuitId,
        bytes32 circuitVersion,
        bytes calldata proof,
        bytes32[] calldata publicInputs
    ) external view returns (bool);
}
