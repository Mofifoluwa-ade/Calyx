// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./SparkPoseidon.sol";

/// @notice Depth-24 append-only tree for the local v4 prototype.
/// This abstract component has no token custody or external insertion function.
abstract contract SparkTree is SparkPoseidon {
    uint256 public constant DEPTH = 24;
    uint256 public nextIndex;
    uint256 public root;
    uint256[24] private zeros;
    uint256[24] private frontier;

    constructor(address a, address b) SparkPoseidon(a, b) {
        bytes memory params = _parameters();
        uint256 zero;
        for (uint256 level; level < DEPTH; ++level) {
            zeros[level] = zero;
            zero = _parent(params, level, zero, zero);
        }
        root = zero;
    }

    function _parent(bytes memory params, uint256 level, uint256 left, uint256 right) private pure returns (uint256) {
        return _hash(params, [uint256(405), level, left, right, 0, 0, 0, 0]);
    }

    function _depositLeaf(
        bytes memory params,
        uint256 scope,
        uint256 amount,
        uint256 commitment,
        address lock,
        uint256 id
    ) internal pure returns (uint256) {
        require(scope < FIELD && commitment > 0 && commitment < FIELD && id < FIELD, "field");
        require(amount > 0 && amount <= type(uint128).max, "amount");
        require((lock == address(0)) == (id == 0), "lock");
        return _hash(params, [uint256(404), scope, amount, commitment, uint256(uint160(lock)), id, 0, 0]);
    }

    function _append(bytes memory params, uint256 leaf) internal returns (uint256 index) {
        require(leaf > 0 && leaf < FIELD, "leaf");
        index = nextIndex;
        require(index < (1 << DEPTH), "full");
        nextIndex = index + 1;
        uint256 node = leaf;
        for (uint256 level; level < DEPTH; ++level) {
            if (((index >> level) & 1) == 0) {
                frontier[level] = node;
                node = _parent(params, level, node, zeros[level]);
            } else {
                node = _parent(params, level, frontier[level], node);
            }
        }
        root = node;
    }

    /// @dev Append two leaves at consecutive indices. Follow each path until
    /// they meet, calculate that shared path once, and leave the same root
    /// and frontier as two _append calls. The carry length is at most DEPTH-1
    /// because the second slot must also fit.
    function _appendPair(bytes memory params, uint256 leftLeaf, uint256 rightLeaf) internal returns (uint256 index) {
        require(leftLeaf > 0 && leftLeaf < FIELD && rightLeaf > 0 && rightLeaf < FIELD, "leaf");
        index = nextIndex;
        require(index < (1 << DEPTH) - 1, "full");
        uint256 carry;
        uint256 bits = index;
        while (bits & 1 == 1) {
            ++carry;
            bits >>= 1;
        }
        uint256 leftNode = leftLeaf;
        uint256 rightNode = rightLeaf;
        for (uint256 level; level < carry; ++level) {
            leftNode = _parent(params, level, frontier[level], leftNode);
            frontier[level] = rightNode;
            rightNode = _parent(params, level, rightNode, zeros[level]);
        }
        frontier[carry] = leftNode;
        uint256 node = _parent(params, carry, leftNode, rightNode);
        for (uint256 level = carry + 1; level < DEPTH; ++level) {
            if (((index >> level) & 1) == 0) {
                frontier[level] = node;
                node = _parent(params, level, node, zeros[level]);
            } else {
                node = _parent(params, level, frontier[level], node);
            }
        }
        nextIndex = index + 2;
        root = node;
    }
}
