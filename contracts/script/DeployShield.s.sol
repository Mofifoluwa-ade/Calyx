// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Script.sol";
import "../src/privacy/CalyxShieldedPool.sol";
import "../src/privacy/CalyxPasses.sol";

/// @notice Deploys the Calyx Shield shielded pool and Calyx Passes on a
/// supported testnet. Deliberately refuses mainnet and local chains.
///
/// Required env:
///   PRIVATE_KEY            deployer key (owner of the pool)
///   CALYX_EXISTING_TOKEN   pool token (same token as the Shield escrow)
/// Optional env:
///   CALYX_ASP_MANAGER      ASP role address (defaults to deployer)
///   CALYX_RAGEQUIT_DELAY   seconds before an unapproved deposit may ragequit
///                          (default 3600)
///   CALYX_SPEND_VERIFIER   verifier address registered as spend/1 when non-zero
///   CALYX_ASP_ROOT         initial approved ASP root when non-zero
///   CALYX_APPROVED_LABEL   label approved at deploy when non-zero
contract DeployShield is Script {
    function run() external {
        uint256 chainId = block.chainid;
        require(
            chainId == 46630 || chainId == 42431 || chainId == 91342 || chainId == 99801,
            "Calyx Shield deployments are testnet-only"
        );

        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(deployerPrivateKey);
        address token = vm.envAddress("CALYX_EXISTING_TOKEN");
        require(token != address(0) && token.code.length > 0, "Set CALYX_EXISTING_TOKEN to the testnet token");
        address aspManager = vm.envOr("CALYX_ASP_MANAGER", deployer);
        require(aspManager != address(0), "Invalid ASP manager");
        uint64 ragequitDelay = uint64(vm.envOr("CALYX_RAGEQUIT_DELAY", uint256(1 hours)));
        require(ragequitDelay > 0, "Ragequit delay must be positive");
        address spendVerifier = vm.envOr("CALYX_SPEND_VERIFIER", address(0));
        bytes32 aspRoot = vm.envOr("CALYX_ASP_ROOT", bytes32(0));
        bytes32 approvedLabel = vm.envOr("CALYX_APPROVED_LABEL", bytes32(0));

        console.log("Deploying Calyx Shield to testnet chain:", chainId);
        console.log("Deployer/owner:", deployer);
        console.log("Token:", token);
        console.log("ASP manager:", aspManager);

        vm.startBroadcast(deployerPrivateKey);
        CalyxShieldedPool pool = new CalyxShieldedPool(token, aspManager, ragequitDelay);
        CalyxPasses passes = new CalyxPasses(address(pool));
        if (spendVerifier != address(0)) {
            require(spendVerifier.code.length > 0, "Verifier has no code");
            pool.setVerifier(keccak256("spend"), keccak256("1"), spendVerifier, true);
        }
        if (aspRoot != bytes32(0)) {
            if (aspManager == deployer) pool.setAspRoot(aspRoot);
        }
        if (approvedLabel != bytes32(0)) {
            if (aspManager == deployer) pool.setLabelApproved(approvedLabel, true);
        }
        vm.stopBroadcast();

        require(pool.owner() == deployer, "Owner mismatch");
        require(address(pool.token()) == token, "Token mismatch");
        require(pool.aspManager() == aspManager, "ASP mismatch");
        require(address(passes.pool()) == address(pool), "Pool mismatch");

        console.log("CalyxShieldedPool:", address(pool));
        console.log("CalyxPasses:", address(passes));
    }
}
