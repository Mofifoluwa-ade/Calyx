// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @dev Immutable parameter storage. Each half is below the EIP-170 limit.
contract SparkParameters {
    constructor(bytes memory data, uint256 offset) {
        require(data.length == 43776 && (offset == 0 || offset == 21888));
        assembly ("memory-safe") {
            let start := add(add(data, 31), offset)
            mstore8(start, 0) // STOP; exclude the prefix when reading.
            return(start, 21889)
        }
    }
}

/// @notice Local Poseidon(8) prototype. Only public data (leaves, branches)
/// belongs here. Keep note openings and spending keys on the client.
contract SparkPoseidon {
    address private immutable first;
    address private immutable second;
    uint256 internal constant FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617;

    constructor(address a, address b) {
        require(a.code.length == 21889 && b.code.length == 21889, "parameter size");
        first = a;
        second = b;
        bytes memory params = _parameters();
        bool ok;
        assembly ("memory-safe") {
            ok := eq(keccak256(add(params, 32), 43776), 0x4d20a0264ea02f38ec4cc1caa8f7cf590491ad30a591c15d059205fd36f9e984)
        }
        require(ok, "parameters");
    }

    /// @dev Load once per tree operation; the hash only reads these words.
    /// The 32-byte field modulus is appended after the 43,776 parameter bytes
    /// so the hot hash loop reads it from memory instead of rematerializing
    /// the constant through repeated CODECOPY sequences under via-IR.
    function _parameters() internal view returns (bytes memory params) {
        params = new bytes(43808);
        address a = first;
        address b = second;
        assembly ("memory-safe") {
            extcodecopy(a, add(params, 32), 1, 21888)
            extcodecopy(b, add(params, 21920), 1, 21888)
            mstore(add(params, 43808), FIELD)
        }
    }

    /// @dev circomlibjs 0.1.7 optimized layout: C[135], M[81], P[81], S[1071].
    /// The caller provides canonical inputs. The temporary state uses two
    /// 9-word buffers above the free memory pointer; neither escapes this call.
    /// Full-round matrices and the sparse partial-round matrix are unrolled
    /// into direct memory terms. Outputs are identical to the prior loop form.
    function _hash(bytes memory params, uint256[8] memory inputs) internal pure returns (uint256 result) {
        assembly ("memory-safe") {
            let p := mload(add(params, 43808))
            let a := mload(0x40)
            let b := add(a, 288)
            let c := add(params, 32)
            let m := add(c, 4320)
            let pre := add(m, 2592)
            let sparseBase := add(pre, 2592)
            mstore(a, mload(c))
            for { let i := 0 } lt(i, 256) { i := add(i, 32) } {
                mstore(add(add(a, 32), i), addmod(mload(add(inputs, i)), mload(add(add(c, 32), i)), p))
            }
            c := add(c, 288)
            // First four full rounds.
            for { let r := 0 } lt(r, 4) { r := add(r, 1) } {
                for { let j := 0 } lt(j, 288) { j := add(j, 32) } {
                    let x := mload(add(a, j))
                    let q := mulmod(x, x, p)
                    x := mulmod(x, mulmod(q, q, p), p)
                    x := addmod(x, mload(c), p)
                    c := add(c, 32)
                    mstore(add(a, j), x)
                }
                let matrix := m
                if eq(r, 3) { matrix := pre }
                    mstore(add(b, 0), addmod(addmod(addmod(addmod(addmod(addmod(addmod(addmod(mulmod(mload(a), mload(add(matrix, 0)), p), mulmod(mload(add(a, 32)), mload(add(matrix, 288)), p), p), mulmod(mload(add(a, 64)), mload(add(matrix, 576)), p), p), mulmod(mload(add(a, 96)), mload(add(matrix, 864)), p), p), mulmod(mload(add(a, 128)), mload(add(matrix, 1152)), p), p), mulmod(mload(add(a, 160)), mload(add(matrix, 1440)), p), p), mulmod(mload(add(a, 192)), mload(add(matrix, 1728)), p), p), mulmod(mload(add(a, 224)), mload(add(matrix, 2016)), p), p), mulmod(mload(add(a, 256)), mload(add(matrix, 2304)), p), p))
                    mstore(add(b, 32), addmod(addmod(addmod(addmod(addmod(addmod(addmod(addmod(mulmod(mload(a), mload(add(matrix, 32)), p), mulmod(mload(add(a, 32)), mload(add(matrix, 320)), p), p), mulmod(mload(add(a, 64)), mload(add(matrix, 608)), p), p), mulmod(mload(add(a, 96)), mload(add(matrix, 896)), p), p), mulmod(mload(add(a, 128)), mload(add(matrix, 1184)), p), p), mulmod(mload(add(a, 160)), mload(add(matrix, 1472)), p), p), mulmod(mload(add(a, 192)), mload(add(matrix, 1760)), p), p), mulmod(mload(add(a, 224)), mload(add(matrix, 2048)), p), p), mulmod(mload(add(a, 256)), mload(add(matrix, 2336)), p), p))
                    mstore(add(b, 64), addmod(addmod(addmod(addmod(addmod(addmod(addmod(addmod(mulmod(mload(a), mload(add(matrix, 64)), p), mulmod(mload(add(a, 32)), mload(add(matrix, 352)), p), p), mulmod(mload(add(a, 64)), mload(add(matrix, 640)), p), p), mulmod(mload(add(a, 96)), mload(add(matrix, 928)), p), p), mulmod(mload(add(a, 128)), mload(add(matrix, 1216)), p), p), mulmod(mload(add(a, 160)), mload(add(matrix, 1504)), p), p), mulmod(mload(add(a, 192)), mload(add(matrix, 1792)), p), p), mulmod(mload(add(a, 224)), mload(add(matrix, 2080)), p), p), mulmod(mload(add(a, 256)), mload(add(matrix, 2368)), p), p))
                    mstore(add(b, 96), addmod(addmod(addmod(addmod(addmod(addmod(addmod(addmod(mulmod(mload(a), mload(add(matrix, 96)), p), mulmod(mload(add(a, 32)), mload(add(matrix, 384)), p), p), mulmod(mload(add(a, 64)), mload(add(matrix, 672)), p), p), mulmod(mload(add(a, 96)), mload(add(matrix, 960)), p), p), mulmod(mload(add(a, 128)), mload(add(matrix, 1248)), p), p), mulmod(mload(add(a, 160)), mload(add(matrix, 1536)), p), p), mulmod(mload(add(a, 192)), mload(add(matrix, 1824)), p), p), mulmod(mload(add(a, 224)), mload(add(matrix, 2112)), p), p), mulmod(mload(add(a, 256)), mload(add(matrix, 2400)), p), p))
                    mstore(add(b, 128), addmod(addmod(addmod(addmod(addmod(addmod(addmod(addmod(mulmod(mload(a), mload(add(matrix, 128)), p), mulmod(mload(add(a, 32)), mload(add(matrix, 416)), p), p), mulmod(mload(add(a, 64)), mload(add(matrix, 704)), p), p), mulmod(mload(add(a, 96)), mload(add(matrix, 992)), p), p), mulmod(mload(add(a, 128)), mload(add(matrix, 1280)), p), p), mulmod(mload(add(a, 160)), mload(add(matrix, 1568)), p), p), mulmod(mload(add(a, 192)), mload(add(matrix, 1856)), p), p), mulmod(mload(add(a, 224)), mload(add(matrix, 2144)), p), p), mulmod(mload(add(a, 256)), mload(add(matrix, 2432)), p), p))
                    mstore(add(b, 160), addmod(addmod(addmod(addmod(addmod(addmod(addmod(addmod(mulmod(mload(a), mload(add(matrix, 160)), p), mulmod(mload(add(a, 32)), mload(add(matrix, 448)), p), p), mulmod(mload(add(a, 64)), mload(add(matrix, 736)), p), p), mulmod(mload(add(a, 96)), mload(add(matrix, 1024)), p), p), mulmod(mload(add(a, 128)), mload(add(matrix, 1312)), p), p), mulmod(mload(add(a, 160)), mload(add(matrix, 1600)), p), p), mulmod(mload(add(a, 192)), mload(add(matrix, 1888)), p), p), mulmod(mload(add(a, 224)), mload(add(matrix, 2176)), p), p), mulmod(mload(add(a, 256)), mload(add(matrix, 2464)), p), p))
                    mstore(add(b, 192), addmod(addmod(addmod(addmod(addmod(addmod(addmod(addmod(mulmod(mload(a), mload(add(matrix, 192)), p), mulmod(mload(add(a, 32)), mload(add(matrix, 480)), p), p), mulmod(mload(add(a, 64)), mload(add(matrix, 768)), p), p), mulmod(mload(add(a, 96)), mload(add(matrix, 1056)), p), p), mulmod(mload(add(a, 128)), mload(add(matrix, 1344)), p), p), mulmod(mload(add(a, 160)), mload(add(matrix, 1632)), p), p), mulmod(mload(add(a, 192)), mload(add(matrix, 1920)), p), p), mulmod(mload(add(a, 224)), mload(add(matrix, 2208)), p), p), mulmod(mload(add(a, 256)), mload(add(matrix, 2496)), p), p))
                    mstore(add(b, 224), addmod(addmod(addmod(addmod(addmod(addmod(addmod(addmod(mulmod(mload(a), mload(add(matrix, 224)), p), mulmod(mload(add(a, 32)), mload(add(matrix, 512)), p), p), mulmod(mload(add(a, 64)), mload(add(matrix, 800)), p), p), mulmod(mload(add(a, 96)), mload(add(matrix, 1088)), p), p), mulmod(mload(add(a, 128)), mload(add(matrix, 1376)), p), p), mulmod(mload(add(a, 160)), mload(add(matrix, 1664)), p), p), mulmod(mload(add(a, 192)), mload(add(matrix, 1952)), p), p), mulmod(mload(add(a, 224)), mload(add(matrix, 2240)), p), p), mulmod(mload(add(a, 256)), mload(add(matrix, 2528)), p), p))
                    mstore(add(b, 256), addmod(addmod(addmod(addmod(addmod(addmod(addmod(addmod(mulmod(mload(a), mload(add(matrix, 256)), p), mulmod(mload(add(a, 32)), mload(add(matrix, 544)), p), p), mulmod(mload(add(a, 64)), mload(add(matrix, 832)), p), p), mulmod(mload(add(a, 96)), mload(add(matrix, 1120)), p), p), mulmod(mload(add(a, 128)), mload(add(matrix, 1408)), p), p), mulmod(mload(add(a, 160)), mload(add(matrix, 1696)), p), p), mulmod(mload(add(a, 192)), mload(add(matrix, 1984)), p), p), mulmod(mload(add(a, 224)), mload(add(matrix, 2272)), p), p), mulmod(mload(add(a, 256)), mload(add(matrix, 2560)), p), p))
                let tmp := b
                b := a
                a := tmp
            }
            // 63 partial rounds.
            {
                let sparse := sparseBase
                for { let k := 0 } lt(k, 63) { k := add(k, 1) } {
                    let x := mload(a)
                    let q := mulmod(x, x, p)
                    x := addmod(mulmod(x, mulmod(q, q, p), p), mload(c), p)
                    c := add(c, 32)
                    let sp := sparse
                    let acc := mulmod(x, mload(sp), p)
                    {
                        let v := mload(add(a, 32))
                        acc := addmod(acc, mulmod(v, mload(add(sp, 32)), p), p)
                        mstore(add(a, 32), addmod(v, mulmod(x, mload(add(sp, 288)), p), p))
                    }
                    {
                        let v := mload(add(a, 64))
                        acc := addmod(acc, mulmod(v, mload(add(sp, 64)), p), p)
                        mstore(add(a, 64), addmod(v, mulmod(x, mload(add(sp, 320)), p), p))
                    }
                    {
                        let v := mload(add(a, 96))
                        acc := addmod(acc, mulmod(v, mload(add(sp, 96)), p), p)
                        mstore(add(a, 96), addmod(v, mulmod(x, mload(add(sp, 352)), p), p))
                    }
                    {
                        let v := mload(add(a, 128))
                        acc := addmod(acc, mulmod(v, mload(add(sp, 128)), p), p)
                        mstore(add(a, 128), addmod(v, mulmod(x, mload(add(sp, 384)), p), p))
                    }
                    {
                        let v := mload(add(a, 160))
                        acc := addmod(acc, mulmod(v, mload(add(sp, 160)), p), p)
                        mstore(add(a, 160), addmod(v, mulmod(x, mload(add(sp, 416)), p), p))
                    }
                    {
                        let v := mload(add(a, 192))
                        acc := addmod(acc, mulmod(v, mload(add(sp, 192)), p), p)
                        mstore(add(a, 192), addmod(v, mulmod(x, mload(add(sp, 448)), p), p))
                    }
                    {
                        let v := mload(add(a, 224))
                        acc := addmod(acc, mulmod(v, mload(add(sp, 224)), p), p)
                        mstore(add(a, 224), addmod(v, mulmod(x, mload(add(sp, 480)), p), p))
                    }
                    {
                        let v := mload(add(a, 256))
                        acc := addmod(acc, mulmod(v, mload(add(sp, 256)), p), p)
                        mstore(add(a, 256), addmod(v, mulmod(x, mload(add(sp, 512)), p), p))
                    }
                    mstore(a, acc)
                    sparse := add(sparse, 544)
                }
            }
            // Last four full rounds.
            for { let r := 0 } lt(r, 4) { r := add(r, 1) } {
                for { let j := 0 } lt(j, 288) { j := add(j, 32) } {
                    let x := mload(add(a, j))
                    let q := mulmod(x, x, p)
                    x := mulmod(x, mulmod(q, q, p), p)
                    if lt(r, 3) {
                        x := addmod(x, mload(c), p)
                        c := add(c, 32)
                    }
                    mstore(add(a, j), x)
                }
                let matrix := m
                    mstore(add(b, 0), addmod(addmod(addmod(addmod(addmod(addmod(addmod(addmod(mulmod(mload(a), mload(add(matrix, 0)), p), mulmod(mload(add(a, 32)), mload(add(matrix, 288)), p), p), mulmod(mload(add(a, 64)), mload(add(matrix, 576)), p), p), mulmod(mload(add(a, 96)), mload(add(matrix, 864)), p), p), mulmod(mload(add(a, 128)), mload(add(matrix, 1152)), p), p), mulmod(mload(add(a, 160)), mload(add(matrix, 1440)), p), p), mulmod(mload(add(a, 192)), mload(add(matrix, 1728)), p), p), mulmod(mload(add(a, 224)), mload(add(matrix, 2016)), p), p), mulmod(mload(add(a, 256)), mload(add(matrix, 2304)), p), p))
                    mstore(add(b, 32), addmod(addmod(addmod(addmod(addmod(addmod(addmod(addmod(mulmod(mload(a), mload(add(matrix, 32)), p), mulmod(mload(add(a, 32)), mload(add(matrix, 320)), p), p), mulmod(mload(add(a, 64)), mload(add(matrix, 608)), p), p), mulmod(mload(add(a, 96)), mload(add(matrix, 896)), p), p), mulmod(mload(add(a, 128)), mload(add(matrix, 1184)), p), p), mulmod(mload(add(a, 160)), mload(add(matrix, 1472)), p), p), mulmod(mload(add(a, 192)), mload(add(matrix, 1760)), p), p), mulmod(mload(add(a, 224)), mload(add(matrix, 2048)), p), p), mulmod(mload(add(a, 256)), mload(add(matrix, 2336)), p), p))
                    mstore(add(b, 64), addmod(addmod(addmod(addmod(addmod(addmod(addmod(addmod(mulmod(mload(a), mload(add(matrix, 64)), p), mulmod(mload(add(a, 32)), mload(add(matrix, 352)), p), p), mulmod(mload(add(a, 64)), mload(add(matrix, 640)), p), p), mulmod(mload(add(a, 96)), mload(add(matrix, 928)), p), p), mulmod(mload(add(a, 128)), mload(add(matrix, 1216)), p), p), mulmod(mload(add(a, 160)), mload(add(matrix, 1504)), p), p), mulmod(mload(add(a, 192)), mload(add(matrix, 1792)), p), p), mulmod(mload(add(a, 224)), mload(add(matrix, 2080)), p), p), mulmod(mload(add(a, 256)), mload(add(matrix, 2368)), p), p))
                    mstore(add(b, 96), addmod(addmod(addmod(addmod(addmod(addmod(addmod(addmod(mulmod(mload(a), mload(add(matrix, 96)), p), mulmod(mload(add(a, 32)), mload(add(matrix, 384)), p), p), mulmod(mload(add(a, 64)), mload(add(matrix, 672)), p), p), mulmod(mload(add(a, 96)), mload(add(matrix, 960)), p), p), mulmod(mload(add(a, 128)), mload(add(matrix, 1248)), p), p), mulmod(mload(add(a, 160)), mload(add(matrix, 1536)), p), p), mulmod(mload(add(a, 192)), mload(add(matrix, 1824)), p), p), mulmod(mload(add(a, 224)), mload(add(matrix, 2112)), p), p), mulmod(mload(add(a, 256)), mload(add(matrix, 2400)), p), p))
                    mstore(add(b, 128), addmod(addmod(addmod(addmod(addmod(addmod(addmod(addmod(mulmod(mload(a), mload(add(matrix, 128)), p), mulmod(mload(add(a, 32)), mload(add(matrix, 416)), p), p), mulmod(mload(add(a, 64)), mload(add(matrix, 704)), p), p), mulmod(mload(add(a, 96)), mload(add(matrix, 992)), p), p), mulmod(mload(add(a, 128)), mload(add(matrix, 1280)), p), p), mulmod(mload(add(a, 160)), mload(add(matrix, 1568)), p), p), mulmod(mload(add(a, 192)), mload(add(matrix, 1856)), p), p), mulmod(mload(add(a, 224)), mload(add(matrix, 2144)), p), p), mulmod(mload(add(a, 256)), mload(add(matrix, 2432)), p), p))
                    mstore(add(b, 160), addmod(addmod(addmod(addmod(addmod(addmod(addmod(addmod(mulmod(mload(a), mload(add(matrix, 160)), p), mulmod(mload(add(a, 32)), mload(add(matrix, 448)), p), p), mulmod(mload(add(a, 64)), mload(add(matrix, 736)), p), p), mulmod(mload(add(a, 96)), mload(add(matrix, 1024)), p), p), mulmod(mload(add(a, 128)), mload(add(matrix, 1312)), p), p), mulmod(mload(add(a, 160)), mload(add(matrix, 1600)), p), p), mulmod(mload(add(a, 192)), mload(add(matrix, 1888)), p), p), mulmod(mload(add(a, 224)), mload(add(matrix, 2176)), p), p), mulmod(mload(add(a, 256)), mload(add(matrix, 2464)), p), p))
                    mstore(add(b, 192), addmod(addmod(addmod(addmod(addmod(addmod(addmod(addmod(mulmod(mload(a), mload(add(matrix, 192)), p), mulmod(mload(add(a, 32)), mload(add(matrix, 480)), p), p), mulmod(mload(add(a, 64)), mload(add(matrix, 768)), p), p), mulmod(mload(add(a, 96)), mload(add(matrix, 1056)), p), p), mulmod(mload(add(a, 128)), mload(add(matrix, 1344)), p), p), mulmod(mload(add(a, 160)), mload(add(matrix, 1632)), p), p), mulmod(mload(add(a, 192)), mload(add(matrix, 1920)), p), p), mulmod(mload(add(a, 224)), mload(add(matrix, 2208)), p), p), mulmod(mload(add(a, 256)), mload(add(matrix, 2496)), p), p))
                    mstore(add(b, 224), addmod(addmod(addmod(addmod(addmod(addmod(addmod(addmod(mulmod(mload(a), mload(add(matrix, 224)), p), mulmod(mload(add(a, 32)), mload(add(matrix, 512)), p), p), mulmod(mload(add(a, 64)), mload(add(matrix, 800)), p), p), mulmod(mload(add(a, 96)), mload(add(matrix, 1088)), p), p), mulmod(mload(add(a, 128)), mload(add(matrix, 1376)), p), p), mulmod(mload(add(a, 160)), mload(add(matrix, 1664)), p), p), mulmod(mload(add(a, 192)), mload(add(matrix, 1952)), p), p), mulmod(mload(add(a, 224)), mload(add(matrix, 2240)), p), p), mulmod(mload(add(a, 256)), mload(add(matrix, 2528)), p), p))
                    mstore(add(b, 256), addmod(addmod(addmod(addmod(addmod(addmod(addmod(addmod(mulmod(mload(a), mload(add(matrix, 256)), p), mulmod(mload(add(a, 32)), mload(add(matrix, 544)), p), p), mulmod(mload(add(a, 64)), mload(add(matrix, 832)), p), p), mulmod(mload(add(a, 96)), mload(add(matrix, 1120)), p), p), mulmod(mload(add(a, 128)), mload(add(matrix, 1408)), p), p), mulmod(mload(add(a, 160)), mload(add(matrix, 1696)), p), p), mulmod(mload(add(a, 192)), mload(add(matrix, 1984)), p), p), mulmod(mload(add(a, 224)), mload(add(matrix, 2272)), p), p), mulmod(mload(add(a, 256)), mload(add(matrix, 2560)), p), p))
                let tmp := b
                b := a
                a := tmp
            }
            result := mload(a)
        }
    }

    function poseidon8(uint256[8] memory inputs) external view returns (uint256) {
        for (uint256 i; i < 8; ++i) {
            require(inputs[i] < FIELD, "field");
        }
        return _hash(_parameters(), inputs);
    }
}
