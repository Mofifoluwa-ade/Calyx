// Interactive, disposable Anvil reviewer. Never serve contributor files.
import { createInterface } from 'node:readline/promises';
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildWorker } from './browser.mjs';
import { artifact } from '../evm/anvil.mjs';
import { fieldToHex, readSparkSnapshot, sparkScope, buildScreeningSnapshot } from '@usecalyx/shield-sdk';

export async function localWallet({ client, pool, config, token, from, relayer, deploy }, repo, dir, hash) {
  const block = await client.getBlockNumber({ cacheTime: 0 });
  await token.send('mint', [from, 1_000_000n]);
  const legacy = await deploy(artifact('CalyxShieldedPool', 'CalyxShieldedPool'), [token.address, from, 60n]);
  const passes = await deploy(artifact('CalyxPasses', 'CalyxPasses'), [legacy.address]);
  const adapter = await deploy(artifact('CalyxLegacyMigration', 'CalyxLegacyMigration'), [passes.address, pool.address]);
  await token.send('approve', [legacy.address, 10n]);
  await legacy.send('deposit', [10n, fieldToHex(1n), fieldToHex(2n)]);
  console.log('Disposable legacy deposit #0: 10 units, refundable after 60 seconds.');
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
    writeFileSync(join(target, 'worker.js'), buildWorker({ zkey: hash(key), vkey: hash(vk) }), { mode: 0o600 });
    for (const base of ['work', 'pair']) {
      const prefix = base.toUpperCase();
      const folder = process.env[`${prefix}_DIR`];
      if (!folder) continue;
      const work = await import('./work.mjs');
      const wasmHash = base === 'pair' ? work.pairWasm : work.wasmHash;
      const pins = { pair: base === 'pair', zkey: process.env[`${prefix}_PK`], vkey: process.env[`${prefix}_VK`] };
      for (const [name, pin] of [[`${base}.zkey`, pins.zkey], [`${base}.json`, pins.vkey], [`${base}_js/${base}.wasm`, wasmHash]]) {
        const source = join(folder, name);
        if (hash(source) !== pin) throw Error('Work artifact mismatch.');
        copyFileSync(source, join(target, name.split('/').at(-1)));
      }
      writeFileSync(join(target, `${base}-worker.js`), buildWorker(pins, wasmHash));
    }
    const scope = [pool.address, token.address, block, legacy.address, passes.address, adapter.address];
    if (process.argv.includes('--conditional')) scope.push(await pool.read('controller'));
    const manifest = scope.join(',');
    console.log(`From repository root:\nNEXT_PUBLIC_CALYX_ANVIL_SHIELD=${manifest} npm run dev --workspace=@calyx/web -- --hostname 127.0.0.1`);
    console.log('Start in recovery mode to approve and deposit. Enter quit to remove local files.');
    while (true) {
      const snapshot = await readSparkSnapshot(client, config, block, 1n, 'exit-only');
      const { blockNumber, hash: blockHash } = snapshot;
      const leaves = snapshot.deliveries.map(d => d.leaf);
      console.log(`Block ${blockNumber} ${blockHash}`, leaves.map(String));
      const bits = (await terminal.question('Reviewer 1 bitmap (1 approved, 0 excluded), refresh, advance8d or quit: ')).trim();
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
      console.log(`Proposed ${approvedCount}/${leaves.length} leaves · ASP root ${args[0]}`);
      const confirm = (await terminal.question('Reviewer 2: enter your reviewed bitmap to agree, or cancel: ')).trim();
      if (confirm !== bits) {
        console.log('No agreement. Neither vote was sent.');
        continue;
      }
      if ((await client.getBlock({ blockNumber })).hash !== blockHash || await pool.read('root') !== snapshot.root) {
        console.log('Snapshot changed during review. Neither vote was sent.');
        continue;
      }
      const activeUntil = async () => {
        const until = await pool.read('validUntil');
        if (await pool.read('approvedRoot') !== args[0] || await pool.read('approvedPoolRoot') !== fieldToHex(review.poolRoot)
            || await pool.read('approvedCount') !== args[2] || until <= (await client.getBlock()).timestamp) return 0n;
        return until;
      };
      try {
        for (const account of [from, relayer]) {
          if (await activeUntil()) break;
          if (await pool.read('root') !== snapshot.root) throw Error();
          // A previous interrupted session may have recorded one of these votes.
          try { await pool.send('approveRoot', args, account); }
          catch { console.log(`Vote from ${account} was not confirmed. Checking quorum.`); }
        }
        const until = await activeUntil();
        if (!until) throw Error();
        console.log(`Active bitmap: ${bits} (${approvedCount} approved, valid until ${until} on Anvil)`);
      } catch {
        console.log('Could not confirm activation. A vote may be pending. Review again before spending.');
      }
    }
  } finally {
    terminal.close();
    rmSync(target, { recursive: true, force: true });
  }
}
