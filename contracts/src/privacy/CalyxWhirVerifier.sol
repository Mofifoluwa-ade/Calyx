// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./IShieldContextVerifier.sol";
import "./SparkPoseidon.sol";

/// @dev ABI of the generated, circuit-specific Keccak/WHIR openings verifier.
/// Its claim is incomplete until all three R1CS matrix evaluations are checked.
interface IWhirOpenings {
    struct Claim {
        uint256[] alpha;
        uint256[] point;
        uint256[] rlc;
        uint256 matrixTarget;
    }

    function verifyOpenings(bytes calldata proof, bytes32[] calldata publicInputs) external view returns (Claim memory);
}

/// @dev Shared arithmetic and staged records. Only the pinned implementation
/// below is intended for the local test pool.
abstract contract WhirStages is SparkPoseidon, IShieldContextVerifier {
    bytes32 public constant CIRCUIT = keccak256("spend");
    bytes32 public constant SYSTEM = keccak256("calyx-whir-evm");
    uint256 public constant MAX_CHUNK = 96 * 1024;

    function VERSION() public pure virtual returns (bytes32) {
        return keccak256("4-whir-evm-2");
    }

    function SYSTEM_VERSION() public pure virtual returns (bytes32) {
        return keccak256("2");
    }

    IWhirOpenings public immutable openings;
    bytes32 public immutable matrixHead;
    address public immutable pool;
    uint256 public immutable chain;
    uint256 public immutable scope;

    struct Record {
        bytes32 claimHash;
        bytes32 remaining;
        uint256 sum;
    }

    mapping(bytes32 => Record) public records;

    error Configuration();
    error InvalidClaim();
    error WrongChunk();
    error MatrixMismatch();

    event Opened(bytes32 indexed key, bytes32 indexed ticket, IWhirOpenings.Claim claim);
    event Advanced(bytes32 indexed key, bytes32 remaining);

    constructor(
        address paramA,
        address paramB,
        address pool_,
        address token,
        IWhirOpenings openings_,
        bytes32 expectedCodehash,
        bytes32 head
    ) SparkPoseidon(paramA, paramB) {
        if (
            pool_ == address(0) || token == address(0) || address(openings_).code.length == 0
                || address(openings_).codehash != expectedCodehash || head == bytes32(0)
        ) revert Configuration();
        pool = pool_;
        chain = block.chainid;
        openings = openings_;
        matrixHead = head;
        scope = _hash(_parameters(), [uint256(401), block.chainid, uint160(pool_), uint160(token), 0, 0, 0, 0]);
    }

    function recordKey(bytes32 ticket, bytes32[] memory fields) public pure returns (bytes32) {
        return keccak256(abi.encode(ticket, fields));
    }

    /// Anyone can pay for any stage. A ticket alone has no authority.
    function open(bytes calldata proof, bytes32[] calldata fields) external returns (bytes32 key) {
        if (fields.length != 20 || uint256(fields[12]) != scope || proof.length == 0) revert InvalidClaim();
        bytes32 ticket = keccak256(proof);
        key = recordKey(ticket, fields);
        if (records[key].claimHash != 0) return key;
        IWhirOpenings.Claim memory c = openings.verifyOpenings(proof, fields);
        if (
            c.alpha.length == 0 || c.alpha.length > 24 || c.point.length < 2 || c.point.length > 25 || c.rlc.length != 5
                || c.matrixTarget >= FIELD
        ) revert InvalidClaim();
        records[key] = Record(keccak256(abi.encode(c)), matrixHead, 0);
        emit Opened(key, ticket, c);
    }

    /// Chunks form a hash chain ending at 0. Each is a stream of records:
    /// [coefficient:32][count:2][tag:1,row:N,col:N]*count. Big-endian.
    /// Profile 2: N=3, tag A/B/C (0..2) plus 4 for witness block two.
    /// Profile 3: N=2, see the compact evaluator for tag meanings.
    /// Profile 4: dense row/column descriptors plus 3-byte entries; see
    /// Profile4WhirStages. The immutable head chain fixes every chunk.
    function advance(bytes32 key, IWhirOpenings.Claim calldata c, bytes32 next, bytes calldata chunk) external {
        Record storage r = records[key];
        if (
            r.remaining == 0 || chunk.length == 0 || chunk.length > MAX_CHUNK
                || keccak256(abi.encodePacked(next, chunk)) != r.remaining
        ) revert WrongChunk();
        if (keccak256(abi.encode(c)) != r.claimHash) revert InvalidClaim();
        uint256 total = addmod(r.sum, _evaluate(c, chunk), FIELD);
        if (next == 0 && total != c.matrixTarget) revert MatrixMismatch();
        r.sum = total;
        r.remaining = next;
        emit Advanced(key, next);
    }

    // Expand the equality polynomial in groups of at most eight coordinates.
    // The first coordinate is the most significant bit. Splitting the table
    // avoids expanding a long point to millions of entries in EVM memory.
    function _weights(uint256[] calldata point) private pure returns (uint256[] memory tables) {
        tables = new uint256[](768);
        for (uint256 i; i < 3; ++i) {
            uint256 start = i * 256;
            tables[start] = 1;
            for (uint256 b; b < 8 && i * 8 + b < point.length; ++b) {
                uint256 x = point[point.length - 1 - i * 8 - b];
                uint256 n = 1 << b;
                for (uint256 j; j < n; ++j) {
                    uint256 a = tables[start + j];
                    uint256 high = mulmod(a, x, FIELD);
                    tables[start + j + n] = high;
                    tables[start + j] = addmod(a, FIELD - high, FIELD);
                }
            }
        }
    }

    function _evaluate(IWhirOpenings.Claim calldata c, bytes calldata chunk)
        internal
        pure
        virtual
        returns (uint256 total)
    {
        uint256[] memory rows = _weights(c.alpha);
        uint256[] memory cols = _weights(c.point[1:]);
        uint256[7] memory factors;
        for (uint256 i; i < 3; ++i) {
            factors[i] = mulmod(c.rlc[i], FIELD + 1 - c.point[0], FIELD);
            factors[4 + i] = mulmod(c.rlc[i], c.point[0], FIELD);
        }
        uint256 rowBound = 1 << c.alpha.length;
        uint256 colBound = 1 << (c.point.length - 1);
        assembly ("memory-safe") {
            function weight(table, idx) -> value {
                let p := add(table, 32)
                value := mulmod(
                    mload(add(p, shl(5, and(idx, 255)))),
                    mload(add(add(p, 8192), shl(5, and(shr(8, idx), 255)))),
                    FIELD
                )
                value := mulmod(value, mload(add(add(p, 16384), shl(5, shr(16, idx)))), FIELD)
            }
            let end := add(chunk.offset, chunk.length)
            for { let p := chunk.offset } lt(p, end) {} {
                let v := calldataload(p)
                let count := shr(240, calldataload(add(p, 32)))
                p := add(p, 34)
                let groupEnd := add(p, mul(count, 7))
                if or(or(iszero(count), gt(groupEnd, end)), iszero(lt(v, FIELD))) { revert(0, 0) }
                let subtotal := 0
                for {} lt(p, groupEnd) { p := add(p, 7) } {
                    let entry := calldataload(p)
                    let tag := byte(0, entry)
                    let row := and(shr(224, entry), 0xffffff)
                    let col := and(shr(200, entry), 0xffffff)
                    if or(or(gt(tag, 6), eq(tag, 3)), or(iszero(lt(row, rowBound)), iszero(lt(col, colBound)))) {
                        revert(0, 0)
                    }
                    let term := mulmod(weight(rows, row), weight(cols, col), FIELD)
                    subtotal := addmod(subtotal, mulmod(term, mload(add(factors, shl(5, tag))), FIELD), FIELD)
                }
                total := addmod(total, mulmod(v, subtotal, FIELD), FIELD)
            }
        }
    }

    /// Ordinary spends require all funding fields to be zero. A wrapper must
    /// use verifyFundingProof with its own expected terms to register a lock.
    function verifyProof(
        bytes32 id,
        bytes32 version,
        bytes32 contextHash,
        bytes calldata ticket,
        bytes32[] calldata words
    ) external view returns (bool) {
        if (id != CIRCUIT || version != VERSION()) return false;
        bytes32[4] memory empty;
        return _verified(contextHash, ticket, words, empty);
    }

    function verifyFundingProof(
        bytes32 contextHash,
        bytes calldata ticket,
        bytes32[] calldata words,
        bytes32[4] calldata terms
    ) external view returns (bool) {
        if (terms[0] == 0 || terms[1] == 0 || terms[2] == 0) return false;
        return _verified(contextHash, ticket, words, terms);
    }

    function _verified(bytes32 contextHash, bytes calldata ticket, bytes32[] calldata words, bytes32[4] memory terms)
        private
        view
        returns (bool)
    {
        if (block.chainid != chain || msg.sender != pool || ticket.length != 32 || words.length != 12) return false;
        bytes32[] memory fields = new bytes32[](20);
        for (uint256 i; i < 12; ++i) {
            fields[i] = words[i];
        }
        uint256 hi = uint256(contextHash) >> 128;
        uint256 lo = uint128(uint256(contextHash));
        fields[12] = bytes32(scope);
        fields[13] = bytes32(hi);
        fields[14] = bytes32(lo);
        fields[15] = bytes32(
            _hash(
                _parameters(), [uint256(409), scope, hi, lo, uint256(words[1]), uint256(words[6]), uint256(words[8]), 0]
            )
        );
        for (uint256 i; i < 4; ++i) {
            fields[16 + i] = terms[i];
        }
        Record storage r = records[recordKey(bytes32(ticket), fields)];
        return r.claimHash != 0 && r.remaining == 0;
    }
}

