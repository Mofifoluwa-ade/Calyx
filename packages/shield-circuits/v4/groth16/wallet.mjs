// Interactive, disposable Anvil reviewer. Never serve contributor files.
import { createInterface } from 'node:readline/promises';
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fieldToHex } from '../../../shield-sdk/dist/sparkField.js';
import { readSparkSnapshot } from '../../../shield-sdk/dist/sparkIndex.js';
import { sparkScope } from '../../../shield-sdk/dist/sparkSpend.js';
import { buildScreeningSnapshot } from '../../../shield-sdk/dist/sparkScreening.js';

export async function localWallet({ client, pool, config, token, from, relayer }, repo, dir, hash) {
  const block = await client.getBlockNumber({ cacheTime: 0 });
  await token.send('mint', [from, 1_000_000n]);
  const target = join(repo, 'apps/web/public/shield');
  mkdirSync(target); // refuse to replace any existing directory
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const key = join(dir, 'spend_final.zkey');
    const vk = join(dir, 'spend_vkey.json');
    copyFileSync(key, join(target, 'spend.zkey'));
    copyFileSync(vk, join(target, 'vkey.json'));
    copyFileSync(join(dir, 'spend_js/spend.wasm'), join(target, 'spend.wasm'));
    copyFileSync(join(repo, 'node_modules/snarkjs/build/snarkjs.min.js'), join(target, 'snarkjs.min.js'));
    writeFileSync(join(target, 'artifacts.json'), JSON.stringify({
      profile: 'calyx-groth16-dev@1',
      zkey: hash(key),
      vkey: hash(vk),
    }) + '\n', { mode: 0o600 });
    const manifest = [pool.address, token.address, block].join(',');
    console.log(`From repository root:\nNEXT_PUBLIC_CALYX_ANVIL_SHIELD=${manifest} npm run dev --workspace=@calyx/web -- --hostname 127.0.0.1`);
    console.log('Start in recovery mode to approve and deposit. Enter quit to remove local files.');
    while (true) {
      const snapshot = await readSparkSnapshot(client, config, block, 1n, 'exit-only');
      const { blockNumber, hash: blockHash } = snapshot;
      const leaves = snapshot.deliveries.map(d => d.leaf);
      console.log(`Block ${blockNumber} ${blockHash}`, leaves.map(String));
      const bits = (await terminal.question('Review bitmap (1 approved, 0 excluded), refresh, advance8d or quit: ')).trim();
      if (bits === 'quit') break;
      if (bits === 'advance8d') {
        await client.request({ method: 'evm_increaseTime', params: [8 * 86400] });
        await client.request({ method: 'evm_mine' });
        continue;
      }
      if (!/^[01]+$/.test(bits) || bits.length !== leaves.length) continue;
      if ((await client.getBlock({ blockNumber })).hash !== blockHash || await pool.read('root') !== snapshot.root) {
        console.log('Snapshot changed; review again.');
        continue;
      }
      const review = buildScreeningSnapshot(config, { blockNumber, hash: blockHash, leaves }, {
        scope: sparkScope(config), blockNumber, hash: blockHash,
        decisions: leaves.map((leaf, index) => ({ index, leaf, status: bits[index] === '1' ? 'approved' : 'blocked' })),
      });
      const approvedCount = [...bits].filter((bit) => bit === '1').length;
      if (approvedCount === 0) continue;
      const args = [fieldToHex(review.aspRoot), review.poolRoot, BigInt(approvedCount)];
      await pool.send('approveRoot', args, from);
      await pool.send('approveRoot', args, relayer);
      console.log(`Published bitmap: ${bits} (${approvedCount} approved)`);
    }
  } finally {
    terminal.close();
    rmSync(target, { recursive: true, force: true });
  }
}
