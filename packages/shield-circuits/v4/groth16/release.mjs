// Offline verification only. Trust policy comes from outside the release.
import assert from 'node:assert/strict';
import { createHash, createPublicKey, verify } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { powersOfTau, zKey } from 'snarkjs';

const require = createRequire(import.meta.url);
const snark = join(dirname(require.resolve('snarkjs')), '..');
const sha = data => createHash('sha256').update(data).digest('hex');
const r1cs = '7927482fdd1fc3b74fe115e838baa66eb5339af069a562faa355b09182f95de8';
const wasm = '293b68fe7be690fbbf9cb98984f37f3b1a56e6a839a1cdf7a426e3b51dc3b623';
const tau = '982372c867d229c236091f767e703253249a9b432c1710b4f326306bfa2428a17b06240359606cfe4d580b10a5a1f63fbed499527069c18ae17060472969ae6e';
const initial = '9259d3f64209d496e372550a38ac7c5b5a5ebaacaee2383b93ae684573307503';
const files = ['spend.r1cs', 'spend.wasm', 'spend.zkey', 'vkey.json', 'Groth16Verifier.sol',
  'verifier.runtime', 'snarkjs.min.js', 'worker.js'];

export function checkPolicy(bytes, expected) {
  assert.equal(sha(bytes), expected, 'Untrusted ceremony policy');
  const policy = JSON.parse(bytes);
  assert.match(policy.profile, /^calyx-groth16-public@[1-9][0-9]*$/);
  const seen = new Set();
  for (const list of [policy.contributors, policy.reviewers]) {
    assert.ok(Array.isArray(list) && list.length >= 2, 'Need independent signers');
    for (const pem of list) {
      assert.ok(typeof pem === 'string' && pem.startsWith('-----BEGIN PUBLIC KEY-----'));
      const key = createPublicKey(pem);
      assert.equal(key.asymmetricKeyType, 'ed25519');
      const pin = sha(key.export({ type: 'spki', format: 'der' }));
      assert.ok(!seen.has(pin), 'Duplicate signer');
      seen.add(pin);
    }
  }
  return policy;
}

export function signedRecord(bytes, signature, pem) {
  assert.ok(verify(null, bytes, createPublicKey(pem), signature), 'Invalid detached signature');
  return JSON.parse(bytes);
}

export function contributionLog(lines) {
  // Pinned snarkjs 0.7.5 prints verified contributions in reverse order.
  // Reject any missing, extra, reordered or unrecognized record.
  return lines.filter(line => line.startsWith('contribution #')).reverse().map((line, i) => {
    const match = /^contribution #(\d+) ([A-Za-z0-9_-]{1,48}):\n([a-f0-9\s]+)$/.exec(line);
    assert.ok(match && match[1] === String(i + 1), 'Unexpected contribution record');
    const hash = match[3].replace(/\s/g, '');
    assert.match(hash, /^[0-9a-f]{128}$/);
    return [match[2], hash];
  });
}

async function checkRelease(policyPath, expected, directory) {
  const policy = checkPolicy(readFileSync(policyPath), expected);
  assert.equal(JSON.parse(readFileSync(join(snark, 'package.json'))).version, '0.7.5');
  const path = name => join(directory, name);
  const read = name => readFileSync(path(name));
  const manifest = read('release.json');
  for (const [i, pem] of policy.reviewers.entries()) {
    signedRecord(manifest, read(`review-${i + 1}.sig`), pem);
  }
  const release = JSON.parse(manifest);
  assert.equal(release.policySha256, expected);
  assert.equal(release.profile, policy.profile);
  for (const name of files) assert.equal(sha(read(name)), release.sha256[name], name);
  assert.equal(release.sha256['spend.r1cs'], r1cs);
  assert.equal(release.sha256['spend.wasm'], wasm);
  assert.equal(release.sha256['snarkjs.min.js'], sha(readFileSync(join(snark, 'build/snarkjs.min.js'))));
  assert.ok(read('verifier.runtime').length > 0 && read('verifier.runtime').length <= 24576);
  const transcript = [];
  let previous = initial;
  for (const [i, pem] of policy.contributors.entries()) {
    const dir = `round-${i + 1}`;
    const bytes = read(`${dir}/receipt.json`);
    const receipt = signedRecord(bytes, read(`${dir}/receipt.sig`), pem);
    assert.equal(receipt.receiptVersion, 1);
    assert.equal(receipt.command, 'contribute');
    assert.equal(receipt.snarkjsVersion, '0.7.5');
    assert.equal(receipt.tauDigest, tau);
    assert.equal(receipt.r1csSha256, r1cs);
    assert.equal(receipt.previousSha256, previous);
    assert.equal(receipt.zkeySha256, sha(read(`${dir}/spend.zkey`)));
    assert.notEqual(receipt.zkeySha256, previous);
    assert.notEqual(receipt.zkeySha256, initial);
    assert.match(receipt.contribution, /^[a-f0-9]{128}$/);
    transcript.push([receipt.contributor, receipt.contribution]);
    previous = receipt.zkeySha256;
  }
  assert.equal(previous, release.sha256['spend.zkey']);
  assert.equal(createHash('blake2b512').update(read('phase1.ptau')).digest('hex'), tau);
  assert.ok(await powersOfTau.verify(path('phase1.ptau'), console));
  for (let i = 1; i <= transcript.length; i++) {
    const lines = [];
    const logger = { debug() {}, warn: console.warn, error: console.error, info: line => lines.push(String(line)) };
    assert.ok(await zKey.verifyFromR1cs(path('spend.r1cs'), path('phase1.ptau'), path(`round-${i}/spend.zkey`), logger));
    assert.deepEqual(contributionLog(lines), transcript.slice(0, i));
  }
  const vk = await zKey.exportVerificationKey(path('spend.zkey'));
  assert.equal(vk.nPublic, 20);
  assert.deepEqual(JSON.parse(read('vkey.json')), vk);
  const source = await zKey.exportSolidityVerifier(path('spend.zkey'), {
    groth16: readFileSync(join(snark, 'templates/verifier_groth16.sol.ejs'), 'utf8'),
  });
  assert.equal(read('Groth16Verifier.sol').toString(), source);
  const cwd = mkdtempSync(join(tmpdir(), 'calyx-verifier-'));
  try {
    writeFileSync(join(cwd, 'Groth16Verifier.sol'), source);
    writeFileSync(join(cwd, 'foundry.toml'), `[profile.default]
src = "."
solc_version = "0.8.24"
evm_version = "cancun"
optimizer = true
optimizer_runs = 200
via_ir = true
`);
    const runtime = execFileSync('forge', ['inspect', 'Groth16Verifier.sol:Groth16Verifier',
      'deployedBytecode', '--offline'], { cwd, encoding: 'utf8' }).trim();
    assert.equal(runtime, `0x${read('verifier.runtime').toString('hex')}`, 'Verifier runtime mismatch');
  } finally { rmSync(cwd, { recursive: true, force: true }); }
  console.log('Signatures, artifact hashes and phase-2 transcript verified. No deployment authorized.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await checkRelease(...process.argv.slice(2));
    process.exit(0);
  } catch (error) {
    console.error('Release rejected:', error.message);
    process.exit(1);
  }
}