/// @notice Experimental verifier for Calyx Spend v4, EVM profile 2.
/// The openings code hash includes its immutable transcript parameters.
/// The matrix head commits to every entry in the same compiled circuit.
/// The pool must validate envelope, roots, lock policy and nullifiers itself.
contract CalyxWhirVerifier is WhirStages {
    bytes32 public constant OPENINGS_CODEHASH = 0x17b7e5f511edcfa6bb960825a85abaef1d9b268e87eabf39d6a040ae70f19e19;
    bytes32 public constant MATRIX_HEAD = 0x65eee9bc7ec647b59dedbb9a649ce1f0aab4b27afbd74a6678a75e9e6f13f4fc;

    constructor(address paramA, address paramB, address pool_, address token, IWhirOpenings openings_)
        WhirStages(paramA, paramB, pool_, token, openings_, OPENINGS_CODEHASH, MATRIX_HEAD)
    {}
}

/// Profile 3 keeps sparse constraints. Its 59 Poseidon sections occupy
/// aligned slots. The low bits select one entry within a section; the high
/// bits select the copy. Multiplying by the sum of high-bit weights counts
/// every copy, including its own witness block selector. Constants always
/// use column zero of the first block.
abstract contract CompactWhirStages is WhirStages {
    function VERSION() public pure override returns (bytes32) {
        return keccak256("4-whir-evm-3");
    }

    function SYSTEM_VERSION() public pure override returns (bytes32) {
        return keccak256("3");
    }

    function _table(uint256[] calldata coordinates) private pure returns (uint256[] memory t) {
        t = new uint256[](1 << coordinates.length);
        t[0] = 1;
        for (uint256 i; i < coordinates.length; ++i) {
            uint256 x = coordinates[coordinates.length - i - 1];
            uint256 n = 1 << i;
            for (uint256 j; j < n; ++j) {
                uint256 high = mulmod(t[j], x, FIELD);
                t[j + n] = high;
                t[j] = addmod(t[j], FIELD - high, FIELD);
            }
        }
    }

    function _evaluate(IWhirOpenings.Claim calldata c, bytes calldata chunk)
        internal
        pure
        override
        returns (uint256 total)
    {
        if (c.alpha.length != 15 || c.point.length != 16 || c.rlc.length != 5) revert InvalidClaim();
        uint256[] memory rh = _table(c.alpha[:6]);
        uint256[] memory rl = _table(c.alpha[6:]);
        uint256[] memory ch = _table(c.point[1:8]);
        uint256[] memory cl = _table(c.point[8:]);
        // 0..5 residual A,B,C in the first and second blocks. 6..14 and
        // 15..23: two templates, six block factors plus three constants.
        uint256[24] memory factors;
        for (uint256 i; i < 3; ++i) {
            factors[i] = mulmod(c.rlc[i], FIELD + 1 - c.point[0], FIELD);
            factors[i + 3] = mulmod(c.rlc[i], c.point[0], FIELD);
        }
        for (uint256 group; group < 2; ++group) {
            uint256 diagonal;
            uint256 constantWeight;
            for (uint256 k = group == 0 ? 1 : 35; k <= (group == 0 ? 34 : 59); ++k) {
                diagonal = addmod(diagonal, mulmod(rh[k], ch[k], FIELD), FIELD);
                constantWeight = addmod(constantWeight, mulmod(rh[k], ch[0], FIELD), FIELD);
            }
            uint256 start = 6 + 9 * group;
            for (uint256 i; i < 6; ++i) {
                factors[start + i] = mulmod(factors[i], diagonal, FIELD);
            }
            for (uint256 i; i < 3; ++i) {
                factors[start + 6 + i] = mulmod(factors[i], constantWeight, FIELD);
            }
        }
        assembly ("memory-safe") {
            let end := add(chunk.offset, chunk.length)
            rh := add(rh, 32)
            rl := add(rl, 32)
            ch := add(ch, 32)
            cl := add(cl, 32)
            for { let p := chunk.offset } lt(p, end) {} {
                let v := calldataload(p)
                let count := shr(240, calldataload(add(p, 32)))
                p := add(p, 34)
                let groupEnd := add(p, mul(count, 5))
                if or(or(iszero(count), gt(groupEnd, end)), iszero(lt(v, FIELD))) { revert(0, 0) }
                let subtotal := 0
                for {} lt(p, groupEnd) { p := add(p, 5) } {
                    let entry := calldataload(p)
                    let tag := byte(0, entry)
                    let row := and(shr(232, entry), 0xffff)
                    let col := and(shr(216, entry), 0xffff)
                    if or(gt(tag, 23), or(gt(row, 32767), gt(col, 32767))) { revert(0, 0) }
                    let term :=
                        mulmod(mload(add(rl, shl(5, and(row, 511)))), mload(add(cl, shl(5, and(col, 255)))), FIELD)
                    switch lt(tag, 6)
                    case 1 {
                        let high :=
                            mulmod(mload(add(rh, shl(5, shr(9, row)))), mload(add(ch, shl(5, shr(8, col)))), FIELD)
                        term := mulmod(term, high, FIELD)
                    }
                    default {
                        if or(gt(row, 467), gt(col, 255)) { revert(0, 0) }
                    }
                    subtotal := addmod(subtotal, mulmod(term, mload(add(factors, shl(5, tag))), FIELD), FIELD)
                }
                total := addmod(total, mulmod(v, subtotal, FIELD), FIELD)
            }
        }
    }
}

