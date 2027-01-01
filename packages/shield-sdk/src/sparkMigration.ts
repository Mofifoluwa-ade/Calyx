import { encodeFunctionData, parseAbi, type Address, type PublicClient } from 'viem';
import { sparkScope, type SparkPool } from './sparkSpend.js';
import type { SparkKeys } from './sparkKeys.js';
import { prepareSparkOutput, sparkRecipient } from './sparkWallet.js';

const abi = parseAbi([
  'function legacy() view returns (address)',
  'function passes() view returns (address)',
  'function destination() view returns (address)',
  'function token() view returns (address)',
  'function migrated(uint256) view returns (bool)',
  'function minimumDeposit() view returns (uint128)',
  'function deposits(uint256) view returns (uint256,bytes32,address,bytes32,uint64,bool)',
  'function getPass(uint256) view returns ((uint8 kind,uint8 state,address creator,bytes32 recipientHash,address token,bytes32 commitment,uint256 leafIndex,uint256 amount,uint64 expiry,bytes32 metadataHash,address acceptedBy,uint64 createdAt))',
  'function approvedLabels(bytes32) view returns (bool)',
  'function ragequitDelay() view returns (uint64)',
  'function allowance(address,address) view returns (uint256)',
  'function balanceOf(address) view returns (uint256)',
  'function approve(address,uint256) returns (bool)',
  'function ragequit(uint256)',
  'function ragequitPass(uint256)',
  'function redeposit(uint256,bool,uint256,uint256,bytes)',
]);

/** Call again after each confirmed transaction. The wallet must independently
 * trust all deployment addresses and confirm the public linkage before signing. */
export async function migrationStep(client: PublicClient, config: SparkPool, keys: SparkKeys,
  source: { adapter: Address; legacy: Address; passes: Address; account: Address; index: bigint; passId?: bigint }) {
  if (config.chainId !== 31337 || await client.getChainId() !== 31337 || keys.scope !== sparkScope(config)) {
    throw Error('Wrong migration deployment.');
  }
  const { adapter, legacy, passes, account, index, passId } = source;
  const { number: blockNumber, timestamp, hash } = await client.getBlock();
  const at = { abi, blockNumber };
  const same = (a: Address, b: Address) => a.toLowerCase() === b.toLowerCase();
  for (const [fn, expected] of [['legacy', legacy], ['passes', passes], ['destination', config.pool], ['token', config.token]] as const) {
    if (!same(await client.readContract({ ...at, address: adapter, functionName: fn }), expected)) throw Error('Adapter mismatch.');
  }
  const args = [index] as const;
  const [amount, commitment, depositor, label, created, refunded] =
    await client.readContract({ ...at, address: legacy, functionName: 'deposits', args });
  if (!amount || !same(depositor, passId === undefined ? account : passes)) throw Error('Wrong legacy deposit.');
  if (passId !== undefined) {
    const p = await client.readContract({ ...at, address: passes, functionName: 'getPass', args: [passId] });
    if (p.state === 1) throw Error('Accepted legacy Pass cannot be refunded.');
    if (!same(p.creator, account) || p.leafIndex !== index || p.amount !== amount || p.commitment !== commitment ||
        p.state !== (refunded ? 2 : 0)) throw Error('Wrong legacy Pass.');
  }
  if (await client.readContract({ ...at, address: adapter, functionName: 'migrated', args })) return { step: 'complete' as const };
  const minimum = await client.readContract({ ...at, address: config.pool, functionName: 'minimumDeposit' });
  if (amount < minimum || amount >= 1n << 128n) throw Error('Unsupported destination amount.');
  const tx = async (step: 'refund' | 'reset' | 'approve' | 'redeposit', to: Address, data: `0x${string}`) => {
    if (!hash || (await client.getBlock({ blockNumber })).hash !== hash) throw Error('Reorganized migration snapshot.');
    return { step, to, data, amount };
  };
  if (!refunded) {
    if (await client.readContract({ ...at, address: legacy, functionName: 'approvedLabels', args: [label] })) {
      throw Error('Legacy label blocks refund.');
    }
    const ready = created + await client.readContract({ ...at, address: legacy, functionName: 'ragequitDelay' });
    if (timestamp < ready) return { step: 'wait' as const, ready };
    return passId === undefined ? tx('refund', legacy, encodeFunctionData({ abi, functionName: 'ragequit', args })) :
      tx('refund', passes, encodeFunctionData({ abi, functionName: 'ragequitPass', args: [passId] }));
  }
  const token = { ...at, address: config.token };
  if (await client.readContract({ ...token, functionName: 'balanceOf', args: [account] }) < amount) throw Error('Refund balance unavailable.');
  const allowance = await client.readContract({ ...token, functionName: 'allowance', args: [account, adapter] });
  if (allowance !== amount) return tx(allowance ? 'reset' : 'approve', config.token,
    encodeFunctionData({ abi, functionName: 'approve', args: [adapter, allowance ? 0n : amount] }));
  const out = prepareSparkOutput(config, sparkRecipient(config, keys), amount);
  return tx('redeposit', adapter, encodeFunctionData({ abi, functionName: 'redeposit',
    args: [index, passId !== undefined, passId ?? 0n, out.commitment, out.delivery.ciphertext] }));
}
