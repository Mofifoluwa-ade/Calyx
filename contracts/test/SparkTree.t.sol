// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/privacy/SparkTree.sol";

contract TreeHarness is SparkTree {
    constructor(address a, address b) SparkTree(a, b) {}

    function append(uint256 leaf) external {
        _append(_parameters(), leaf);
    }

    function appendPair(uint256 leftLeaf, uint256 rightLeaf) external {
        _appendPair(_parameters(), leftLeaf, rightLeaf);
    }

    function record(uint256 scope, uint256 amount, uint256 commitment, address lock, uint256 id)
        external
        returns (uint256 leaf)
    {
        bytes memory params = _parameters();
        leaf = _depositLeaf(params, scope, amount, commitment, lock, id);
        _append(params, leaf);
    }
}

/// @dev Previous loop-based hash, kept only to differential-test the optimized
/// implementation. Never deployed.
contract LegacyPoseidon is SparkPoseidon {
    constructor(address a, address b) SparkPoseidon(a, b) {}

    function _hashLegacy(bytes memory params, uint256[8] memory inputs) private pure returns (uint256 result) {
        assembly ("memory-safe") {
            function fifth(x, p) -> y {
                let x2 := mulmod(x, x, p)
                y := mulmod(x, mulmod(x2, x2, p), p)
            }
            function dense(src, dst, matrix, p) {
                for { let i := 0 } lt(i, 288) { i := add(i, 32) } {
                    let m := add(matrix, i)
                    let acc := mulmod(mload(src), mload(m), p)
                    for { let j := 32 } lt(j, 288) { j := add(j, 32) } {
                        m := add(m, 288)
                        acc := addmod(acc, mulmod(mload(add(src, j)), mload(m), p), p)
                    }
                    mstore(add(dst, i), acc)
                }
            }
            let p := FIELD
            let a := mload(0x40)
            let b := add(a, 288)
            let c := add(params, 32)
            let m := add(c, 4320)
            let pre := add(m, 2592)
            let sparse := add(pre, 2592)
            mstore(a, mload(c))
            for { let i := 0 } lt(i, 256) { i := add(i, 32) } {
                mstore(add(add(a, 32), i), addmod(mload(add(inputs, i)), mload(add(add(c, 32), i)), p))
            }
            c := add(c, 288)
            for { let r := 0 } lt(r, 8) { r := add(r, 1) } {
                for { let j := 0 } lt(j, 288) { j := add(j, 32) } {
                    let x := fifth(mload(add(a, j)), p)
                    if lt(r, 7) {
                        x := addmod(x, mload(c), p)
                        c := add(c, 32)
                    }
                    mstore(add(a, j), x)
                }
                let matrix := m
                if eq(r, 3) { matrix := pre }
                dense(a, b, matrix, p)
                let tmp := b
                b := a
                a := tmp
                if eq(r, 3) {
                    for { let k := 0 } lt(k, 63) { k := add(k, 1) } {
                        let x := addmod(fifth(mload(a), p), mload(c), p)
                        c := add(c, 32)
                        let acc := mulmod(x, mload(sparse), p)
                        for { let j := 32 } lt(j, 288) { j := add(j, 32) } {
                            let v := mload(add(a, j))
                            let s := add(sparse, j)
                            acc := addmod(acc, mulmod(v, mload(s), p), p)
                            mstore(add(a, j), addmod(v, mulmod(x, mload(add(s, 256)), p), p))
                        }
                        mstore(a, acc)
                        sparse := add(sparse, 544)
                    }
                }
            }
            result := mload(a)
        }
    }

    function poseidon8Legacy(uint256[8] memory inputs) external view returns (uint256) {
        return _hashLegacy(_parameters(), inputs);
    }
}

