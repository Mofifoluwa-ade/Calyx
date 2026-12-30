// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/privacy/CalyxWhirVerifier.sol";

/// Only expose the arithmetic for differential testing. No opening verifier
/// is installed; a call to open() must revert in this fixture.
contract MatrixArithmetic is WhirStages {
    constructor(address a, address b)
        WhirStages(a, b, msg.sender, address(1), IWhirOpenings(msg.sender), msg.sender.codehash, bytes32(uint256(1)))
    {}

    function evaluate(IWhirOpenings.Claim calldata c, bytes calldata chunk) external pure returns (uint256) {
        return _evaluate(c, chunk);
    }
}

contract CompactArithmetic is CompactWhirStages {
    constructor(address a, address b)
        WhirStages(a, b, msg.sender, address(1), IWhirOpenings(msg.sender), msg.sender.codehash, bytes32(uint256(1)))
    {}

    function evaluate(IWhirOpenings.Claim calldata c, bytes calldata chunk) external pure returns (uint256) {
        return _evaluate(c, chunk);
    }
}

contract Profile4Arithmetic is Profile4WhirStages {
    constructor(address a, address b)
        WhirStages(a, b, msg.sender, address(1), IWhirOpenings(msg.sender), msg.sender.codehash, bytes32(uint256(1)))
    {}

    function evaluate(IWhirOpenings.Claim calldata c, bytes calldata chunk) external pure returns (uint256) {
        return _evaluate(c, chunk);
    }
}

