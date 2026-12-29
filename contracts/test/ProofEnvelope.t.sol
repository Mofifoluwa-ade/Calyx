// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/privacy/ProofEnvelopeLib.sol";

/// @notice Cross-language context-hash vector shared with
/// packages/shield-sdk/test/proofEnvelope.test.mjs.
contract ProofEnvelopeTest is Test {
    function test_ContextHashMatchesSdkVector() public pure {
        bytes32[] memory inputs = new bytes32[](3);
        inputs[0] = bytes32(uint256(1));
        inputs[1] = bytes32(uint256(2));
        inputs[2] = bytes32(uint256(3));
        bytes32 hash = ProofEnvelopeLib.contextHash(
            0x2222222222222222222222222222222222222222,
            1_900_000_000,
            91342,
            0x1111111111111111111111111111111111111111,
            ProofEnvelopeLib.hashLabel("audit:settled-work"),
            ProofEnvelopeLib.hashLabel("spend"),
            ProofEnvelopeLib.hashLabel("1"),
            keccak256(abi.encode(inputs))
        );
        assertEq(hash, 0x45683a9f88b8f9ceba54a8648f81206f02d4ce5a4d59d251b36740c0b7ea0c5b);
    }
}
