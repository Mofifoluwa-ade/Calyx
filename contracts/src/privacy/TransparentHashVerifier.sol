// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./IShieldVerifier.sol";

/**
 * @title TransparentHashVerifier
 * @notice Transparent hash-based proof spike: a ZKBoo (MPC-in-the-head)
 * verifier for the fixed `calyx-zkboo-demo` version 1 arithmetic circuit, using
 * Keccak-256 view commitments and Fiat-Shamir. No trusted setup and no
 * pairing or discrete-log assumptions.
 *
 * This is NOT the Spend circuit and must not be registered as a Spend
 * verifier. It proves knowledge of two private field inputs to:
 *   w2 = w0 * w1
 *   w3 = w0 + w1
 *   w4 = w2 * w0
 *   w5 = w4 + w3
 * with public inputs [w2, w3, w5]. It validates the hash-based proof,
 * transcript-binding and on-chain verifier seam, and gives a gas/size
 * baseline for the production proof-system decision.
 *
 * Proof format (flat bytes, 32 bytes per word, 26 words per repetition):
 *   [9 output shares (party-major, 3 outputs x 3 parties),
 *    3 view commitments,
 *    seed_e, seed_{e+1},
 *    6 wire values of view e,
 *    6 wire values of view e+1]
 * Challenge e is derived by Fiat-Shamir from the circuit id/version, public
 * inputs, repetition index, output shares and commitments. At least 137
 * repetitions are required: (2/3)^137 < 2^-80.
 *
 * Mirrors packages/shield-sdk/src/zkboo.ts. Both test suites share a fixed
 * proof fixture.
 */
