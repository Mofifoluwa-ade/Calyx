// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./LegacyTestToken.sol";

/// @dev Legacy token whose memo entry point reverts with custom error data, like Tempo TIP-20 predeploys.
contract RevertDataToken is LegacyTestToken {
    error UnknownFunctionSelector(bytes4 selector);

    function transferWithMemo(address, uint256, bytes calldata) external pure returns (bool) {
        revert UnknownFunctionSelector(0xef5ff4d2);
    }
}
