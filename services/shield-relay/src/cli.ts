#!/usr/bin/env node
import { createServer } from 'node:http';
import { encodeKeyConfigList, gatewayKeyPairFromPrivate, generateGatewayKeyPair } from '@usecalyx/shield-sdk';
import { chainsFromEnv, hexFromEnv } from './config.js';
import { createGatewayHandler } from './gateway.js';
import { createRelayHandler } from './relay.js';
import { Relayer } from './relayer.js';

const hex = (bytes: Uint8Array) => `0x${Buffer.from(bytes).toString('hex')}`;
const port = (fallback: number) => Number(process.env.PORT ?? fallback);

async function main() {
  const command = process.argv[2];
  if (process.env.NODE_ENV === 'production' && (command === 'gateway' || command === 'relay')) {
    if ((process.env.CALYX_RELAY_TOKEN?.length ?? 0) < 32) throw Error('A strong inter-operator token is required.');
    if (command === 'relay') {
      if (process.env.CALYX_OHTTP_PRIVATE_KEY || process.env.CALYX_RELAYER_PRIVATE_KEY) {
        throw Error('Gateway keys must never be present on the relay.');
      }
      const url = new URL(process.env.CALYX_GATEWAY_URL ?? '');
      if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
        throw Error('Use a fixed HTTPS gateway URL.');
      }
    }
  }
  switch (command) {
    case 'keygen': {
      const keys = await generateGatewayKeyPair(Number(process.env.CALYX_OHTTP_KEY_ID ?? 1));
      console.log(JSON.stringify({
        CALYX_OHTTP_PRIVATE_KEY: hex(keys.privateKey),
        keyId: keys.keyId,
        publicKey: hex(keys.publicKey),
        keyConfigList: hex(encodeKeyConfigList([keys])),
      }, null, 2));
      console.error('Keep CALYX_OHTTP_PRIVATE_KEY secret. Give clients the keyConfigList (or let them GET /ohttp-keys).');
      return;
    }
    case 'gateway': {
      const privateKey = hexFromEnv('CALYX_OHTTP_PRIVATE_KEY', 32);
      if (!privateKey) throw new Error('Set CALYX_OHTTP_PRIVATE_KEY (run `keygen`).');
      const keys = [await gatewayKeyPairFromPrivate(Buffer.from(privateKey.slice(2), 'hex'), Number(process.env.CALYX_OHTTP_KEY_ID ?? 1))];
      // Rotation overlap: publish old keys until clients have refreshed, then remove them.
      const previous = hexFromEnv('CALYX_OHTTP_PREVIOUS_KEY', 32);
      if (previous) {
        const keyId = Number(process.env.CALYX_OHTTP_PREVIOUS_KEY_ID ?? (keys[0].keyId === 1 ? 0 : keys[0].keyId - 1));
        if (!Number.isInteger(keyId) || keyId < 0 || keyId > 255 || keyId === keys[0].keyId) {
          throw new Error('CALYX_OHTTP_PREVIOUS_KEY_ID must be a distinct byte value.');
        }
        keys.push(await gatewayKeyPairFromPrivate(Buffer.from(previous.slice(2), 'hex'), keyId));
      }
      const { rpc, relay } = chainsFromEnv();
      const relayerKey = hexFromEnv('CALYX_RELAYER_PRIVATE_KEY', 32);
      const relayer = relayerKey && relay.length
        ? new Relayer({
            privateKey: relayerKey,
            chains: relay,
            maxDelayMs: Number(process.env.CALYX_RELAYER_MAX_DELAY_MS ?? 15_000),
          })
        : undefined;
      const relayToken = process.env.CALYX_RELAY_TOKEN;
      if (!relayToken) console.error('warning: CALYX_RELAY_TOKEN is unset, so the gateway accepts requests from anyone, not only your relay.');
      const maxBodyBytes = Number(process.env.CALYX_MAX_BODY_BYTES ?? 512 * 1024);
      if (!Number.isInteger(maxBodyBytes) || maxBodyBytes < 1024) throw new Error('CALYX_MAX_BODY_BYTES must be an integer >= 1024.');
      const handler = createGatewayHandler({ keys, rpc, relayer, relayToken, maxBodyBytes });
      createServer(handler).listen(port(8788), () => {
        console.error(`gateway listening on :${port(8788)} chains=${Object.keys(rpc).join(',')} relayer=${relayer ? relayer.account.address : 'off'}`);
      });
      return;
    }
    case 'relay': {
      const gatewayUrl = process.env.CALYX_GATEWAY_URL;
      if (!gatewayUrl) throw new Error('Set CALYX_GATEWAY_URL, e.g. https://gateway.example/gateway');
      const maxBodyBytes = Number(process.env.CALYX_MAX_BODY_BYTES ?? 512 * 1024);
      if (!Number.isInteger(maxBodyBytes) || maxBodyBytes < 1024) throw new Error('CALYX_MAX_BODY_BYTES must be an integer >= 1024.');
      const perClientPerMinute = Number(process.env.CALYX_RELAY_PER_MINUTE ?? 300);
      if (!Number.isInteger(perClientPerMinute) || perClientPerMinute < 1) throw new Error('CALYX_RELAY_PER_MINUTE must be a positive integer.');
      const handler = createRelayHandler({
        gatewayUrl,
        gatewayKeysUrl: process.env.CALYX_GATEWAY_KEYS_URL ?? new URL('/ohttp-keys', gatewayUrl).toString(),
        relayToken: process.env.CALYX_RELAY_TOKEN,
        perClientPerMinute,
        trustForwardedFor: process.env.CALYX_TRUST_FORWARDED_FOR === '1',
        maxBodyBytes,
      });
      createServer(handler).listen(port(8787), () => console.error(`relay listening on :${port(8787)} -> ${new URL(gatewayUrl).host}`));
      return;
    }
    default:
      console.error('usage: calyx-shield-relay <keygen|gateway|relay>');
      process.exitCode = 2;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
