import {
  createPublicClient,
  createWalletClient,
  http,
  keccak256,
  parseUnits,
  toHex,
  type Address,
  type Chain,
  type Hex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const TESTNET_IDS = new Set([46630, 42431, 91342, 99801]);
const required = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
};

async function main() {
  const chainId = Number(required('CALYX_TESTNET_CHAIN_ID'));
  if (!TESTNET_IDS.has(chainId)) throw new Error('Calyx E2E scripts only run on supported testnets.');

  const rpcUrl = required('CALYX_TESTNET_RPC_URL');
  const escrowAddress = required('CALYX_ESCROW_ADDRESS') as Address;
  const tokenAddress = required('CALYX_TEST_TOKEN_ADDRESS') as Address;
  const workerAddress = required('CALYX_WORKER_ADDRESS') as Address;
  const requesterKey = required('CALYX_REQUESTER_PRIVATE_KEY') as Hex;
  const requester = privateKeyToAccount(requesterKey);

  const chain = {
    id: chainId,
    name: `Calyx testnet ${chainId}`,
    nativeCurrency: { name: 'Testnet gas', symbol: 'ETH', decimals: 18 },
    rpcUrls: { default: { http: [rpcUrl] } },
    testnet: true,
  } as Chain;

  const publicClient = createPublicClient({ chain, transport: http(rpcUrl) });
  const walletClient = createWalletClient({ account: requester, chain, transport: http(rpcUrl) });

  const tokenAbi = [
    { type: 'function', name: '_mint', stateMutability: 'nonpayable', inputs: [{ name: 'to', type: 'address' }, { name: 'amount', type: 'uint256' }], outputs: [] },
    { type: 'function', name: 'approve', stateMutability: 'nonpayable', inputs: [{ name: 'spender', type: 'address' }, { name: 'amount', type: 'uint256' }], outputs: [{ type: 'bool' }] },
  ] as const;
  const escrowAbi = [
    { type: 'function', name: 'openSession', stateMutability: 'nonpayable', inputs: [{ name: 'sessionId', type: 'bytes32' }, { name: 'worker', type: 'address' }, { name: 'token', type: 'address' }, { name: 'maxDeposit', type: 'uint256' }, { name: 'durationSeconds', type: 'uint64' }, { name: 'taskHash', type: 'bytes32' }], outputs: [{ type: 'bytes32' }] },
    { type: 'function', name: 'settleSession', stateMutability: 'nonpayable', inputs: [{ name: 'sessionId', type: 'bytes32' }, { name: 'totalCumulativeAmount', type: 'uint256' }, { name: 'isFinal', type: 'bool' }, { name: 'signature', type: 'bytes' }, { name: 'tip20Memo', type: 'bytes' }], outputs: [] },
  ] as const;

  const maxDeposit = parseUnits(process.env.CALYX_TEST_BUDGET ?? '10', 6);
  const cumulativeAmount = parseUnits(process.env.CALYX_TEST_CUMULATIVE ?? '6', 6);
  const sessionId = keccak256(toHex(`CALYX_TESTNET_SESSION_${Date.now()}`));
  const taskHash = keccak256(toHex('CALYX_TESTNET_E2E'));
  const memo = toHex('CALYX_TESTNET_VERIFIED');

  // MockTIP20 is faucet-like and can be minted. Real TIP-20 assets such as OUSD
  // already exist in the requester's wallet, so set CALYX_SKIP_MINT=1 for them.
  if (process.env.CALYX_SKIP_MINT !== '1') {
    const mintHash = await walletClient.writeContract({
      address: tokenAddress, abi: tokenAbi, functionName: '_mint',
      args: [requester.address, maxDeposit], account: requester,
    });
    await publicClient.waitForTransactionReceipt({ hash: mintHash });
  }

  const approveHash = await walletClient.writeContract({
    address: tokenAddress, abi: tokenAbi, functionName: 'approve',
    args: [escrowAddress, maxDeposit], account: requester,
  });
  await publicClient.waitForTransactionReceipt({ hash: approveHash });

  const openHash = await walletClient.writeContract({
    address: escrowAddress, abi: escrowAbi, functionName: 'openSession',
    args: [sessionId, workerAddress, tokenAddress, maxDeposit, 3600n, taskHash], account: requester,
  });
  await publicClient.waitForTransactionReceipt({ hash: openHash });

  // EIP-712 voucher bound to worker + generation (fresh sessionId => generation 0), final.
  const signature = await requester.signTypedData({
    domain: { name: 'CalyxEscrow', version: '1', chainId, verifyingContract: escrowAddress },
    types: {
      Voucher: [
        { name: 'sessionId', type: 'bytes32' },
        { name: 'generation', type: 'uint32' },
        { name: 'worker', type: 'address' },
        { name: 'cumulativeAmount', type: 'uint256' },
        { name: 'isFinal', type: 'bool' },
        { name: 'memoHash', type: 'bytes32' },
      ],
    },
    primaryType: 'Voucher',
    message: {
      sessionId, generation: 0, worker: workerAddress,
      cumulativeAmount, isFinal: true, memoHash: keccak256(memo),
    },
  });

  const settleHash = await walletClient.writeContract({
    address: escrowAddress, abi: escrowAbi, functionName: 'settleSession',
    args: [sessionId, cumulativeAmount, true, signature, memo], account: requester,
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash: settleHash });

  console.log('Calyx testnet session settled', {
    chainId,
    sessionId,
    openTransaction: openHash,
    settlementTransaction: settleHash,
    blockNumber: receipt.blockNumber.toString(),
  });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
