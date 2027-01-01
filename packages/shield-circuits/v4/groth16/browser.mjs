// Synthetic payment benchmark only. Never serve wallet inputs here.
import { spawn } from 'node:child_process';
import { createReadStream, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { wasmSha256 } from './pins.mjs';
export function buildWorker({ zkey, vkey, pair = false }, workWasm) {
  if (![zkey, vkey].every(pin => /^[a-f0-9]{64}$/.test(pin))) throw Error('Invalid worker pins');
  return readFileSync(new URL('./worker.template.js', import.meta.url), 'utf8')
    .replace('__ZKEY__', zkey).replace('__VKEY__', vkey).replace('__WASM__', workWasm ?? wasmSha256)
    .replace('__WORK__', workWasm ? 'true' : 'false').replace('__PAIR__', pair ? 'true' : 'false');
}
export async function measureBrowser(runDir, nodeModules, pins, expected, workWasm) {
  const base = pins.pair ? 'pair' : 'work';
  const chrome = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  let resolveResult;
  const resultPromise = new Promise(resolve => { resolveResult = resolve; });
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://127.0.0.1').pathname;
    if (req.method === 'POST' && path === '/result') {
      let body = '';
      req.on('data', chunk => { body += chunk; });
      req.on('end', () => {
        res.end('ok');
        try { resolveResult(JSON.parse(body)); } catch (error) { resolveResult({ ok: false, error: String(error) }); }
      });
      return;
    }
    if (path === '/shield/worker.js') {
      res.setHeader('content-type', 'application/javascript');
      res.end(buildWorker(pins, workWasm));
      return;
    }
    if (path === '/') {
      res.setHeader('content-type', 'text/html');
      res.end(`<!doctype html><meta charset="utf-8"><body>proving...</body><script>
(async () => {
  try {
    const input = await (await fetch('/input.json')).json();
    const t0 = performance.now();
    const { proof, publicSignals } = await new Promise((resolve, reject) => {
      const worker = new Worker('/shield/worker.js');
      worker.onerror = () => reject(Error('Worker failed'));
      worker.onmessage = ({ data }) => data.error ? reject(Error(data.error)) : resolve(data);
      worker.postMessage({ input, expected: ${JSON.stringify(expected)}, profile: '${workWasm ? `calyx-${base}-groth16-dev@1` : 'calyx-groth16-dev@2'}' });
    });
    const ms = Math.round(performance.now() - t0);
    if (${!!workWasm}) {
      const read = signals => new Promise((resolve, reject) => {
        const worker = new Worker('/shield/worker.js');
        worker.onerror = () => reject(Error('Reader worker failed'));
        worker.onmessage = ({data}) => resolve(data.verified === true);
        worker.postMessage({ verifyOnly: proof, expected: signals, profile: 'calyx-${base}-groth16-dev@1' });
      });
      if (!await read(publicSignals) || await read(publicSignals.with(3, String(BigInt(publicSignals[3]) + 1n)))) {
        throw Error('Browser reader binding mismatch');
      }
    }
    const memory = performance.memory ? {
      usedJSHeapSize: performance.memory.usedJSHeapSize,
      totalJSHeapSize: performance.memory.totalJSHeapSize,
    } : null;
    const result = { ok: true, ms, publicSignals, proof, memory };
    await fetch('/result', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(result) });
    document.body.textContent = JSON.stringify(result);
  } catch (error) {
    const result = { ok: false, error: String(error) };
    await fetch('/result', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(result) });
    document.body.textContent = JSON.stringify(result);
  }
})();
</script>`);
      return;
    }
    const files = {
      '/shield/snarkjs.min.js': [join(nodeModules, 'snarkjs/build/snarkjs.min.js'), 'application/javascript'],
      '/input.json': [join(runDir, 'browser-input.json'), 'application/json'],
      ...(workWasm ? {
        [`/shield/${base}.json`]: [join(runDir, `${base}.json`), 'application/json'],
        [`/shield/${base}.wasm`]: [join(runDir, `${base}_js/${base}.wasm`), 'application/wasm'],
        [`/shield/${base}.zkey`]: [join(runDir, `${base}.zkey`), 'application/octet-stream'],
      } : {
      '/shield/vkey.json': [join(runDir, 'spend_vkey.json'), 'application/json'],
      '/shield/spend.wasm': [join(runDir, 'spend_js/spend.wasm'), 'application/wasm'],
      '/shield/spend.zkey': [join(runDir, 'spend_final.zkey'), 'application/octet-stream'],
      }),
    };
    const entry = files[path];
    if (!entry) { res.statusCode = 404; res.end(); return; }
    res.setHeader('content-type', entry[1]);
    createReadStream(entry[0]).pipe(res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const profile = mkdtempSync(join(tmpdir(), 'calyx-chrome-'));
  const child = spawn(chrome, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--disable-background-networking', `--user-data-dir=${profile}`,
    `http://127.0.0.1:${port}/`,
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  child.once('error', error => resolveResult({ ok: false, error: error.message }));
  let stderr = '';
  child.stderr.on('data', chunk => { stderr += chunk; });
  const timeout = setTimeout(() => resolveResult({ ok: false, error: `browser timeout: ${stderr.slice(-400)}` }), 240_000);
  const result = await resultPromise;
  clearTimeout(timeout);
  if (child.pid && child.exitCode === null) {
    const closed = new Promise(resolve => child.once('close', resolve));
    child.kill();
    await closed;
  }
  server.closeAllConnections();
  server.close();
  rmSync(profile, { recursive: true, force: true, maxRetries: 4 });
  console.log('Browser prover:', result.ok, result.ms, 'ms', result.memory ?? result.error);
  return result;
}
