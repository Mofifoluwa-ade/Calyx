/** Experimental v4 event replay. Fetch the same pool-wide data for every
 * wallet. No viewing keys, note indices or user nullifiers enter RPC calls. */
import { concatHex, keccak256, parseAbi, toHex, zeroHash, type Hex, type PublicClient } from 'viem';
import { sparkScope, type SparkFunding, type SparkPool } from './sparkSpend.js';
import { sparkTree, type SparkDelivery } from './sparkWallet.js';

const events = parseAbi([
  'event Delivery(uint256 indexed index, uint256 leaf, bytes ciphertext)',
  'event Spent(bytes32 indexed nullifier)',
  'event LockOpened(uint256 index, address wrapper, uint256 id, uint128 amount, uint256 kind)',
  'event LockClosed(uint256 index)',
  'event WorkSettled(uint256 indexed index, bytes32 nullifier)',
  'event Matured(uint256 index, uint256 root)',
]);
const abi = parseAbi([
  'function checkpoint() view returns (uint256, uint256, bytes32, uint256, uint256, uint256, bytes32)',
  'function exitCheckpoint() view returns (uint256, uint256, bytes32, uint256, uint256, uint256, bytes32)',
  'function matureRoot() view returns (uint256)',
]);

/** Full rebuild on each call discards orphaned history. Caller supplies the
 * screening bitmap for this block; its sparse root must match the pool. */
export async function readSparkSnapshot(client: PublicClient, config: SparkPool, deployment: bigint,
  confirmations: bigint, decisions: readonly boolean[] | 'exit-only') {
  if (deployment < 0n || confirmations < 1n || await client.getChainId() !== config.chainId) {
    throw Error('Invalid index configuration.');
  }
  const blockNumber = await client.getBlockNumber({ cacheTime: 0 }) - confirmations + 1n;
  if (blockNumber < deployment) throw Error('Pool not confirmed.');
  const { hash } = await client.getBlock({ blockNumber });
  const [length, root, asp, spends, changes, scope, expectedHistory] = await client.readContract({
    address: config.pool, abi, functionName: decisions === 'exit-only' ? 'exitCheckpoint' : 'checkpoint', blockNumber,
  });
  if (!hash || scope !== sparkScope(config) || length > 2n ** 24n ||
      (decisions !== 'exit-only' && (length !== BigInt(decisions.length) || BigInt(asp) === 0n))) {
    throw Error('Invalid pool checkpoint.');
  }
  const approved = decisions === 'exit-only' ? Array<boolean>(Number(length)).fill(false) : [...decisions];
  const deliveries: SparkDelivery[] = [];
  const locks = new Map<number, SparkFunding & { consumed: boolean }>();
  const spent = new Set<bigint>();
  const settlements: { index: number; leaf: bigint; amount: bigint; nullifier: bigint }[] = [];
  const matured = new Set<number>();
  let lockChanges = 0n;
  // All event fields are encoded as static ABI words. Authenticate the
  // ordered stream against the checkpoint obtained from the trusted RPC.
  let history: Hex = zeroHash;
  function record(...words: bigint[]) {
    history = keccak256(concatHex([history, ...words.map(word => toHex(word, { size: 32 }))]));
  }
  for (let start = deployment; start <= blockNumber; start += 1000n) {
    const end = start + 999n < blockNumber ? start + 999n : blockNumber;
    const logs = await client.getLogs({ address: config.pool, events, strict: true, fromBlock: start, toBlock: end });
    for (const log of logs) {
      if (log.removed || log.address.toLowerCase() !== config.pool.toLowerCase() ||
          log.blockNumber < start || log.blockNumber > end) throw Error('Unexpected pool log.');
      if (log.eventName === 'Spent') {
        const n = BigInt(log.args.nullifier);
        if (spent.has(n)) throw Error('Duplicate spend.');
        record(2n, n);
        spent.add(n);
        continue;
      }
      const index = Number(log.args.index);
      if (log.eventName === 'WorkSettled') {
        const lock = locks.get(index);
        if (!lock?.kind || lock.consumed || !deliveries[index]) throw Error('Unknown work settlement.');
        const nullifier = BigInt(log.args.nullifier);
        record(5n, log.args.index, nullifier);
        settlements.push({ index, leaf: deliveries[index].leaf, amount: lock.amount, nullifier });
      } else if (log.eventName === 'Matured') {
        if (index >= deliveries.length || matured.has(index)) throw Error('Unexpected maturity event.');
        matured.add(index);
      } else if (log.eventName === 'Delivery') {
        if (index !== deliveries.length) throw Error('Nonconsecutive deliveries.');
        record(1n, log.args.index, log.args.leaf, BigInt(keccak256(log.args.ciphertext)));
        deliveries.push({ version: 4, leaf: log.args.leaf, ciphertext: log.args.ciphertext });
      } else if (log.eventName === 'LockOpened') {
        if (index !== deliveries.length || locks.has(index)) throw Error('Unexpected lock.');
        const { wrapper: lock, id: lockId, amount, kind } = log.args;
        record(3n, log.args.index, BigInt(lock), lockId, amount, kind);
        locks.set(index, { lock, lockId, amount, kind, consumed: false });
        lockChanges++;
      } else {
        const lock = locks.get(index);
        if (!lock || lock.consumed) throw Error('Unknown lock.');
        record(4n, log.args.index);
        lock.consumed = true;
        lockChanges++;
      }
    }
  }
  const matureRoot = decisions === 'exit-only' ? await client.readContract({
    address: config.pool, abi, functionName: 'matureRoot', blockNumber,
  }) : undefined;
  if ((await client.getBlock({ blockNumber })).hash !== hash) throw Error('Chain reorganized; retry.');
  if (BigInt(spent.size) !== spends || lockChanges !== changes || deliveries.length < approved.length ||
      deliveries.length > approved.length + 2) throw Error('Incomplete event history.');
  if (history !== expectedHistory) throw Error('Event digest mismatch.');
  // A deferred pair can be announced before the insertion transaction.
  const pendingDeliveries = deliveries.splice(approved.length);
  const leaves = deliveries.map(d => d.leaf);
  const aspRoot = decisions === 'exit-only' ? sparkTree([], 'asp').root : BigInt(asp);
  if (sparkTree(leaves).root !== root ||
      sparkTree(leaves.map((leaf, i) => approved[i] ? leaf : 0n), 'asp').root !== aspRoot) {
    throw Error('Root mismatch.');
  }
  const maturity = matureRoot === undefined ? undefined :
    sparkTree(leaves.map((leaf, index) => matured.has(index) ? leaf : 0n), 'mature');
  if (maturity && maturity.root !== matureRoot) throw Error('Maturity root mismatch.');
  return { blockNumber, hash, deliveries, pendingDeliveries, locks, spent, settlements, approved: [...approved], root, aspRoot,
    maturity, matured };
}
