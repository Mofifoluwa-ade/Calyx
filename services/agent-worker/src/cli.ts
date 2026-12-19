import { runWorker, loadWorkerEnv } from './agent.js';
import { loadE2EEnv, runE2E } from './e2e.js';
import { jsonSafe, parseMode, parseOptionalAddress } from './runtime.js';
import { DEFAULT_API_BASE, DEFAULT_BSC_TESTNET_RPC } from './constants.js';
import { runRoutingReport } from './routingReport.js';
import type { Hex } from 'viem';

function flag(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  if (index >= 0 && index + 1 < args.length) return args[index + 1];
  const prefixed = args.find((arg) => arg.startsWith(`${name}=`));
  return prefixed ? prefixed.slice(name.length + 1) : undefined;
}

function hasFlag(args: string[], name: string): boolean {
  return args.includes(name);
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === 'help' || command === '--help') {
    console.log(`Calyx agent worker

Usage:
  worker            Discover open BSC testnet sessions and claim one over the selected transport
  e2e               Run approve -> open -> claim -> settle on a testnet
  routing-report    Generate the Nym Routing Report (Markdown + JSON)

Options:
  --mode private|direct   Transport for this run (or CALYX_AGENT_MODE; default private)
  --session <bytes32>     Worker only: claim this specific session
  --runs <n>              routing-report: latency runs per flow (default 3)
  --rpc-url <url>         routing-report: BSC testnet RPC
  --api-base <url>        routing-report: Calyx API base
  --escrow <address>      routing-report: CalyxEscrow address on BSC testnet
  --api-chain-id <n>      routing-report: session feed chain ID (default 97)
  --out-dir <path>        routing-report: output directory
`);
    return;
  }

  if (command === 'worker') {
    const env = loadWorkerEnv(process.env);
    if (hasFlag(args, '--mode')) env.mode = parseMode(flag(args, '--mode'));
    const sessionId = flag(args, '--session') as Hex | undefined;
    if (sessionId && !/^0x[0-9a-fA-F]{64}$/.test(sessionId)) {
      throw new Error('--session must be a 32-byte hex value.');
    }
    const output = await runWorker(env, { sessionId });
    console.log(
      jsonSafe({
        ...output.result,
        guard: output.guard
          ? {
              ok: output.guard.ok,
              mechanism: output.guard.mechanism,
              setupHosts: output.guard.setupHosts,
              bypass: output.guard.bypass,
              enforced: output.guard.enforced,
            }
          : null,
      }),
    );
    return;
  }

  if (command === 'e2e') {
    const options = loadE2EEnv(process.env);
    if (hasFlag(args, '--mode')) options.mode = parseMode(flag(args, '--mode'));
    const output = await runE2E(options);
    console.log(
      jsonSafe({
        ...output.result,
        routeAudit: output.audit.toJSON(),
        guard: output.guard
          ? {
              ok: output.guard.ok,
              mechanism: output.guard.mechanism,
              setupHosts: output.guard.setupHosts,
              bypass: output.guard.bypass,
              enforced: output.guard.enforced,
            }
          : null,
      }),
    );
    return;
  }

  if (command === 'routing-report') {
    const runs = Number(flag(args, '--runs') ?? 3);
    if (!Number.isInteger(runs) || runs < 1) throw new Error('--runs must be a positive integer.');
    const escrow = parseOptionalAddress(flag(args, '--escrow') ?? process.env.CALYX_BSC_TESTNET_ESCROW ?? process.env.CALYX_ESCROW_ADDRESS);
    const apiChainIdRaw = flag(args, '--api-chain-id');
    const apiChainId = apiChainIdRaw ? Number(apiChainIdRaw) : undefined;
    if (apiChainId !== undefined && !Number.isInteger(apiChainId)) {
      throw new Error('--api-chain-id must be an integer.');
    }
    const { report, markdownPath, jsonPath } = await runRoutingReport({
      runs,
      rpcUrl: flag(args, '--rpc-url') ?? process.env.CALYX_BSC_TESTNET_RPC_URL ?? DEFAULT_BSC_TESTNET_RPC,
      apiBase: flag(args, '--api-base') ?? process.env.CALYX_API_BASE ?? DEFAULT_API_BASE,
      apiChainId,
      escrow,
      outDir: flag(args, '--out-dir'),
    });
    console.log(
      jsonSafe({
        ok: report.ok,
        markdownPath,
        jsonPath,
        tunnelSetupMs: report.tunnelSetupMs,
        reportStatus: report.ok ? 'PASS' : 'FAIL',
        bypassCheck: report.bypassCheck.result,
        sourceIpDiffer: report.sourceIp.differ,
        latency: report.latency.map((row) => ({
          flow: row.id,
          mixnetMedianMs: row.mixnetMedianMs,
          directMedianMs: row.directMedianMs,
          overheadMs: row.overheadMs,
        })),
      }),
    );
    if (!report.ok) process.exitCode = 1;
    return;
  }

  throw new Error(`Unknown command: ${command}`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => {
    // @nymproject/mix-fetch keeps timers pending after tunnel teardown.
    process.exit(process.exitCode ?? 0);
  });
