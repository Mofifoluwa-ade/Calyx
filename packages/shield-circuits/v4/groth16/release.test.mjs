import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { checkPolicy, signedRecord, contributionLog } from './release.mjs';

test('release policy requires separately pinned contributor and reviewer keys', () => {
  const pairs = Array.from({ length: 4 }, () => generateKeyPairSync('ed25519'));
  const keys = pairs.map(p => p.publicKey.export({ type: 'spki', format: 'pem' }));
  const policy = { profile: 'calyx-groth16-public@1', contributors: keys.slice(0, 2), reviewers: keys.slice(2) };
  const bytes = Buffer.from(JSON.stringify(policy));
  const pin = b => createHash('sha256').update(b).digest('hex');
  assert.deepEqual(checkPolicy(bytes, pin(bytes)), policy);
  assert.throws(() => checkPolicy(bytes, 'untrusted'));
  const duplicate = Buffer.from(JSON.stringify({ ...policy, reviewers: keys.slice(1) }));
  assert.throws(() => checkPolicy(duplicate, pin(duplicate)), /Duplicate/);
  const sig = sign(null, bytes, pairs[0].privateKey);
  assert.deepEqual(signedRecord(bytes, sig, keys[0]), policy);
  assert.throws(() => signedRecord(duplicate, sig, keys[0]));
  assert.throws(() => signedRecord(bytes, sig, keys[1]));
});

test('verified transcript entries must be consecutive and ordered', () => {
  const hash = 'ab'.repeat(64);
  const first = `contribution #1 Alice:\n\t\t${hash}`;
  const second = `contribution #2 Bob:\n\t\t${hash}`;
  assert.deepEqual(contributionLog([second, first]), [['Alice', hash], ['Bob', hash]]);
  assert.throws(() => contributionLog([second]));
  assert.throws(() => contributionLog([first, second]));
});
