import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeFunctionData, type Address } from 'viem';
import {
  BSC_TESTNET_CHAIN_ID,
  BURN_ADDRESS,
  DEFAULT_API_BASE,
  DEFAULT_BSC_TESTNET_RPC,
  DEFAULT_NYM_SETUP_OPTIONS,
  ECHO_URLS,
  MULTICALL3_ADDRESS,
  calyxEscrowAbi,
} from './constants.js';
import { jsonRpc, safeDestination } from './auditFetch.js';
import { CLEARNET_EXCEPTIONS, type FlowRoute } from './flows.js';
import { RoutingBypassGuard, type GuardResult } from './leakGuard.js';
import { createDirectTransport, createPrivateTransport, type HttpTransport } from './transport.js';

export const DEFAULT_REPORT_DIR = path.resolve(
  fileURLToPath(new URL('../../../', import.meta.url)),
  'docs/privacy',
);

export interface ReportFlow {
  id: string;
  label: string;
  method: string;
  destination: string;
  run(transport: HttpTransport): Promise<void>;
}

export interface LatencyRow {
  id: string;
  label: string;
  destination: string;
  mixnetRunsMs: number[];
  directRunsMs: number[];
  mixnetMedianMs: number;
  directMedianMs: number;
  overheadMs: number;
}

export interface RoutingReportData {
  ok: boolean;
  generatedAt: string;
  nodeVersion: string;
  chainId: number;
  rpcDestination: string;
  apiDestination: string;
  tunnelSetupMs: number;
  runsPerFlow: number;
  outboundFlows: Array<{
    id: string;
    label: string;
    method: string;
    destination: string;
    route: FlowRoute;
    reason: string | null;
  }>;
  clearnetExceptions: typeof CLEARNET_EXCEPTIONS;
  sourceIp: {
    echoService: string;
    mixnetIp: string;
    directIp: string;
    directIpRedacted: boolean;
    differ: boolean;
  };
  bypassCheck: GuardResult & { result: 'PASS' | 'FAIL' };
  latency: LatencyRow[];
}

export interface RoutingReportOptions {
  rpcUrl?: string;
  apiBase?: string;
  apiChainId?: number;
  escrow?: Address;
  runs?: number;
  timeoutMs?: number;
  outDir?: string;
  reportName?: string;
}

const IPV4_OR_V6 = /^(\d{1,3}\.){3}\d{1,3}$|^[0-9a-f]*:[0-9a-f:.]+$/i;
const REDACTED_DIRECT_IP = '203.0.113.7';

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function isIpAddress(value: string): boolean {
  return IPV4_OR_V6.test(value);
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

async function timed<T>(fn: () => Promise<T>): Promise<{ result: T; ms: number }> {
  const started = performance.now();
  const result = await fn();
  return { result, ms: round(performance.now() - started) };
}

function assertHex(value: unknown, label: string): void {
  if (typeof value !== 'string' || !/^0x[0-9a-fA-F]*$/.test(value)) {
    throw new Error(`${label} returned a non-hex result.`);
  }
}

export function buildFlows(options: {
  rpcUrl: string;
  apiBase: string;
  apiChainId?: number;
  escrow?: Address;
  timeoutMs: number;
}): ReportFlow[] {
  const rpcDestination = safeDestination(options.rpcUrl);
  const apiChainId = options.apiChainId ?? BSC_TESTNET_CHAIN_ID;
  const apiUrl = `${options.apiBase.replace(/\/$/, '')}/api/sessions?chainId=${apiChainId}`;
  const rpcCall = (method: string, params: unknown[] = []) => async (transport: HttpTransport) => {
    const result = await jsonRpc<unknown>(transport, options.rpcUrl, method, params, {
      timeoutMs: options.timeoutMs,
    });
    assertHex(result, method);
  };

  const flows: ReportFlow[] = [
    {
      id: 'eth_blockNumber',
      label: 'BSC RPC eth_blockNumber',
      method: 'eth_blockNumber',
      destination: rpcDestination,
      run: rpcCall('eth_blockNumber'),
    },
    {
      id: 'eth_getBalance',
      label: 'BSC RPC eth_getBalance',
      method: 'eth_getBalance',
      destination: rpcDestination,
      run: rpcCall('eth_getBalance', [BURN_ADDRESS, 'latest']),
    },
  ];

  if (options.escrow) {
    const data = encodeFunctionData({
      abi: calyxEscrowAbi,
      functionName: 'getSessionCount',
    });
    flows.push({
      id: 'eth_call_calyx',
      label: 'CalyxEscrow.getSessionCount() eth_call',
      method: 'eth_call',
      destination: rpcDestination,
      run: rpcCall('eth_call', [{ to: options.escrow, data }, 'latest']),
    });
  } else {
    // Multicall3 getBlockNumber() selector; keeps the report runnable before the escrow deploy.
    flows.push({
      id: 'eth_call_multicall',
      label: 'Multicall3.getBlockNumber() eth_call',
      method: 'eth_call',
      destination: rpcDestination,
      run: rpcCall('eth_call', [{ to: MULTICALL3_ADDRESS, data: '0x42cbb15c' }, 'latest']),
    });
  }

  flows.push({
    id: 'api_sessions',
    label: `Calyx session feed GET /api/sessions?chainId=${apiChainId}`,
    method: 'GET',
    destination: safeDestination(apiUrl, true),
    run: async (transport: HttpTransport) => {
      const response = await transport.fetch(apiUrl, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(options.timeoutMs),
      });
      if (!response.ok) throw new Error(`Session feed returned HTTP ${response.status}.`);
      const payload = (await response.json()) as { chainId?: number; sessions?: unknown[] };
      if (payload.chainId !== apiChainId || !Array.isArray(payload.sessions)) {
        throw new Error('Session feed returned an unexpected payload.');
      }
    },
  });

  return flows;
}