contract SparkTreeTest is Test {
    TreeHarness tree;
    uint256[9] v;

    function setUp() public {
        bytes memory params = vm.parseBytes(vm.trim(vm.readFile("test/fixtures/spark-t9.hex")));
        address a = address(new SparkParameters(params, 0));
        address b = address(new SparkParameters(params, 21888));
        uint256 partSize = type(SparkParameters).creationCode.length + abi.encode(params, uint256(0)).length;
        emit log_named_uint("parameter contract init bytes", partSize);
        assertLe(partSize, 49152);
        uint256 initSize = type(TreeHarness).creationCode.length + abi.encode(a, b).length;
        emit log_named_uint("init bytes", initSize);
        assertLe(initSize, 49152);
        tree = new TreeHarness(a, b);
        emit log_named_uint("runtime bytes", address(tree).code.length);
        v = abi.decode(vm.parseBytes(vm.trim(vm.readFile("test/fixtures/spark-vectors.hex"))), (uint256[9]));
    }

    function test_RejectWrongParameterOrder() public {
        bytes memory params = vm.parseBytes(vm.trim(vm.readFile("test/fixtures/spark-t9.hex")));
        address a = address(new SparkParameters(params, 0));
        address b = address(new SparkParameters(params, 21888));
        vm.expectRevert(bytes("parameters"));
        new TreeHarness(b, a);
    }

    function test_PoseidonMatchesCircomlib() public view {
        assertEq(
            tree.poseidon8([uint256(1), 2, 3, 4, 5, 6, 7, 8]),
            18604317144381847857886385684060986177838410221561136253933256952257712543953
        );
        assertEq(
            tree.poseidon8(
                [
                    uint256(401),
                    91342,
                    uint160(0x1111111111111111111111111111111111111111),
                    uint160(0x3333333333333333333333333333333333333333),
                    0,
                    0,
                    0,
                    0
                ]
            ),
            v[0]
        );
    }

    function test_OptimizedPoseidonMatchesLegacy() public {
        bytes memory params = vm.parseBytes(vm.trim(vm.readFile("test/fixtures/spark-t9.hex")));
        address a = address(new SparkParameters(params, 0));
        address b = address(new SparkParameters(params, 21888));
        LegacyPoseidon legacy = new LegacyPoseidon(a, b);
        uint256[8] memory x = [uint256(1), 2, 3, 4, 5, 6, 7, 8];
        assertEq(tree.poseidon8(x), legacy.poseidon8Legacy(x));
        for (uint256 k; k < 100; ++k) {
            for (uint256 i; i < 8; ++i) {
                x[i] = uint256(keccak256(abi.encode(k, i))) % 21888242871839275222246405745257275088548364400416034343698204186575808495617;
            }
            assertEq(tree.poseidon8(x), legacy.poseidon8Legacy(x));
        }
    }

    function test_RootAndFrontier() public {
        assertEq(tree.root(), v[3]);
        uint256 beforeGas = gasleft();
        uint256 leaf = tree.record(v[0], 100, v[1], address(0), 0);
        emit log_named_uint("first deposit leaf + path gas", beforeGas - gasleft());
        assertEq(leaf, v[2]);
        assertEq(tree.root(), 0x012895475ab5087981eb167eaf84c7910ac71f725f4ed5792e2de448a109f6b8);
        for (uint256 i = 2; i <= 5; ++i) {
            beforeGas = gasleft();
            tree.append(i);
            emit log_named_uint("additional path gas", beforeGas - gasleft());
            assertEq(tree.root(), v[3 + i]);
            assertEq(tree.nextIndex(), i);
        }
    }

    function test_PairMatchesTwoSingleInsertions() public {
        bytes memory params = vm.parseBytes(vm.trim(vm.readFile("test/fixtures/spark-t9.hex")));
        address a = address(new SparkParameters(params, 0));
        address b = address(new SparkParameters(params, 21888));
        TreeHarness sequential = new TreeHarness(a, b);
        TreeHarness paired = new TreeHarness(a, b);

        uint256 beforeGas = gasleft();
        sequential.append(11);
        sequential.append(12);
        emit log_named_uint("two single path gas", beforeGas - gasleft());

        beforeGas = gasleft();
        paired.appendPair(11, 12);
        emit log_named_uint("paired path gas", beforeGas - gasleft());

        assertEq(paired.nextIndex(), 2);
        assertEq(paired.root(), sequential.root());
        for (uint256 i = 13; i <= 24; i += 2) {
            paired.appendPair(i, i + 1);
            sequential.append(i);
            sequential.append(i + 1);
            assertEq(paired.root(), sequential.root());
        }
        assertEq(paired.nextIndex(), sequential.nextIndex());

        sequential.append(25);
        paired.append(25);
        paired.appendPair(26, 27);
        sequential.append(26);
        sequential.append(27);
        assertEq(paired.root(), sequential.root());
        assertEq(paired.nextIndex(), 17);

        // Odd alignments after single appends must also match.
        for (uint256 i = 28; i < 40; ++i) {
            paired.append(i);
            sequential.append(i);
            assertEq(paired.root(), sequential.root());
            paired.appendPair(i + 100, i + 101);
            sequential.append(i + 100);
            sequential.append(i + 101);
            assertEq(paired.root(), sequential.root());
            assertEq(paired.nextIndex(), sequential.nextIndex());
        }
    }

    function test_PairRejectsInvalidLeaves() public {
        vm.expectRevert(bytes("leaf"));
        tree.appendPair(0, 2);
        vm.expectRevert(bytes("leaf"));
        tree.appendPair(1, type(uint256).max);
        assertEq(tree.nextIndex(), 0);
    }

    function test_RejectMalformedLeaves() public {
        vm.expectRevert(bytes("leaf"));
        tree.append(0);
        vm.expectRevert(bytes("leaf"));
        tree.append(type(uint256).max);
        vm.expectRevert(bytes("field"));
        tree.record(v[0], 1, type(uint256).max, address(0), 0);
        vm.expectRevert(bytes("amount"));
        tree.record(v[0], 1 << 128, v[1], address(0), 0);
        vm.expectRevert(bytes("lock"));
        tree.record(v[0], 1, v[1], address(this), 0);
        assertEq(tree.nextIndex(), 0);
        assertEq(tree.root(), v[3]);
    }
}
