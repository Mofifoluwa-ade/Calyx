import { createPublicClient, createWalletClient, http, parseUnits, keccak256, toHex, encodePacked } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

// Tempo Chain ID 4663 local node configuration
const tempoLocalChain = {
  id: 4663,
  name: 'Tempo Testnet Local',
  network: 'tempo-testnet',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: {
    default: { http: ['http://127.0.0.1:8545'] },
    public: { http: ['http://127.0.0.1:8545'] }
  }
};

const DEPLOYED_MOCK_TIP20 = '0x5FbDB2315678afecb367f032d93F642f64180aa3';
const DEPLOYED_CALYX_ESCROW = '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512';
const DEPLOYED_VERIFIER_REGISTRY = '0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0';

// Account #0 (Requester) & Account #1 (Worker)
const requesterAccount = privateKeyToAccount('0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80');
const workerAccount = privateKeyToAccount('0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d');

const publicClient = createPublicClient({
  chain: tempoLocalChain,
  transport: http()
});

const walletClient = createWalletClient({
  chain: tempoLocalChain,
  transport: http(),
  account: requesterAccount
});

async function main() {
  console.log("==========================================");
  console.log("Calyx Tempo End-to-End Live Session Demo");
  console.log("==========================================");
  console.log("Requester Address:", requesterAccount.address);
  console.log("Worker Address:   ", workerAccount.address);
  console.log("Escrow Contract:  ", DEPLOYED_CALYX_ESCROW);
  console.log("==========================================");

  // 1. Compute Session ID & Task Hash
  const sessionId = keccak256(toHex(`SESSION_${Date.now()}`));
  const taskHash = keccak256(toHex("FIX_CSSV_STAKING_EDGE_CASE"));
  const maxDeposit = parseUnits("150", 6); // 150 tUSD

  console.log("[Step 1] Opening MPP Session on CalyxEscrow...");
  console.log("Session ID:", sessionId);
  console.log("Max Deposit:", "150 tUSD");

  // 2. Open Session Transaction ABI
  const openSessionAbi = [{
    name: 'openSession',
    type: 'function',
    inputs: [
      { name: 'sessionId', type: 'bytes32' },
      { name: 'worker', type: 'address' },
      { name: 'token', type: 'address' },
      { name: 'maxDeposit', type: 'uint256' },
      { name: 'durationSeconds', type: 'uint64' },
      { name: 'taskHash', type: 'bytes32' }
    ],
    outputs: [{ type: 'bytes32' }],
    stateMutability: 'nonpayable'
  }] as const;

  const openTxHash = await walletClient.writeContract({
    address: DEPLOYED_CALYX_ESCROW,
    abi: openSessionAbi,
    functionName: 'openSession',
    args: [sessionId, workerAccount.address, DEPLOYED_MOCK_TIP20, maxDeposit, 3600n, taskHash]
  });

  console.log("✔ Session Opened Tx Hash:", openTxHash);

  // Wait for block receipt
  const receipt = await publicClient.waitForTransactionReceipt({ hash: openTxHash });
  console.log("✔ Transaction Confirmed in Block #", receipt.blockNumber.toString());

  // 3. Off-chain voucher streaming simulation
  console.log("\n[Step 2] Worker agent streaming off-chain micro-vouchers...");
  const cumulativeAmount = parseUnits("60", 6); // 60 tUSD claimed

  const innerHash = keccak256(
    encodePacked(
      ['bytes32', 'uint256', 'address', 'uint256'],
      [sessionId, cumulativeAmount, DEPLOYED_CALYX_ESCROW, BigInt(tempoLocalChain.id)]
    )
  );

  const voucherHash = keccak256(
    encodePacked(
      ['string', 'bytes32'],
      ['\x19Ethereum Signed Message:\n32', innerHash]
    )
  );

  const signature = await requesterAccount.signMessage({
    message: { raw: voucherHash }
  });

  console.log("✔ Signed Voucher Signature:", signature);

  // 4. Settle Session Transaction with TIP-20 Memo
  console.log("\n[Step 3] Executing On-Chain Settlement with TIP-20 Memo...");
  const settleAbi = [{
    name: 'settleSession',
    type: 'function',
    inputs: [
      { name: 'sessionId', type: 'bytes32' },
      { name: 'totalCumulativeAmount', type: 'uint256' },
      { name: 'signature', type: 'bytes' },
      { name: 'tip20Memo', type: 'bytes' }
    ],
    outputs: [],
    stateMutability: 'nonpayable'
  }] as const;

  const tip20Memo = toHex("CALYX_VERIFIED_TASK_PASSED_SESSION_001");

  const settleTxHash = await walletClient.writeContract({
    address: DEPLOYED_CALYX_ESCROW,
    abi: settleAbi,
    functionName: 'settleSession',
    args: [sessionId, cumulativeAmount, signature, tip20Memo]
  });

  console.log("✔ Settlement Tx Hash:", settleTxHash);
  const settleReceipt = await publicClient.waitForTransactionReceipt({ hash: settleTxHash });
  console.log("✔ Settlement Confirmed in Block #", settleReceipt.blockNumber.toString());

  console.log("==========================================");
  console.log("SUCCESS! MPP Session settled on Tempo.");
  console.log("==========================================");
}

main().catch(console.error);