/// Profile 4 replaces per-entry row/column weights with dense descriptor
/// tables and merges paired template tags. Runtime entry bounds checks are
/// omitted because every chunk is fixed by the hash chain under MATRIX_HEAD;
/// packMatrix validates every template, descriptor and entry at build time.
abstract contract Profile4WhirStages is WhirStages {
    function VERSION() public pure override returns (bytes32) {
        return keccak256("4-whir-evm-4");
    }

    function SYSTEM_VERSION() public pure override returns (bytes32) {
        return keccak256("4");
    }

    function _expand(uint256 base, uint256 dst, uint256 count, uint256 x, uint256 p) private pure {
        assembly ("memory-safe") {
            let bp := base
            let dp := dst
            let bend := add(base, shl(5, count))
            for {} lt(bp, bend) { bp := add(bp, 32) dp := add(dp, 32) } {
                let a := mload(bp)
                let high := mulmod(a, x, p)
                mstore(dp, high)
                mstore(bp, addmod(a, sub(p, high), p))
            }
        }
    }

    function _fill(uint256[] memory t, uint256 off, uint256[] calldata coordinates) private pure {
        uint256 base;
        uint256 p;
        assembly ("memory-safe") {
            p := mload(add(t, 31840))
            base := add(add(t, 32), shl(5, off))
            mstore(base, 1)
        }
        uint256 n = coordinates.length;
        for (uint256 i; i < n; ++i) {
            _expand(base, base + (1 << i) * 32, 1 << i, coordinates[n - 1 - i], p);
        }
    }

    function _evaluate(IWhirOpenings.Claim calldata c, bytes calldata chunk)
        internal
        pure
        override
        returns (uint256 total)
    {
        if (c.alpha.length != 15 || c.point.length != 16 || c.rlc.length != 5 || chunk.length < 4) {
            revert InvalidClaim();
        }
        uint256 rc;
        uint256 cc;
        assembly ("memory-safe") {
            let h := calldataload(chunk.offset)
            rc := shr(240, h)
            cc := and(shr(224, h), 0xffff)
        }
        if (rc > 4096 || cc > 4096 || chunk.length < 4 + 2 * (rc + cc)) revert InvalidClaim();
        // 0..993: tables and factor slots; 994: FIELD; 995..: dense
        // row weights (padded to 4096) followed by column weights.
        uint256[] memory t = new uint256[](995 + (rc == 0 ? 0 : 4096 + cc));
        assembly ("memory-safe") {
            mstore(add(t, 31840), FIELD)
        }
        _fill(t, 0, c.alpha[:6]);
        _fill(t, 64, c.alpha[6:]);
        _fill(t, 576, c.point[1:8]);
        _fill(t, 704, c.point[8:]);
        for (uint256 i; i < 3; ++i) {
            t[960 + i] = mulmod(c.rlc[i], FIELD + 1 - c.point[0], FIELD);
            t[963 + i] = mulmod(c.rlc[i], c.point[0], FIELD);
        }
        for (uint256 group; group < 2; ++group) {
            uint256 diagonal;
            uint256 constantWeight;
            for (uint256 k = group == 0 ? 1 : 35; k <= (group == 0 ? 34 : 59); ++k) {
                diagonal = addmod(diagonal, mulmod(t[k], t[576 + k], FIELD), FIELD);
                constantWeight = addmod(constantWeight, mulmod(t[k], t[576], FIELD), FIELD);
            }
            uint256 factorStart = 6 + 9 * group;
            for (uint256 i; i < 6; ++i) {
                t[960 + factorStart + i] = mulmod(t[960 + i], diagonal, FIELD);
            }
            for (uint256 i; i < 3; ++i) {
                t[960 + factorStart + 6 + i] = mulmod(t[960 + i], constantWeight, FIELD);
            }
        }
        t[960 + 24] = addmod(t[960 + 8], t[960 + 20], FIELD);
        t[960 + 25] = addmod(t[960 + 11], t[960 + 17], FIELD);
        t[960 + 26] = addmod(addmod(t[960 + 6], t[960 + 7], FIELD), addmod(t[960 + 18], t[960 + 19], FIELD), FIELD);
        t[960 + 27] = addmod(addmod(t[960 + 9], t[960 + 10], FIELD), addmod(t[960 + 15], t[960 + 16], FIELD), FIELD);
        t[960 + 28] = addmod(t[960 + 14], t[960 + 23], FIELD);
        t[960 + 29] = addmod(t[960 + 10], t[960 + 16], FIELD);
        t[960 + 30] = addmod(t[960 + 9], t[960 + 15], FIELD);
        t[960 + 31] = addmod(t[960 + 7], t[960 + 19], FIELD);
        t[960 + 32] = addmod(t[960 + 6], t[960 + 18], FIELD);
        t[960 + 33] = addmod(addmod(t[960 + 8], t[960 + 11], FIELD), addmod(t[960 + 17], t[960 + 20], FIELD), FIELD);
        if (rc != 0) {
            assembly ("memory-safe") {
                let cfg := add(t, 32)
                let p := mload(add(cfg, 31808))
                let dptr := add(chunk.offset, 4)
                let wp := add(cfg, 31840)
                let rend := add(wp, shl(5, rc))
                for {} lt(wp, rend) { wp := add(wp, 32) dptr := add(dptr, 2) } {
                    let r := shr(240, calldataload(dptr))
                    mstore(
                        wp,
                        mulmod(
                            mload(add(cfg, shl(5, shr(9, r)))),
                            mload(add(cfg, add(2048, shl(5, and(r, 511))))),
                            p
                        )
                    )
                }
                let cp := add(cfg, 162912)
                let cend := add(cp, shl(5, cc))
                for {} lt(cp, cend) { cp := add(cp, 32) dptr := add(dptr, 2) } {
                    let cv := shr(240, calldataload(dptr))
                    mstore(
                        cp,
                        mulmod(
                            mload(add(cfg, add(18432, shl(5, shr(8, cv))))),
                            mload(add(cfg, add(22528, shl(5, and(cv, 255))))),
                            p
                        )
                    )
                }
            }
        }
        uint256 recordOffset = 4 + 2 * (rc + cc);
        assembly ("memory-safe") {
            let cfg := add(t, 32)
            let p := mload(add(cfg, 31808))
            let end := add(chunk.offset, chunk.length)
            let ptr := add(chunk.offset, recordOffset)
            for {} lt(ptr, end) {} {
                let value := calldataload(ptr)
                let runs := byte(0, calldataload(add(ptr, 32)))
                ptr := add(ptr, 33)
                let subtotal := 0
                for { let r := 0 } lt(r, runs) { r := add(r, 1) } {
                    let h := calldataload(ptr)
                    let tag := byte(0, h)
                    let count := and(shr(232, h), 0xffff)
                    ptr := add(ptr, 3)
                    let factor := mload(add(cfg, add(30720, shl(5, tag))))
                    if lt(tag, 6) {
                        let loopEnd := add(ptr, mul(count, 3))
                        for {} lt(ptr, loopEnd) { ptr := add(ptr, 3) } {
                            let x := shr(232, calldataload(ptr))
                            let term := mulmod(
                                mload(add(cfg, add(31840, shl(5, shr(12, x))))),
                                mload(add(cfg, add(162912, shl(5, and(x, 0xfff))))),
                                p
                            )
                            subtotal := addmod(subtotal, mulmod(term, factor, p), p)
                        }
                    }
                    if iszero(lt(tag, 6)) {
                        let loopEnd := add(ptr, mul(count, 3))
                        for {} lt(ptr, loopEnd) { ptr := add(ptr, 3) } {
                            let x := shr(232, calldataload(ptr))
                            let row := shr(8, x)
                            let term := mulmod(
                                mload(add(cfg, add(2048, shl(5, row)))),
                                mload(add(cfg, add(22528, shl(5, and(x, 255))))),
                                p
                            )
                            subtotal := addmod(subtotal, mulmod(term, factor, p), p)
                        }
                    }
                }
                total := addmod(total, mulmod(value, subtotal, p), p)
            }
        }
    }
}

