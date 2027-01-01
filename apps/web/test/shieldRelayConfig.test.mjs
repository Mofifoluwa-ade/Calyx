import test from 'node:test';
import assert from 'node:assert/strict';
import { readRelaySettings, localSponsorConfigured } from '../src/lib/shieldRelayConfig.ts';
import { encodeKeyConfigList } from '@usecalyx/shield-sdk';
import { bytesToHex } from 'viem';

const relay = 'NEXT_PUBLIC_CALYX_SHIELD_RELAY_URL';
const gateway = 'NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_ORIGIN';
const pin = 'NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_KEY_CONFIG';
const configured = { [relay]: 'https://relay.example/ohttp', [gateway]: 'https://gateway.example',
  [pin]: bytesToHex(encodeKeyConfigList([{ keyId: 1, publicKey: new Uint8Array(32).fill(7) }])) };

test('only an unconfigured build can select direct reads', () => {
  assert.equal(readRelaySettings({}), null);
  for (const settings of [
    { [relay]: configured[relay] }, { [gateway]: configured[gateway] }, { [pin]: '0x00' },
    { ...configured, [relay]: 'http://relay.example' },
    { ...configured, [gateway]: 'https://relay.example' },
    { ...configured, [pin]: '0x123' },
    { ...configured, [pin]: undefined },
    { ...configured, [pin]: '0x00' },
    { ...configured, [gateway]: 'https://gateway.example/path' },
    { ...configured, [relay]: 'https://relay.example/?id=42' },
  ]) assert.throws(() => readRelaySettings(settings), /fallback disabled/);
});

test('separate HTTPS origins and loopback development servers work', () => {
  assert.equal(localSponsorConfigured(configured), false);
  assert.equal(localSponsorConfigured({ ...configured, [relay]: 'http://localhost:8787' }), false);
  assert.equal(localSponsorConfigured({ ...configured, [gateway]: 'http://localhost:8788' }), false);
  assert.equal(localSponsorConfigured({ [relay]: 'http://127.0.0.1:8787', [gateway]: 'http://localhost:8788' }), true);
  assert.equal(readRelaySettings(configured).relayActionUrl, configured[relay]);
  assert.equal(readRelaySettings({ [relay]: 'http://127.0.0.1:8787', [gateway]: 'http://localhost:8788' })
    .relayKeysUrl, 'http://127.0.0.1:8787/ohttp-keys');
});
