// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Experimental transcript prefix only. Does not verify a proof.
/// The caller must check envelope metadata and supply its configured token.
library SparkTranscript {
    uint256 internal constant P = 21888242871839275222246405745257275088548364400416034343698204186575808495617;

    error InvalidStatement();

    function absorb(bytes32 state, bytes32 word) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked(state, hex"01", word));
    }

    function challenge(bytes32 state) internal pure returns (bytes32 next, uint256 scalar) {
        next = keccak256(abi.encodePacked(state, hex"02"));
        scalar = uint256(next) % P;
    }

    function spendPrefix(address token, bytes32 contextHash, bytes32[] memory inputs)
        internal
        pure
        returns (bytes32 state)
    {
        if (token == address(0) || inputs.length != 12) revert InvalidStatement();
        state = keccak256("CalyxSparkTranscript@1");
        state = absorb(state, keccak256("calyx-spark"));
        state = absorb(state, keccak256("1"));
        state = absorb(state, keccak256("spend"));
        state = absorb(state, keccak256("4"));
        state = absorb(state, bytes32(uint256(4)));
        state = absorb(state, bytes32(uint256(uint160(token))));
        state = absorb(state, contextHash);
        for (uint256 i; i < inputs.length; ++i) {
            uint256 value = uint256(inputs[i]);
            if (value >= P) revert InvalidStatement();
            if ((i == 5 || i == 7) && value > type(uint128).max) revert InvalidStatement();
            if ((i == 6 || i == 8 || i == 9) && value > type(uint160).max) revert InvalidStatement();
            if (i == 11 && value > type(uint24).max) revert InvalidStatement();
            state = absorb(state, inputs[i]);
        }
    }
}
