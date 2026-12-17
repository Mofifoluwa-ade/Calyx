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
            chainId == 46630 || chainId == 42431 || chainId == 91342 || chainId == 99801 || chainId == 97,
            "Calyx deployments are testnet-only"
        );

        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");
        address feeRecipient = vm.envAddress("CALYX_FEE_RECIPIENT");
        require(feeRecipient != address(0), "Invalid fee recipient");

        address deployer = vm.addr(deployerPrivateKey);
        address existingToken = vm.envOr("CALYX_EXISTING_TOKEN", address(0));
        require(existingToken == address(0) || existingToken.code.length > 0, "Invalid existing token");
        // BNB Smart Chain Testnet already has canonical testnet USDC; never deploy a mock USD token there.
        require(chainId != 97 || existingToken != address(0), "Set CALYX_EXISTING_TOKEN to BSC testnet USDC");
        console.log("Deploying Calyx to testnet chain:", chainId);
        console.log("Deployer:", deployer);

        vm.startBroadcast(deployerPrivateKey);
        address tokenAddress;
        if (existingToken == address(0)) {
            MockTIP20 token = new MockTIP20();
            tokenAddress = address(token);
            console.log("MockTIP20:", tokenAddress);
        } else {
            tokenAddress = existingToken;
            console.log("Existing token:", tokenAddress);
        }
        CalyxEscrow escrow = new CalyxEscrow(feeRecipient);
        // Memo support is an owner-set per-token flag (audit H4). MockTIP20
        // supports memos; for an existing token set CALYX_TOKEN_MEMO_SUPPORT
        // only if it is a real TIP-20 with transferWithMemo.
        bool memoSupport = existingToken == address(0)
            ? true
            : vm.envOr("CALYX_TOKEN_MEMO_SUPPORT", false);
        escrow.setSupportedToken(tokenAddress, true, memoSupport);
        VerifierRegistry registry = new VerifierRegistry();
        registry.registerVerifier("capability:code-fix-runner/v1", "https://verifier.calyx.xyz");
        registry.setVerifierStatus(deployer, true);
        vm.stopBroadcast();

        require(escrow.owner() == deployer, "Owner mismatch");
        require(escrow.feeRecipient() == feeRecipient, "Fee recipient mismatch");
        require(escrow.supportedTokens(tokenAddress), "Token not allowlisted");
        require(escrow.tokenMemoSupport(tokenAddress) == memoSupport, "Memo flag mismatch");

        console.log("CalyxEscrow:", address(escrow));
        console.log("VerifierRegistry:", address(registry));
    }
}
