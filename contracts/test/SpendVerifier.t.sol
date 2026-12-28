// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/privacy/verifiers/SpendVerifier.sol";
import "./fixtures/SpendProofFixture.sol";

/// @notice Phase 0: the generated Groth16 verifier accepts the circuit's
/// proof and rejects any change to a public input.
contract SpendVerifierTest is Test {
    SpendVerifier verifier;

    function setUp() public {
        verifier = new SpendVerifier();
    }

    function test_AcceptsValidProof() public {
        (uint256[2] memory a, uint256[2][2] memory b, uint256[2] memory c, uint256[5] memory pub) =
            SpendProofFixture.proof();
        uint256 before = gasleft();
        bool ok = verifier.verifyProof(a, b, c, pub);
        uint256 used = before - gasleft();
        assertTrue(ok);
        emit log_named_uint("groth16 verify gas (5 public inputs)", used);
    }

    function test_RejectsEachTamperedPublicInput() public view {
        (uint256[2] memory a, uint256[2][2] memory b, uint256[2] memory c, uint256[5] memory pub) =
            SpendProofFixture.proof();
        for (uint256 i = 0; i < 5; i++) {
            uint256[5] memory changed = pub;
            changed[i] = pub[i] + 1;
            assertFalse(verifier.verifyProof(a, b, c, changed));
        }
    }

    function test_RejectsTamperedProof() public view {
        (uint256[2] memory a, uint256[2][2] memory b, uint256[2] memory c, uint256[5] memory pub) =
            SpendProofFixture.proof();
        c[0] = c[0] ^ 1;
        assertFalse(verifier.verifyProof(a, b, c, pub));
    }
}
