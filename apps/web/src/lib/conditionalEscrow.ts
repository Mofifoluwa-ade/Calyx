import { encodeAbiParameters, encodeFunctionData, isAddress, keccak256, parseAbi, parseAbiParameters,
  type Address, type Hex, type PublicClient } from 'viem';
import { tryDecryptNote } from '@usecalyx/shield-sdk/notes';
import { sparkNote, sparkOwner, type SparkPool } from '@usecalyx/shield-sdk/sparkSpend';
import type { SparkKeys } from '@usecalyx/shield-sdk/sparkKeys';

const envelope = '(uint32,bytes32,bytes32,bytes32,bytes32,uint256,address,address,uint64,string,bytes32,uint32,bytes32[],bytes)' as const;
const abi = parseAbi([
  'function controller() view returns (address)',
  'function jobs(bytes32) view returns (address,address,bool,bytes32,uint256,uint256,bytes32,bytes32)',
  `function open(${envelope},${envelope},address,bytes32,bytes[3])`,
  'function accept(bytes32,uint256,bytes32)',
  'function finish(bytes32,bool,bytes,uint64,bytes32)',
  'event Funded(bytes32 indexed id,bytes payout,bytes refund)',
]);
const bytes32Pattern = /^0x[0-9a-fA-F]{64}$/;

export async function localController(client: PublicClient, config: SparkPool, controller: Address) {
  if (config.chainId !== 31337 || !isAddress(controller) || !BigInt(controller) ||
      await client.getChainId() !== 31337 ||
      (await client.readContract({ address: config.pool, abi, functionName: 'controller' })).toLowerCase() !== controller.toLowerCase()) {
    throw Error('Wrong local escrow deployment.');
  }
}

export function conditionalDeadlineHash(deadline: bigint, salt: Hex) {
  if (deadline <= 0n || deadline > (1n << 64n) - 1n || !bytes32Pattern.test(salt) || BigInt(salt) === 0n) {
    throw Error('Invalid hidden deadline.');
  }
  return keccak256(encodeAbiParameters(parseAbiParameters('uint64,bytes32'), [deadline, salt]));
}

export function conditionalPurpose(requester: Address, worker: Address, deadlineHash: Hex,
  payout: bigint, refund: bigint, messages: readonly [Hex, Hex, Hex]) {
  if (!isAddress(worker) || !BigInt(worker) || worker.toLowerCase() === requester.toLowerCase() ||
      !bytes32Pattern.test(deadlineHash) || BigInt(deadlineHash) === 0n || payout === refund) {
    throw Error('Invalid conditional job.');
  }
  const digest = keccak256(encodeAbiParameters(parseAbiParameters('address,address,bytes32,uint256,uint256,bytes[3]'),
    [requester, worker, deadlineHash, payout, refund, messages]));
  return `escrow:choice:v2:${digest}`;
}

export const conditionalAbi = abi;

// Use the actual encrypted event. Never trust an opening supplied by a requester.
export async function conditionalAction(client: PublicClient, config: SparkPool, controller: Address,
  deployment: bigint, keys: SparkKeys, id: Hex, action: 'accept' | 'release' | 'refund',
  expected: { requester: Address; deadline: bigint; salt: Hex; amount: bigint; worker: Address }) {
  await localController(client, config, controller);
  const deadlineHash = conditionalDeadlineHash(expected.deadline, expected.salt);
  const head = await client.getBlock();
  const [requester, worker, accepted, committed, payout, refund, payHash, refundHash] =
    await client.readContract({ address: controller, abi, functionName: 'jobs', args: [id], blockNumber: head.number });
  if (!BigInt(requester) || requester.toLowerCase() !== expected.requester.toLowerCase() ||
      worker.toLowerCase() !== expected.worker.toLowerCase() || committed !== deadlineHash ||
      (head.timestamp >= expected.deadline) !== (action === 'refund') ||
      (action === 'accept' && (accepted || head.timestamp >= expected.deadline)) ||
      (action === 'release' && !accepted)) throw Error('Wrong job terms.');
  const events = await client.getContractEvents({ address: controller, abi, eventName: 'Funded', args: { id },
    fromBlock: deployment, toBlock: head.number, strict: true });
  if (events.length !== 1 || events[0].removed ||
      (await client.getBlock({ blockNumber: head.number })).hash !== head.hash) throw Error('Unconfirmed job.');
  const messages = events[0].args;
  if (keccak256(messages.payout) !== payHash || keccak256(messages.refund) !== refundHash) throw Error('Wrong delivery.');
  // The worker checks the payout; the requester checks the equal-value refund.
  const accepting = action === 'accept';
  const note = tryDecryptNote(accepting ? messages.payout : messages.refund, keys.noteViewingKey);
  if (!note || note.token !== BigInt(config.token) || note.ownerKey !== sparkOwner(keys.scope, keys.spendingKey) ||
      note.kind !== 0n || note.amount !== expected.amount ||
      sparkNote(keys.scope, note).leaf !== (accepting ? payout : refund)) throw Error('Unrecoverable job note.');
  const data = accepting ? encodeFunctionData({ abi, functionName: 'accept', args: [id, payout, payHash] }) :
    encodeFunctionData({ abi, functionName: 'finish', args: [id, action === 'release',
      action === 'release' ? messages.payout : messages.refund, expected.deadline, expected.salt] });
  return { to: controller, data };
}
