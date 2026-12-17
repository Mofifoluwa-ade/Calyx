import { runE2E, loadE2EEnv } from './e2e.js';
import { jsonSafe } from './runtime.js';

export async function main() {
  const result = await runE2E(loadE2EEnv());
  console.log(
    jsonSafe({
      ...result.result,
      routeAudit: result.audit.toJSON(),
      bypassCheck: result.guard
        ? {
            ok: result.guard.ok,
            mechanism: result.guard.mechanism,
            setupHosts: result.guard.setupHosts,
            bypass: result.guard.bypass,
          }
        : null,
    }),
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
