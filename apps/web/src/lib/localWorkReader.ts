import { createPublicClient, http, isAddress, type Address, type Hex } from 'viem';
import { readSparkSnapshot } from '@usecalyx/shield-sdk/sparkIndex';
import { pairStatement, workStatement } from '@usecalyx/shield-sdk/sparkWork';
import { SPARK_FIELD } from '@usecalyx/shield-sdk/sparkField';

const client = createPublicClient({ transport: http('http://127.0.0.1:8545', {
  retryCount: 0, fetchOptions: { redirect: 'error', credentials: 'omit' },
}) });

// Capture the reader's own snapshot before requesting any proof. No wallet
// key is needed for verification. Only one successful use per challenge.
export async function challengeReader(pair: boolean, minimum: bigint, reader: Address, nonce: Hex) {
  const [pool, token, block] = (process.env.NEXT_PUBLIC_CALYX_ANVIL_SHIELD ?? '').split(',');
  if (process.env.NODE_ENV !== 'development' || !['127.0.0.1', 'localhost'].includes(location.hostname) ||
      !isAddress(pool) || !isAddress(token) || await client.getChainId() !== 31337) throw Error();
  const config = { chainId: 31337, pool, token };
  const snapshot = await readSparkSnapshot(client, config, BigInt(block), 1n, 'exit-only');
  const now = (await client.getBlock()).timestamp;
  const challenge = { reader, nonce, expiry: now + 900n };
  const { fields, candidates } = (pair ? pairStatement : workStatement)(config, snapshot, minimum, challenge, now);
  if (candidates < 2) throw Error('Too few eligible settlements.');
  let consumed = false;
  const profile = pair ? 'calyx-pair-groth16-dev@1' : 'calyx-work-groth16-dev@1';
  return {
    request: JSON.stringify({ version: 1, payouts: pair ? 2 : 1, minimum: String(minimum), reader, nonce,
      expiry: Number(challenge.expiry), block: snapshot.hash }, null, 2),
    async verify(json: string) {
      if (consumed || json.length > 4096) throw Error();
      const envelope = JSON.parse(json);
      if (envelope.version !== 1 || envelope.profile !== profile || !envelope.proof ||
          typeof envelope.response !== 'string' || !/^(0|[1-9]\d{0,76})$/.test(envelope.response) ||
          BigInt(envelope.response) >= SPARK_FIELD) throw Error();
      const worker = new Worker(pair ? '/shield/pair-worker.js' : '/shield/work-worker.js');
      const timeout = AbortSignal.timeout(60_000);
      try {
        await new Promise<void>((resolve, reject) => {
          worker.onerror = reject;
          worker.onmessage = ({ data }) => data.verified === true ? resolve() : reject(Error());
          timeout.addEventListener('abort', () => reject(Error()), { once: true });
          worker.postMessage({ profile, verifyOnly: envelope.proof, expected: [envelope.response, ...Object.values(fields)] });
        });
        if ((await client.getBlock({ blockNumber: snapshot.blockNumber })).hash !== snapshot.hash ||
            (await client.getBlock()).timestamp >= challenge.expiry || consumed) throw Error();
        consumed = true;
      } finally { worker.terminate(); }
    },
  };
}
