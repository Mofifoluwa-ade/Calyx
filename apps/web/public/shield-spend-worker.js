// One proof per dedicated worker. Only same-origin, digest-pinned public
// artifacts are fetched. The witness never enters a URL or request body.
self.onmessage = async ({ data: { input, pins, expected } }) => {
  try {
    async function load(name, sha256) {
      if (!/^[0-9a-f]{64}$/.test(sha256)) throw Error();
      const response = await fetch(`/shield/${name}`, {
        credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', mode: 'same-origin',
      });
      if (!response.ok) throw Error();
      const bytes = new Uint8Array(await response.arrayBuffer());
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      if (Array.from(digest, b => b.toString(16).padStart(2, '0')).join('') !== sha256) throw Error();
      return bytes;
    }
    const [js, wasm, key, vk] = await Promise.all([
      load('snarkjs.min.js', '3bf5b5123047ed9187baa7d4c11285019f09fbed88a28693984ed9dd0508466a'),
      load('spend.wasm', '293b68fe7be690fbbf9cb98984f37f3b1a56e6a839a1cdf7a426e3b51dc3b623'),
      load('spend.zkey', pins.zkey), load('vkey.json', pins.vkey),
    ]);
    const src = URL.createObjectURL(new Blob([js], { type: 'text/javascript' }));
    try { importScripts(src); } finally { URL.revokeObjectURL(src); }
    const { proof, publicSignals } = await snarkjs.groth16.fullProve(input, wasm, key);
    if (publicSignals.length !== 20 || expected.length !== 20 ||
        publicSignals.some((v, i) => BigInt(v) !== BigInt(expected[i]))) throw Error();
    if (!await snarkjs.groth16.verify(JSON.parse(new TextDecoder().decode(vk)), publicSignals, proof)) throw Error();
    self.postMessage({ proof, publicSignals });
  } catch {
    self.postMessage({ error: 'Spend proof failed.' });
  } finally {
    self.close();
  }
};
