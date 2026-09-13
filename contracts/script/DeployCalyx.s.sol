// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Script.sol";
import "../src/CalyxEscrow.sol";
import "../src/VerifierRegistry.sol";
import "../test/mocks/MockTIP20.sol";

contract DeployCalyx is Script {
    function run() external {
        uint256 deployerPrivateKey = vm.envOr(
            "PRIVATE_KEY",
            uint256(0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80) // Default Anvil key #0
        );

        address deployer = vm.addr(deployerPrivateKey);

        console.log("==========================================");
        console.log("Deploying Calyx Protocol Contracts");
        console.log("Deployer Address:", deployer);
        console.log("Chain ID:", block.chainid);
        console.log("==========================================");

        vm.startBroadcast(deployerPrivateKey);

        // 1. Deploy Mock TIP-20 Stablecoin for testnet sessions
        MockTIP20 token = new MockTIP20();
        console.log("[1/3] MockTIP20 (tUSD) deployed at:", address(token));

        // 2. Deploy CalyxEscrow protocol contract (fee recipient = deployer)
        CalyxEscrow escrow = new CalyxEscrow(deployer);
        console.log("[2/3] CalyxEscrow deployed at:", address(escrow));

        // 3. Deploy VerifierRegistry contract
        VerifierRegistry registry = new VerifierRegistry();
        console.log("[3/3] VerifierRegistry deployed at:", address(registry));

        // Register initial verifier capability
        registry.registerVerifier("capability:code-fix-runner/v1", "https://verifier.calyx.xyz");
        console.log("Registered Verifier node:", deployer);

        // Approve token spending for test sessions
        token.approve(address(escrow), type(uint256).max);
        console.log("Approved CalyxEscrow for unlimited tUSD spending.");

        vm.stopBroadcast();

        console.log("==========================================");
        console.log("Deployment Complete!");
        console.log("==========================================");
      }
}
