// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Versioned proof verifier interface with envelope context binding.
/// The pool passes the validated envelope context hash into verification so a
/// real verifier can include the reader, expiry, chain, pool, purpose, circuit
/// version and statement in its Fiat-Shamir transcript / verified statement.
///
/// This is a new interface rather than a change to IShieldVerifier so the
/// already-deployed pool version keeps its original ABI selector.
interface IShieldContextVerifier {
    function verifyProof(
        bytes32 circuitId,
        bytes32 circuitVersion,
        bytes32 contextHash,
        bytes calldata proof,
        bytes32[] calldata publicInputs
    ) external view returns (bool);
}