async function fetchSourceIp(
  transport: HttpTransport,
  url: string,
  timeoutMs: number,
): Promise<{ ip: string }> {
  const response = await transport.fetch(url, {
    headers: { accept: 'text/plain' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`Echo service returned HTTP ${response.status}.`);
  const body = (await response.text()).trim();
  if (!isIpAddress(body)) throw new Error(`Echo service returned a non-IP body: ${body.slice(0, 80)}`);
  return { ip: body };
}

async function pickEchoService(
  transport: HttpTransport,
  timeoutMs: number,
): Promise<{ url: string; ip: string }> {
  const errors: string[] = [];
  for (const url of ECHO_URLS) {
    try {
      const { ip } = await fetchSourceIp(transport, url, timeoutMs);
      return { url, ip };
    } catch (error) {
      errors.push(`${url}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  throw new Error(`No echo service answered through the mixnet. ${errors.join(' | ')}`);
}

export function buildReportMarkdown(report: RoutingReportData): string {
  const lines: string[] = [];
  lines.push('# Routing Report: Calyx Private Agent');
  lines.push('');
  lines.push('Target: **BNB Smart Chain Testnet (chain ID 97)**, Nym mixnet Private Agent Mode');
  lines.push('');
  lines.push(`Generated: ${report.generatedAt}`);
  lines.push(`Node: v${report.nodeVersion}`);
  lines.push(`Tunnel setup: ${report.tunnelSetupMs} ms`);
  lines.push(`Latency runs per flow: ${report.runsPerFlow}`);
  lines.push(`Report status: **${report.ok ? 'PASS' : 'FAIL'}**`);
  lines.push('');
  lines.push('## 1. Outbound flows');
  lines.push('');
  lines.push('| Flow | Destination | Route | Reason for clearnet |');
  lines.push('| --- | --- | --- | --- |');
  for (const flow of report.outboundFlows) {
    lines.push(
      `| ${flow.label} (${flow.method}) | ${flow.destination} | ${flow.route} | ${flow.reason ?? '—'} |`,
    );
  }
  for (const exception of report.clearnetExceptions) {
    lines.push(
      `| ${exception.method} | ${exception.destination} | clearnet | ${exception.reason} |`,
    );
  }
  lines.push('');
  lines.push('The only clearnet flows are the two belonging to the Nym tunnel bootstrap itself. Every agent RPC and API flow listed above is carried by `@nymproject/mix-fetch` inside the mixnet tunnel.');
  lines.push('');
  lines.push('## 2. Source IP seen by an echo service');
  lines.push('');
  lines.push(`Echo service: \`${report.sourceIp.echoService}\``);
  lines.push('');
  lines.push('| Path | Source IP |');
  lines.push('| --- | --- |');
  lines.push(`| Mixnet | \`${report.sourceIp.mixnetIp}\` |`);
  lines.push(
    `| Direct | \`${report.sourceIp.directIp}\`${report.sourceIp.directIpRedacted ? ' (documentation address; real client IP redacted)' : ''} |`,
  );
  lines.push('');
  lines.push(
    `Result: **${report.sourceIp.differ ? 'PASS' : 'FAIL'}**, the mixnet and direct source IPs ${report.sourceIp.differ ? 'differ' : 'are the same'}.`,
  );
  lines.push('');
  lines.push('## 3. Bypass check');
  lines.push('');
  lines.push(`Mechanism: \`${report.bypassCheck.mechanism}\`.`);
  lines.push('');
  lines.push(`Result: **${report.bypassCheck.result}**, ${report.bypassCheck.ok ? 'no new TCP connection to a host outside the tunnel setup hosts during the app phase' : 'direct TCP connections detected during the app phase'}.`);
  lines.push('');
  if (report.bypassCheck.setupHosts.length > 0) {
    lines.push('Tunnel setup hosts observed:');
    lines.push('');
    lines.push('| Host | Phase |');
    lines.push('| --- | --- |');
    for (const host of report.bypassCheck.setupHosts) {
      lines.push(`| \`${host}\` | setup |`);
    }
    lines.push('');
  }
  if (report.bypassCheck.appConnections.length > 0) {
    lines.push('App-phase TCP connection attempts:');
    lines.push('');
    lines.push('| Host | Port | Route |');
    lines.push('| --- | --- | --- |');
    const setupSet = new Set(report.bypassCheck.setupHosts);
    for (const connection of report.bypassCheck.appConnections) {
      lines.push(
        `| \`${connection.host}\` | ${connection.port ?? '—'} | ${setupSet.has(connection.host) ? 'tunnel host' : 'BYPASS'} |`,
      );
    }
    lines.push('');
  }
  if (report.bypassCheck.bypass.length > 0) {
    lines.push('Bypass hosts:');
    lines.push('');
    for (const item of report.bypassCheck.bypass) {
      lines.push(`- \`${item.host}\`${item.port ? `:${item.port}` : ''}`);
    }
    lines.push('');
  }
  lines.push('Limits of the mechanism:');
  lines.push('');
  for (const limit of report.bypassCheck.limits) lines.push(`- ${limit}`);
  lines.push('');
  lines.push('## 4. Latency');
  lines.push('');
  lines.push(`Median of ${report.runsPerFlow} runs per flow (milliseconds):`);
  lines.push('');
  lines.push('| Flow | Mixnet ms | Direct ms | Overhead ms |');
  lines.push('| --- | ---: | ---: | ---: |');
  for (const row of report.latency) {
    lines.push(
      `| ${row.label} | ${row.mixnetMedianMs} | ${row.directMedianMs} | ${row.overheadMs} |`,
    );
  }
  lines.push('');
  lines.push(`Tunnel setup time: ${report.tunnelSetupMs} ms (one-time per process start). First request to each host includes its DNS/TCP/TLS handshake through the mixnet; the median includes that cold-start run.`);
  lines.push('');
  lines.push('## Raw run timings');
  lines.push('');
  lines.push('| Flow | Mixnet runs (ms) | Direct runs (ms) |');
  lines.push('| --- | --- | --- |');
  for (const row of report.latency) {
    lines.push(
      `| ${row.id} | ${row.mixnetRunsMs.join(', ')} | ${row.directRunsMs.join(', ')} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}

export async function runRoutingReport(options: RoutingReportOptions = {}): Promise<{
  report: RoutingReportData;
  markdownPath: string;
  jsonPath: string;
}> {
  const rpcUrl = options.rpcUrl ?? DEFAULT_BSC_TESTNET_RPC;
  const apiBase = options.apiBase ?? DEFAULT_API_BASE;
  const apiChainId = options.apiChainId ?? BSC_TESTNET_CHAIN_ID;
  const runs = Math.max(1, options.runs ?? 3);
  const timeoutMs = options.timeoutMs ?? 90_000;
  const outDir = options.outDir ?? DEFAULT_REPORT_DIR;
  const reportName = options.reportName ?? 'ROUTING_REPORT';
  const flows = buildFlows({ rpcUrl, apiBase, apiChainId, escrow: options.escrow, timeoutMs });

  const guard = new RoutingBypassGuard();
  guard.start();
  let mixTransport: HttpTransport | undefined;
  const directTransport = createDirectTransport();
  let tunnelSetupMs = 0;
  try {
    const setupStarted = performance.now();
    mixTransport = await createPrivateTransport({ setupOptions: DEFAULT_NYM_SETUP_OPTIONS });
    tunnelSetupMs = Math.round(performance.now() - setupStarted);
    guard.setPhase('app');

    // Source IP first through the mixnet, on the same echo service chosen for both paths.
    const echo = await pickEchoService(mixTransport, timeoutMs);

    const runFlow = async (route: 'mixnet' | 'direct', flow: ReportFlow, transport: HttpTransport) => {
      try {
        return await timed(() => flow.run(transport));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`${route} flow ${flow.id} failed: ${message}`);
      }
    };

    const mixnetRuns = new Map<string, number[]>();
    for (const flow of flows) {
      const times: number[] = [];
      for (let index = 0; index < runs; index += 1) {
        const { ms } = await runFlow('mixnet', flow, mixTransport as HttpTransport);
        times.push(ms);
      }
      mixnetRuns.set(flow.id, times);
    }

    // Baseline phase is explicitly excluded from the bypass check.
    guard.setPhase('baseline');
    let directSource: { ip: string };
    try {
      directSource = await fetchSourceIp(directTransport, echo.url, Math.min(timeoutMs, 30_000));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`direct source-IP echo failed: ${message}`);
    }

    const directRuns = new Map<string, number[]>();
    for (const flow of flows) {
      const times: number[] = [];
      for (let index = 0; index < runs; index += 1) {
        const { ms } = await runFlow('direct', flow, directTransport);
        times.push(ms);
      }
      directRuns.set(flow.id, times);
    }

    guard.stop();
    const guardResult = guard.result();

    const latency: LatencyRow[] = flows.map((flow) => {
      const mixTimes = mixnetRuns.get(flow.id) ?? [];
      const directTimes = directRuns.get(flow.id) ?? [];
      const mixnetMedian = round(median(mixTimes));
      const directMedian = round(median(directTimes));
      return {
        id: flow.id,
        label: flow.label,
        destination: flow.destination,
        mixnetRunsMs: mixTimes,
        directRunsMs: directTimes,
        mixnetMedianMs: mixnetMedian,
        directMedianMs: directMedian,
        overheadMs: round(mixnetMedian - directMedian),
      };
    });

    const differ = echo.ip !== directSource.ip;
    const ok = guardResult.ok && differ;
    const report: RoutingReportData = {
      ok,
      generatedAt: new Date().toISOString(),
      nodeVersion: process.versions.node,
      chainId: BSC_TESTNET_CHAIN_ID,
      rpcDestination: safeDestination(rpcUrl),
      apiDestination: safeDestination(apiBase, true),
      tunnelSetupMs,
      runsPerFlow: runs,
      outboundFlows: flows.map((flow) => ({
        id: flow.id,
        label: flow.label,
        method: flow.method,
        destination: flow.destination,
        route: 'mixnet',
        reason: null,
      })),
      clearnetExceptions: CLEARNET_EXCEPTIONS,
      sourceIp: {
        echoService: echo.url,
        mixnetIp: echo.ip,
        directIp: REDACTED_DIRECT_IP,
        directIpRedacted: true,
        differ,
      },
      bypassCheck: { ...guardResult, result: guardResult.ok ? 'PASS' : 'FAIL' },
      latency,
    };

    await mkdir(outDir, { recursive: true });
    const markdownPath = path.join(outDir, `${reportName}.md`);
    const jsonPath = path.join(outDir, `${reportName}.json`);
    await writeFile(markdownPath, buildReportMarkdown(report), 'utf8');
    await writeFile(jsonPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    return { report, markdownPath, jsonPath };
  } finally {
    guard.stop();
    await mixTransport?.close();
    await directTransport.close();
  }
}