contract TransparentHashVerifier is IShieldVerifier {
    uint256 internal constant P =
        21888242871839275222246405745257275088548364400416034343698204186575808495617;
    bytes32 internal constant CIRCUIT_ID = keccak256("calyx-zkboo-demo");
    bytes32 internal constant CIRCUIT_VERSION = keccak256("1");
    bytes32 internal constant FS_DOMAIN = keccak256("CalyxZKBooFS@1");
    bytes32 internal constant COMMIT_DOMAIN = keccak256("CalyxZKBooCommit@1");
    bytes32 internal constant RAND_DOMAIN = keccak256("CalyxZKBooRand@1");

    uint256 internal constant MIN_REPETITIONS = 137;
    uint256 internal constant WORDS_PER_REPETITION = 26;
    uint256 internal constant OUTPUT_COUNT = 3;
    uint256 internal constant WIRE_COUNT = 6;

    function verifyProof(
        bytes32 circuitId,
        bytes32 circuitVersion,
        bytes calldata proof,
        bytes32[] calldata publicInputs
    ) external view returns (bool) {
        if (circuitId != CIRCUIT_ID || circuitVersion != CIRCUIT_VERSION) return false;
        if (publicInputs.length != OUTPUT_COUNT) return false;
        if (proof.length % 32 != 0) return false;

        uint256 wordCount = proof.length / 32;
        if (wordCount % WORDS_PER_REPETITION != 0) return false;
        uint256 repetitions = wordCount / WORDS_PER_REPETITION;
        if (repetitions < MIN_REPETITIONS) return false;

        uint256[3] memory publicValues;
        for (uint256 j = 0; j < OUTPUT_COUNT; j++) {
            publicValues[j] = uint256(publicInputs[j]);
            if (publicValues[j] >= P) return false;
        }
        bytes32 statementHash = keccak256(abi.encode(publicInputs));

        uint256 offset = 0;
        for (uint256 rep = 0; rep < repetitions; rep++) {
            uint256[9] memory ys;
            for (uint256 i = 0; i < 9; i++) {
                ys[i] = _word(proof, offset + i);
                if (ys[i] >= P) return false;
            }
            bytes32[3] memory commitments;
            for (uint256 i = 0; i < 3; i++) {
                commitments[i] = bytes32(_word(proof, offset + 9 + i));
            }

            uint256 e = uint256(
                keccak256(
                    abi.encodePacked(
                        FS_DOMAIN,
                        circuitId,
                        circuitVersion,
                        statementHash,
                        rep,
                        ys[0],
                        ys[1],
                        ys[2],
                        ys[3],
                        ys[4],
                        ys[5],
                        ys[6],
                        ys[7],
                        ys[8],
                        commitments[0],
                        commitments[1],
                        commitments[2]
                    )
                )
            ) % 3;
            uint256 e1 = e == 2 ? 0 : e + 1;

            bytes32 seedE = bytes32(_word(proof, offset + 12));
            bytes32 seedE1 = bytes32(_word(proof, offset + 13));
            uint256[6] memory viewE;
            uint256[6] memory viewE1;
            for (uint256 i = 0; i < WIRE_COUNT; i++) {
                viewE[i] = _word(proof, offset + 14 + i);
                viewE1[i] = _word(proof, offset + 14 + WIRE_COUNT + i);
                if (viewE[i] >= P || viewE1[i] >= P) return false;
            }

            if (_commit(e, seedE, viewE) != commitments[e]) return false;
            if (_commit(e1, seedE1, viewE1) != commitments[e1]) return false;

            for (uint256 j = 0; j < OUTPUT_COUNT; j++) {
                uint256 sum = addmod(
                    addmod(ys[j], ys[OUTPUT_COUNT + j], P),
                    ys[2 * OUTPUT_COUNT + j],
                    P
                );
                if (sum != publicValues[j]) return false;
                uint256 outWire = j == 0 ? 2 : (j == 1 ? 3 : 5);
                if (ys[e * OUTPUT_COUNT + j] != viewE[outWire]) return false;
                if (ys[e1 * OUTPUT_COUNT + j] != viewE1[outWire]) return false;
            }

            // Gate checks for view e only; view e+1 is the neighbour.
            // Gate 0: w2 = w0 * w1 (mul)
            if (viewE[2] != _mulGate(viewE[0], viewE[1], viewE1[0], viewE1[1], seedE, seedE1, 0)) {
                return false;
            }
            // Gate 1: w3 = w0 + w1 (add)
            if (viewE[3] != addmod(viewE[0], viewE[1], P)) return false;
            // Gate 2: w4 = w2 * w0 (mul)
            if (viewE[4] != _mulGate(viewE[2], viewE[0], viewE1[2], viewE1[0], seedE, seedE1, 2)) {
                return false;
            }
            // Gate 3: w5 = w4 + w3 (add)
            if (viewE[5] != addmod(viewE[4], viewE[3], P)) return false;

            offset += WORDS_PER_REPETITION;
        }
        return true;
    }

    function _word(bytes calldata proof, uint256 index) internal pure returns (uint256 value) {
        assembly ("memory-safe") {
            value := calldataload(add(proof.offset, shl(5, index)))
        }
    }

    function _mask(bytes32 seed, uint256 gateIndex) internal pure returns (uint256) {
        return uint256(keccak256(abi.encodePacked(RAND_DOMAIN, seed, gateIndex))) % P;
    }

    function _commit(uint256 party, bytes32 seed, uint256[6] memory wires) internal pure returns (bytes32) {
        return
            keccak256(
                abi.encodePacked(
                    COMMIT_DOMAIN,
                    party,
                    seed,
                    wires[0],
                    wires[1],
                    wires[2],
                    wires[3],
                    wires[4],
                    wires[5]
                )
            );
    }

    function _mulGate(
        uint256 aE,
        uint256 bE,
        uint256 aE1,
        uint256 bE1,
        bytes32 seedE,
        bytes32 seedE1,
        uint256 gateIndex
    ) internal pure returns (uint256) {
        uint256 term = addmod(
            addmod(mulmod(aE, bE, P), mulmod(aE1, bE, P), P),
            mulmod(aE, bE1, P),
            P
        );
        uint256 maskHere = _mask(seedE, gateIndex);
        uint256 maskNext = _mask(seedE1, gateIndex);
        return submod(addmod(term, maskHere, P), maskNext);
    }

    function submod(uint256 a, uint256 b, uint256 m) internal pure returns (uint256) {
        return a >= b ? a - b : m - (b - a);
    }

    function submod(uint256 a, uint256 b) internal pure returns (uint256) {
        return submod(a, b, P);
    }
}
