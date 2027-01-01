#!/usr/bin/env node
// Read-only smoke check of a chain for Calyx Shield. Sends only eth_call /
// eth_estimateGas / eth_getCode: no key, no funds, nothing deployed.
//   node scripts/chain-smoke.mjs <rpc-url>
// Checks: BN254 precompiles (0x06 add, 0x07 mul, 0x08 pairing) and the
// canonical ERC-5564 / ERC-6538 deployments. The legacy 5-input dev verifier
// check was removed when that artifact was quarantined (audit H3).
const [rpcUrl] = process.argv.slice(2);
if (!rpcUrl) {
  console.error('usage: chain-smoke.mjs <rpc-url>');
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
