// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Script.sol";
import "../src/CalyxEscrow.sol";
import "../src/VerifierRegistry.sol";
import "../test/mocks/MockTIP20.sol";

/// @notice Deploys the Calyx test stack. Deliberately refuses every mainnet and local chain.
contract DeployCalyx is Script {
    function run() external {
        uint256 chainId = block.chainid;
        require(
            chainId == 46630 || chainId == 42431 || chainId == 91342 || chainId == 99801,
            "Calyx deployments are testnet-only"
        );

        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");
        address feeRecipient = vm.envAddress("CALYX_FEE_RECIPIENT");
        require(feeRecipient != address(0), "Invalid fee recipient");

        address deployer = vm.addr(deployerPrivateKey);
        console.log("Deploying Calyx to testnet chain:", chainId);
        console.log("Deployer:", deployer);

        vm.startBroadcast(deployerPrivateKey);
        MockTIP20 token = new MockTIP20();
        CalyxEscrow escrow = new CalyxEscrow(feeRecipient);
        escrow.setSupportedToken(address(token), true);
        VerifierRegistry registry = new VerifierRegistry();
        registry.registerVerifier("capability:code-fix-runner/v1", "https://verifier.calyx.xyz");
        vm.stopBroadcast();

        console.log("MockTIP20:", address(token));
        console.log("CalyxEscrow:", address(escrow));
        console.log("VerifierRegistry:", address(registry));
    }
}