/// @notice Local Spend v4 verifier, profile 4. Pins bind the openings build
/// and the reviewed two-chunk dense/template matrix layout.
contract CalyxProfile4WhirVerifier is Profile4WhirStages {
    bytes32 public constant OPENINGS_CODEHASH = 0xc17ad1cb91b18c65d540872af7a9d7b1c1274389c32f4f219eb60536ef1a2e7e;
    bytes32 public constant MATRIX_HEAD = 0x8acdf786bf60950bba73b33570379e75b8ca65054fde6159a33e41b64f718dbb;

    constructor(address paramA, address paramB, address pool_, address token, IWhirOpenings openings_)
        WhirStages(paramA, paramB, pool_, token, openings_, OPENINGS_CODEHASH, MATRIX_HEAD)
    {}
}

/// @notice Local Spend v4 verifier, sparse EVM profile 3. These pins bind
/// the complete matrix layout and generated openings with its immutables.
contract CalyxCompactWhirVerifier is CompactWhirStages {
    bytes32 public constant OPENINGS_CODEHASH = 0xc17ad1cb91b18c65d540872af7a9d7b1c1274389c32f4f219eb60536ef1a2e7e;
    bytes32 public constant MATRIX_HEAD = 0x4b4100b81d4c22ea3327cc09b7bbd12155ed059611baa2693589b4cc84f0631e;

    constructor(address paramA, address paramB, address pool_, address token, IWhirOpenings openings_)
        WhirStages(paramA, paramB, pool_, token, openings_, OPENINGS_CODEHASH, MATRIX_HEAD)
    {}
}
