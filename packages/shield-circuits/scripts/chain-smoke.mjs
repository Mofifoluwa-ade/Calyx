#!/usr/bin/env node
// Read-only smoke check of a chain for Calyx Shield. Sends only eth_call /
// eth_estimateGas / eth_getCode: no key, no funds, nothing deployed.
//   node scripts/chain-smoke.mjs <rpc-url> [verifier-artifact.json]
// Checks: BN254 precompiles (0x06 add, 0x07 mul, 0x08 pairing), the real
// SpendVerifier on the fixture proof (via an eth_call state override), and
// the canonical ERC-5564 / ERC-6538 deployments.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeFunctionData, parseAbi } from 'viem';

const here = dirname(fileURLToPath(import.meta.url));
const [rpcUrl, artifactPath] = process.argv.slice(2);
if (!rpcUrl) {
  console.error('usage: chain-smoke.mjs <rpc-url> [SpendVerifier.json from forge build]');
  process.exit(2);
}

let id = 0;
async function rpc(method, params = []) {
  const res = await fetch(rpcUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
  const body = await res.json();
  if (body.error) throw new Error(`${method}: ${body.error.message}`);
  return body.result;
}
const word = (n) => BigInt(n).toString(16).padStart(64, '0');
const results = [];
async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ check: name, ok: true, ...detail });
  } catch (error) {
    results.push({ check: name, ok: false, error: error instanceof Error ? error.message : String(error) });
  }
}

const chainId = Number(await rpc('eth_chainId'));

// G1 generator (1, 2); 2G is a known constant.
const G = word(1) + word(2);
const TWO_G = '030644e72e131a029b85045b68181585d97816a916871ca8d3c208c16d87cfd3' + '15ed738c0e0a7c92e7845f96b2ae9c0a68a6a449e3538fc7ff3ebf7a5a18a2c4';
await check('bn254 ecAdd (0x06)', async () => {
  const out = await rpc('eth_call', [{ to: '0x0000000000000000000000000000000000000006', data: `0x${G}${G}` }, 'latest']);
  if (out.slice(2) !== TWO_G) throw new Error(`unexpected ${out}`);
  return { gas: Number(await rpc('eth_estimateGas', [{ to: '0x0000000000000000000000000000000000000006', data: `0x${G}${G}` }])) };
});
await check('bn254 ecMul (0x07)', async () => {
  const out = await rpc('eth_call', [{ to: '0x0000000000000000000000000000000000000007', data: `0x${G}${word(2)}` }, 'latest']);
  if (out.slice(2) !== TWO_G) throw new Error(`unexpected ${out}`);
  return { gas: Number(await rpc('eth_estimateGas', [{ to: '0x0000000000000000000000000000000000000007', data: `0x${G}${word(2)}` }])) };
});
await check('bn254 ecPairing (0x08), empty input', async () => {
  const out = await rpc('eth_call', [{ to: '0x0000000000000000000000000000000000000008', data: '0x' }, 'latest']);
  if (BigInt(out) !== 1n) throw new Error(`unexpected ${out}`);
  return {};
});

await check('SpendVerifier on fixture proof (state override)', async () => {
  const path = artifactPath ?? join(here, '../../../contracts/out/SpendVerifier.sol/SpendVerifier.json');
  const code = JSON.parse(readFileSync(path, 'utf8')).deployedBytecode.object;
  const fixture = readFileSync(join(here, '../../../contracts/test/fixtures/SpendProofFixture.sol'), 'utf8');
  const nums = (name) => {
    const line = fixture.split('\n').find((l) => l.trim().startsWith(`${name} =`));
    return [...line.matchAll(/0x[0-9a-f]{64}/g)].map((m) => BigInt(m[0]));
  };
  const [a, b, c, pub] = [nums('a'), nums('b'), nums('c'), nums('pub')];
  const abi = parseAbi(['function verifyProof(uint256[2],uint256[2][2],uint256[2],uint256[5]) view returns (bool)']);
  const data = (p) => encodeFunctionData({ abi, functionName: 'verifyProof', args: [[a[0], a[1]], [[b[0], b[1]], [b[2], b[3]]], [c[0], c[1]], p] });
  const at = '0x00000000000000000000000000000000c0ffee01';
  const override = { [at]: { code } };
  const good = await rpc('eth_call', [{ to: at, data: data(pub), gas: '0x1000000' }, 'latest', override]);
  const tampered = [...pub];
  tampered[3] += 1n; // amount
  const bad = await rpc('eth_call', [{ to: at, data: data(tampered), gas: '0x1000000' }, 'latest', override]);
  if (BigInt(good) !== 1n) throw new Error(`valid proof rejected (${good})`);
  if (BigInt(bad) !== 0n) throw new Error(`tampered proof accepted (${bad})`);
  let gas = null;
  try {
    gas = Number(await rpc('eth_estimateGas', [{ to: at, data: data(pub) }, 'latest', override]));
  } catch (error) {
    gas = `estimateGas with override unsupported: ${error.message}`;
  }
  return { validProof: true, tamperedRejected: true, gas };
});

for (const [name, address] of [
  ['ERC-5564 announcer', '0x55649E01B5Df198D18D95b5cc5051630cfD45564'],
  ['ERC-6538 registry', '0x6538E6bf4B0eBd30A8Ea093027Ac2422ce5d6538'],
]) {
  await check(`${name} deployed`, async () => {
    const code = await rpc('eth_getCode', [address, 'latest']);
    if (code === '0x') throw new Error('no code');
    return { codeBytes: (code.length - 2) / 2 };
  });
}

console.log(JSON.stringify({ rpcUrl: new URL(rpcUrl).host, chainId, results }, null, 2));
if (results.some((r) => !r.ok && !r.check.startsWith('ERC-'))) process.exitCode = 1;