contract WhirMatrixTest is Test {
    uint256 constant P = 21888242871839275222246405745257275088548364400416034343698204186575808495617;
    MatrixArithmetic math;
    CompactArithmetic compact;
    Profile4Arithmetic profile4;

    function setUp() public {
        bytes memory params = vm.parseBytes(vm.trim(vm.readFile("test/fixtures/spark-t9.hex")));
        address a = address(new SparkParameters(params, 0));
        address b = address(new SparkParameters(params, 21888));
        math = new MatrixArithmetic(a, b);
        compact = new CompactArithmetic(a, b);
        profile4 = new Profile4Arithmetic(a, b);
    }

    function claim() private pure returns (IWhirOpenings.Claim memory c) {
        c.alpha = new uint256[](19);
        c.point = new uint256[](18);
        c.rlc = new uint256[](5);
        for (uint256 i; i < c.alpha.length; ++i) {
            c.alpha[i] = i + 2;
        }
        for (uint256 i; i < c.point.length; ++i) {
            c.point[i] = i + 31;
        }
        for (uint256 i; i < 5; ++i) {
            c.rlc[i] = i + 61;
        }
    }

    function weight(uint256[] memory point, uint256 index) private pure returns (uint256 value) {
        value = 1;
        for (uint256 i = point.length; i > 0; --i) {
            uint256 x = point[i - 1];
            value = mulmod(value, (index & 1) == 0 ? P + 1 - x : x, P);
            index >>= 1;
        }
    }

    function test_EveryMatrixAndWitnessBlock() public view {
        IWhirOpenings.Claim memory c = claim();
        bytes memory data;
        uint256 expected;
        for (uint256 i; i < 6; ++i) {
            uint24 row = uint24(81017 * i);
            uint24 col = uint24(20833 * i);
            uint256 coefficient = i < 3 ? 7 : P - 1;
            if (i % 3 == 0) data = abi.encodePacked(data, coefficient, uint16(3));
            data = abi.encodePacked(data, uint8(i < 3 ? i : i + 1), row, col);
            uint256 term = mulmod(weight(c.alpha, row), weight(c.point, i < 3 ? col : col + 131072), P);
            expected = addmod(expected, mulmod(term, mulmod(c.rlc[i % 3], coefficient, P), P), P);
        }
        // Direct product over each bit, also computed independently in Python.
        assertEq(expected, 21888242871839275222246405730164106230645117780755755124976048580643432431617);
        assertEq(math.evaluate(c, data), expected);
    }

    function test_RejectInvalidEntry() public {
        IWhirOpenings.Claim memory c = claim();
        bytes memory header = abi.encodePacked(uint256(7), uint16(1));
        vm.expectRevert();
        math.evaluate(c, header);
        vm.expectRevert();
        math.evaluate(c, abi.encodePacked(header, uint8(3), uint24(0), uint24(0)));
        vm.expectRevert();
        math.evaluate(c, abi.encodePacked(header, uint8(0), uint24(1 << 19), uint24(0)));
        vm.expectRevert();
        math.evaluate(c, abi.encodePacked(header, uint8(0), uint24(0), uint24(1 << 17)));
        vm.expectRevert();
        math.evaluate(c, abi.encodePacked(P, uint16(1), uint56(0)));
    }

    function test_CompactMatchesAllExpandedCopies() public view {
        IWhirOpenings.Claim memory c = claim();
        c.alpha = new uint256[](15);
        c.point = new uint256[](16);
        for (uint256 i; i < 15; ++i) {
            c.alpha[i] = uint256(keccak256(abi.encode(i))) % P;
            c.point[i] = uint256(keccak256(abi.encode(i + 15))) % P;
        }
        c.point[15] = 97;
        bytes memory data = abi.encodePacked(uint256(17), uint16(24));
        uint256 expected;
        for (uint8 tag; tag < 24; ++tag) {
            uint256 layer = tag < 6 ? tag : (tag - 6) % 9;
            uint16 row = tag < 6 ? 31111 : 467;
            uint16 col = tag < 6 ? 15876 : layer < 6 ? 231 : 0;
            data = abi.encodePacked(data, tag, row, col);
            uint256 first = tag < 6 ? 0 : tag < 15 ? 1 : 35;
            uint256 last = tag < 6 ? 0 : tag < 15 ? 34 : 59;
            for (uint256 k = first; k <= last; ++k) {
                uint256 index = layer < 6 ? col + k * 256 : 0;
                if (layer >= 3 && layer < 6) index += 32768;
                uint256 term = mulmod(weight(c.alpha, row + k * 512), weight(c.point, index), P);
                expected = addmod(expected, mulmod(term, c.rlc[layer % 3], P), P);
            }
        }
        assertEq(compact.evaluate(c, data), mulmod(expected, 17, P));
    }

    function test_CompactRejectsInvalidShapeAndTags() public {
        IWhirOpenings.Claim memory c = claim();
        bytes memory header = abi.encodePacked(uint256(17), uint16(1));
        vm.expectRevert(WhirStages.InvalidClaim.selector);
        compact.evaluate(c, header);
        c.alpha = new uint256[](15);
        c.point = new uint256[](16);
        vm.expectRevert();
        compact.evaluate(c, abi.encodePacked(header, uint8(24), uint32(0)));
        vm.expectRevert();
        compact.evaluate(c, abi.encodePacked(header, uint8(6), uint16(468), uint16(0)));
        vm.expectRevert();
        compact.evaluate(c, abi.encodePacked(header, uint8(10), uint16(0), uint16(256)));
        vm.expectRevert();
        compact.evaluate(c, abi.encodePacked(header, uint8(0), uint16(32768), uint16(0)));
    }

    function segmentWeight(uint256[] memory coords, uint256 offset, uint256 length, uint256 index)
        private
        pure
        returns (uint256 value)
    {
        value = 1;
        for (uint256 i = length; i > 0; --i) {
            uint256 x = coords[offset + i - 1];
            value = mulmod(value, (index & 1) == 0 ? P + 1 - x : x, P);
            index >>= 1;
        }
    }

    function test_Profile4DenseAndTemplateEncoding() public view {
        IWhirOpenings.Claim memory c = claim();
        c.alpha = new uint256[](15);
        c.point = new uint256[](16);
        for (uint256 i; i < 15; ++i) {
            c.alpha[i] = uint256(keccak256(abi.encode(i))) % P;
            c.point[i] = uint256(keccak256(abi.encode(i + 15))) % P;
        }
        c.point[15] = 97;
        // Header: rc=2 rows [5,300], cc=2 cols [7,200]. One record has a
        // dense residual tag 0 at (300,7) and a merged template tag 24 at
        // local (2,3), whose two original tags are 8 and 20.
        bytes memory data = abi.encodePacked(uint16(2), uint16(2), uint16(5), uint16(300), uint16(7), uint16(200));
        data = abi.encodePacked(
            data, uint256(17), uint8(2), uint8(0), uint16(1), bytes3(uint24((1 << 12) | 0)), uint8(24), uint16(1),
            bytes3(uint24((2 << 8) | 3))
        );
        uint256 diagonal0;
        uint256 diagonal1;
        for (uint256 k = 1; k <= 59; ++k) {
            uint256 rh = segmentWeight(c.alpha, 0, 6, k);
            uint256 ch = segmentWeight(c.point, 1, 7, k);
            if (k <= 34) diagonal0 = addmod(diagonal0, mulmod(rh, ch, P), P);
            else diagonal1 = addmod(diagonal1, mulmod(rh, ch, P), P);
        }
        uint256 l = P + 1 - c.point[0];
        uint256 factor0 = mulmod(c.rlc[0], l, P);
        uint256 factor24 =
            addmod(mulmod(mulmod(c.rlc[2], l, P), diagonal0, P), mulmod(mulmod(c.rlc[2], c.point[0], P), diagonal1, P), P);
        uint256 residualTerm = mulmod(
            mulmod(
                mulmod(segmentWeight(c.alpha, 0, 6, 300 >> 9), segmentWeight(c.alpha, 6, 9, 300 & 511), P),
                mulmod(segmentWeight(c.point, 1, 7, 0), segmentWeight(c.point, 8, 8, 7), P),
                P
            ),
            factor0,
            P
        );
        uint256 templateTerm = mulmod(
            mulmod(segmentWeight(c.alpha, 6, 9, 2), segmentWeight(c.point, 8, 8, 3), P), factor24, P
        );
        uint256 expected = mulmod(17, addmod(residualTerm, templateTerm, P), P);
        assertEq(profile4.evaluate(c, data), expected);
    }

    function test_Profile4RejectsMalformedHeader() public {
        IWhirOpenings.Claim memory c = claim();
        c.alpha = new uint256[](15);
        c.point = new uint256[](16);
        c.rlc = new uint256[](5);
        for (uint256 i; i < 15; ++i) c.alpha[i] = uint256(keccak256(abi.encode(i))) % P;
        for (uint256 i; i < 16; ++i) c.point[i] = uint256(keccak256(abi.encode(i + 15))) % P;
        c.point[15] = 97;
        vm.expectRevert(WhirStages.InvalidClaim.selector);
        profile4.evaluate(c, new bytes(3));
        vm.expectRevert(WhirStages.InvalidClaim.selector);
        profile4.evaluate(c, abi.encodePacked(uint16(4097), uint16(0)));
        vm.expectRevert(WhirStages.InvalidClaim.selector);
        profile4.evaluate(c, abi.encodePacked(uint16(1), uint16(0)));
    }

    function test_UnopenedTicketCannotVerify() public view {
        assertFalse(math.verifyProof(math.CIRCUIT(), math.VERSION(), 0, new bytes(32), new bytes32[](12)));
    }

    function test_RejectUnpinnedOpeningsCode() public {
        bytes memory params = vm.parseBytes(vm.trim(vm.readFile("test/fixtures/spark-t9.hex")));
        address a = address(new SparkParameters(params, 0));
        address b = address(new SparkParameters(params, 21888));
        vm.expectRevert(WhirStages.Configuration.selector);
        new CalyxWhirVerifier(a, b, address(this), address(1), IWhirOpenings(address(math)));
    }
}
