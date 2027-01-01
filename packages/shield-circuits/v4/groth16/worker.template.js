// One proof per dedicated worker. Only same-origin, digest-pinned public
// artifacts are fetched. The witness never enters a URL or request body.
// The disposable Anvil build embeds both key digests before serving this worker.
const work = __WORK__;
const base = __PAIR__ ? 'pair' : 'work';
const WORKER_PINS = {
  zkey: '__ZKEY__',
  vkey: '__VKEY__',
  profile: work ? `calyx-${base}-groth16-dev@1` : 'calyx-groth16-dev@2',
  snarkjs: '3bf5b5123047ed9187baa7d4c11285019f09fbed88a28693984ed9dd0508466a',
  wasm: '__WASM__',
};
self.onmessage = async ({ data: { input, expected, profile, verifyOnly } }) => {
  try {
    if (profile !== WORKER_PINS.profile) throw Error();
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
      load('snarkjs.min.js', WORKER_PINS.snarkjs),
      work && verifyOnly ? null : load(work ? `${base}.wasm` : 'spend.wasm', WORKER_PINS.wasm),
      work && verifyOnly ? null : load(work ? `${base}.zkey` : 'spend.zkey', WORKER_PINS.zkey),
      load(work ? `${base}.json` : 'vkey.json', WORKER_PINS.vkey),
    ]);
    const src = URL.createObjectURL(new Blob([js], { type: 'text/javascript' }));
    try { importScripts(src); } finally { URL.revokeObjectURL(src); }
    if (work && verifyOnly) {
      if (expected.length !== 6 || !await snarkjs.groth16.verify(
        JSON.parse(new TextDecoder().decode(vk)), expected.map(String), verifyOnly)) throw Error();
      self.postMessage({ verified: true });
      return;
    }
    const { proof, publicSignals } = await snarkjs.groth16.fullProve(input, wasm, key);
    const count = work ? 6 : 20;
    if (publicSignals.length !== count || expected.length !== count ||
        publicSignals.some((v, i) => BigInt(v) !== BigInt(expected[i]))) throw Error();
    if (!await snarkjs.groth16.verify(JSON.parse(new TextDecoder().decode(vk)), publicSignals, proof)) throw Error();
    self.postMessage({ proof, publicSignals });
  } catch {
    self.postMessage({ error: 'Spend proof failed.' });
  } finally {
    self.close();
  }
};
