// Offline coordinator / contributor commands. Never load wallet or operator keys.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { powersOfTau, zKey } from 'snarkjs';

const tauDigest = '982372c867d229c236091f767e703253249a9b432c1710b4f326306bfa2428a17b06240359606cfe4d580b10a5a1f63fbed499527069c18ae17060472969ae6e';
const circuitDigest = '7927482fdd1fc3b74fe115e838baa66eb5339af069a562faa355b09182f95de8';
async function digest(path, algorithm = 'sha256') {
  const hash = createHash(algorithm);
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

async function main([command, r1cs, tau, directory, previous, expected, contributor]) {
  assert.ok(['init', 'contribute', 'verify'].includes(command));
  assert.equal(await digest(r1cs), circuitDigest, 'Wrong compiled Spend relation');
  assert.equal(await digest(tau, 'blake2b512'), tauDigest, 'Wrong public Powers of Tau');
  if (command !== 'init') {
    assert.match(expected, /^[a-f0-9]{64}$/);
    assert.equal(await digest(previous), expected, 'Wrong previous transcript');
  }
  if (command === 'contribute') assert.match(contributor, /^[a-zA-Z0-9_-]{1,48}$/);
  if (command === 'init') assert.equal(previous, undefined);
  mkdirSync(directory, { mode: 0o700 });
  const out = join(directory, 'spend.zkey');
  assert.ok(await powersOfTau.verify(tau, console), 'Invalid phase 1');
  const verify = async path => assert.ok(await zKey.verifyFromR1cs(r1cs, tau, path, console), 'Invalid phase 2');
  if (command !== 'init') await verify(previous);
  let contribution;
  if (command === 'init') {
    await zKey.newZKey(r1cs, tau, out);
  } else if (command === 'contribute') {
    const receipt = await zKey.contribute(previous, out, contributor, randomBytes(64).toString('hex'));
    contribution = Buffer.from(receipt).toString('hex');
  }
  if (command !== 'verify') await verify(out);
  const result = {
    command, circuitDigest, tauDigest, previousSha256: expected, contributor, contribution,
    zkeySha256: await digest(command === 'verify' ? previous : out),
  };
  writeFileSync(join(directory, 'receipt.json'), JSON.stringify(result, null, 2), { flag: 'wx' });
  console.log(result);
}
try {
  await main(process.argv.slice(2));
  process.exit(0);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
