import assert from 'node:assert/strict';
import test from 'node:test';
import { privateKeyToAccount } from 'viem/accounts';
import {
  BN254_FIELD,
  SHIELD_KEY_TYPED_DATA,
  checkDeterministicSigner,
  computeStealthPrivateKey,
  checkStealthAddress,
  decodeMetaAddress,
  deriveSessionWorkerKey,
  deriveShieldKeys,
  encodeMetaAddress,
  generateStealthAddress,
  metaAddressFromKeys,
} from '../dist/index.js';

const wallet = privateKeyToAccount('0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d');
const signKeys = () => wallet.signTypedData(SHIELD_KEY_TYPED_DATA);

test('keys are deterministic per wallet and independent of v encoding', async () => {
  const sig = await signKeys();
  const a = deriveShieldKeys(sig);
  const b = deriveShieldKeys(sig);
  assert.deepEqual(a, b);
  const v = parseInt(sig.slice(130), 16);
  const altV = `${sig.slice(0, 130)}${(v - 27).toString(16).padStart(2, '0')}`;
  assert.deepEqual(deriveShieldKeys(altV), a);
  assert.ok(a.spendingKey > 0n && a.spendingKey < BN254_FIELD);
  const distinct = new Set([a.noteViewingKey, a.stealthSpendingKey, a.stealthViewingKey, a.sessionSeed]);
  assert.equal(distinct.size, 4);
  await checkDeterministicSigner(signKeys);
});

test('a different wallet gets different keys', async () => {
  const other = privateKeyToAccount('0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a');
  const a = deriveShieldKeys(await signKeys());
  const b = deriveShieldKeys(await other.signTypedData(SHIELD_KEY_TYPED_DATA));
  assert.notEqual(a.spendingKey, b.spendingKey);
  assert.notEqual(a.sessionSeed, b.sessionSeed);
});

test('non-deterministic signers are refused', async () => {
  let i = 0;
  await assert.rejects(
    () => checkDeterministicSigner(async () => `0x${(i++).toString(16)}`.padEnd(132, "0")),
    /does not sign deterministically/,
  );
});

test('ERC-5564 stealth: recipient finds and controls the address; others do not', async () => {
  const keys = deriveShieldKeys(await signKeys());
  const meta = metaAddressFromKeys(keys.stealthSpendingKey, keys.stealthViewingKey);
  const encoded = encodeMetaAddress(meta);
  assert.match(encoded.uri, /^st:eth:0x[0-9a-f]{132}$/);
  assert.deepEqual(decodeMetaAddress(encoded.uri), meta);

  const generated = generateStealthAddress(meta);
  assert.equal(
    checkStealthAddress({
      stealthAddress: generated.stealthAddress,
      ephemeralPublicKey: generated.ephemeralPublicKey,
      viewTag: generated.viewTag,
      stealthViewingKey: keys.stealthViewingKey,
      spendingPublicKey: meta.spendingPublicKey,
    }),
    true,
  );
  const key = computeStealthPrivateKey({
    ephemeralPublicKey: generated.ephemeralPublicKey,
    stealthSpendingKey: keys.stealthSpendingKey,
    stealthViewingKey: keys.stealthViewingKey,
  });
  assert.equal(privateKeyToAccount(key).address, generated.stealthAddress);

  const stranger = deriveShieldKeys(await privateKeyToAccount('0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a').signTypedData(SHIELD_KEY_TYPED_DATA));
  assert.equal(
    checkStealthAddress({
      stealthAddress: generated.stealthAddress,
      ephemeralPublicKey: generated.ephemeralPublicKey,
      stealthViewingKey: stranger.stealthViewingKey,
      spendingPublicKey: meta.spendingPublicKey,
    }),
    false,
  );
  assert.equal(generated.metadata.length, 4);
});

test('two payments to the same meta-address land on unlinkable addresses', async () => {
  const keys = deriveShieldKeys(await signKeys());
  const meta = metaAddressFromKeys(keys.stealthSpendingKey, keys.stealthViewingKey);
  const a = generateStealthAddress(meta);
  const b = generateStealthAddress(meta);
  assert.notEqual(a.stealthAddress, b.stealthAddress);
  assert.notEqual(a.ephemeralPublicKey, b.ephemeralPublicKey);
});

test('session worker keys are stable per session and differ across sessions, chains and escrows', async () => {
  const { sessionSeed } = deriveShieldKeys(await signKeys());
  const base = { sessionSeed, chainId: 46630, escrow: '0x618671989e6175e49ce3389b189bB38e4C133426', sessionId: `0x${'11'.repeat(32)}` };
  const k = deriveSessionWorkerKey(base);
  assert.equal(deriveSessionWorkerKey(base), k);
  assert.notEqual(deriveSessionWorkerKey({ ...base, sessionId: `0x${'22'.repeat(32)}` }), k);
  assert.notEqual(deriveSessionWorkerKey({ ...base, chainId: 91342 }), k);
  assert.notEqual(deriveSessionWorkerKey({ ...base, escrow: '0x1529378b39034737A63058e6823BCF07D73e766C' }), k);
  assert.throws(() => deriveSessionWorkerKey({ ...base, sessionId: '0x12' }), /32 bytes/);
});
