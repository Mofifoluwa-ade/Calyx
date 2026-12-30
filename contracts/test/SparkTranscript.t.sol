// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/privacy/ProofEnvelopeLib.sol";
import "../src/privacy/SparkTranscript.sol";

contract SparkTranscriptTest is Test {
    address constant TOKEN = 0x3333333333333333333333333333333333333333;

    // Same wire vector as packages/shield-sdk/test/spark.test.mjs.
    function test_SpendPrefixMatchesSdk() public pure {
        bytes32[] memory inputs = new bytes32[](12);
        for (uint256 i; i < inputs.length; ++i) {
            inputs[i] = bytes32(i + 1);
        }
        bytes32 context = ProofEnvelopeLib.contextHash(
            0x2222222222222222222222222222222222222222,
            1_900_000_000,
            91342,
            0x1111111111111111111111111111111111111111,
            keccak256("shield:spend"),
            keccak256("spend"),
            keccak256("4"),
            keccak256(abi.encode(inputs))
        );
        assertEq(context, 0xf760853fe238e5446af0b8c79321632b0b43003794aea12dec17efdb5d6503e9);
        bytes32 initial = SparkTranscript.spendPrefix(TOKEN, context, inputs);
        assertEq(initial, 0x1d47a2d600e126d97c935742213cf386f5e6cb6cafe1df49fd0f044e84a2b73c);
        (bytes32 state, uint256 first) = SparkTranscript.challenge(initial);
        assertEq(first, 19728162394010588805407725702635508770662224315088952037289800389066461400629);
        (, uint256 second) = SparkTranscript.challenge(state);
        assertEq(second, 9303584937560424056549957721275400620853392353144614282935684236613433176441);
    }

    function prefix(address token, bytes32[] calldata inputs) external pure returns (bytes32) {
        return SparkTranscript.spendPrefix(token, bytes32(0), inputs);
    }

    function test_StatementBounds() public {
        bytes32[] memory inputs = new bytes32[](12);
        vm.expectRevert(SparkTranscript.InvalidStatement.selector);
        this.prefix(address(0), inputs);
        vm.expectRevert(SparkTranscript.InvalidStatement.selector);
        this.prefix(TOKEN, new bytes32[](13));
        uint256 p = SparkTranscript.P;
        uint256 a = 1 << 128;
        uint256 b = 1 << 160;
        uint256[12] memory limits = [p, p, p, p, p, a, b, a, b, b, p, 1 << 24];
        for (uint256 i; i < inputs.length; ++i) {
            inputs[i] = bytes32(limits[i]);
            vm.expectRevert(SparkTranscript.InvalidStatement.selector);
            this.prefix(TOKEN, inputs);
            inputs[i] = bytes32(limits[i] - 1);
            this.prefix(TOKEN, inputs);
        }
    }
}
