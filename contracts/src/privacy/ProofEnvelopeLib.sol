// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title ProofEnvelopeLib
 * @notice Versioned proof envelope and context binding for Calyx Shield.
 * Mirrors packages/shield-sdk/src/proofEnvelope.ts. Both suites assert the
 * same fixed context-hash vector, so a client and the pool can never disagree
 * about what a proof is bound to.
 */
library ProofEnvelopeLib {
    uint32 internal constant ENVELOPE_VERSION = 1;
    bytes32 internal constant CONTEXT_DOMAIN = keccak256("CalyxProofContext@1");

    struct ProofEnvelope {
        uint32 envelopeVersion;
        bytes32 proofSystemId;
        bytes32 proofSystemVersion;
        bytes32 circuitId;
        bytes32 circuitVersion;
        uint256 chainId;
        address pool;
        address reader;
        uint64 expiry;
        string purpose;
        bytes32 contextHash;
        uint32 noteVersion;
        bytes32[] publicInputs;
        bytes proof;
    }

    error UnsupportedEnvelopeVersion(uint32 version);
    error WrongChain(uint256 expected, uint256 actual);
    error WrongPool(address expected, address actual);
    error ZeroField(string field);
    error ProofExpired(uint64 expiry);
    error EmptyProof();
    error EmptyPublicInputs();
    error ContextMismatch(bytes32 expected, bytes32 actual);

    function hashLabel(string memory label) internal pure returns (bytes32) {
        return keccak256(bytes(label));
    }

    function statementHash(bytes32[] calldata publicInputs) internal pure returns (bytes32) {
        return keccak256(abi.encode(publicInputs));
    }

    function contextHash(
        address reader,
        uint64 expiry,
        uint256 chainId,
        address pool,
        bytes32 purposeHash,
        bytes32 circuitIdHash,
        bytes32 circuitVersionHash,
        bytes32 statement
    ) internal pure returns (bytes32) {
        return keccak256(
            abi.encode(
                CONTEXT_DOMAIN,
                reader,
                expiry,
                chainId,
                pool,
                purposeHash,
                circuitIdHash,
                circuitVersionHash,
                statement
            )
        );
    }

    /// @notice Validates an envelope against this chain and pool and checks
    /// that its context hash binds reader, expiry, chain, pool, purpose,
    /// circuit id/version and public inputs.
    function validateEnvelope(ProofEnvelope calldata envelope, address expectedPool) internal view {
        if (envelope.envelopeVersion != ENVELOPE_VERSION) {
            revert UnsupportedEnvelopeVersion(envelope.envelopeVersion);
        }
        if (envelope.chainId != block.chainid) revert WrongChain(block.chainid, envelope.chainId);
        if (envelope.pool != expectedPool) revert WrongPool(expectedPool, envelope.pool);
        if (envelope.proofSystemId == bytes32(0)) revert ZeroField("proofSystemId");
        if (envelope.proofSystemVersion == bytes32(0)) revert ZeroField("proofSystemVersion");
        if (envelope.circuitId == bytes32(0)) revert ZeroField("circuitId");
        if (envelope.circuitVersion == bytes32(0)) revert ZeroField("circuitVersion");
        if (envelope.reader == address(0)) revert ZeroField("reader");
        if (envelope.proof.length == 0) revert EmptyProof();
        if (envelope.publicInputs.length == 0) revert EmptyPublicInputs();
        if (envelope.expiry < block.timestamp) revert ProofExpired(envelope.expiry);

        bytes32 expected = contextHash(
            envelope.reader,
            envelope.expiry,
            envelope.chainId,
            envelope.pool,
            hashLabel(envelope.purpose),
            envelope.circuitId,
            envelope.circuitVersion,
            statementHash(envelope.publicInputs)
        );
        if (expected != envelope.contextHash) revert ContextMismatch(expected, envelope.contextHash);
    }
}
