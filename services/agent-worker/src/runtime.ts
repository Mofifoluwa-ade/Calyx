import { createPublicClient, createWalletClient, custom, type Address, type Chain, type Hex, type PublicClient, type WalletClient } from 'viem';
import { privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts';
import { createFlowAudit, type FlowAudit, type TransportMode } from './flows.js';
import { RoutingBypassGuard, type GuardResult } from './leakGuard.js';
import { createDirectTransport, createPrivateTransport, type HttpTransport } from './transport.js';
import { createTransportProvider, type Eip1193Provider } from './auditFetch.js';
import { DEFAULT_NYM_SETUP_OPTIONS } from './constants.js';

export interface RuntimeResult<T> {
  result: T;
  audit: FlowAudit;
  guard?: GuardResult;
  transportMode: TransportMode;
}

export async function withAgentRuntime<T>(
  mode: TransportMode,
  run: (context: { transport: HttpTransport; audit: FlowAudit }) => Promise<T>,
  audit: FlowAudit = createFlowAudit(),
): Promise<RuntimeResult<T>> {
  const guard = mode === 'private' ? new RoutingBypassGuard() : undefined;
  // Subscribe before setupMixTunnel (dynamic import happens inside createPrivateTransport).
  guard?.start();
  let transport: HttpTransport | undefined;
  try {
    transport =
      mode === 'private'
        ? await createPrivateTransport({ setupOptions: DEFAULT_NYM_SETUP_OPTIONS })
        : createDirectTransport();
    guard?.setPhase('app');
    const result = await run({ transport, audit });
    guard?.stop();
    const guardResult = guard?.assertNoBypass();
    return { result, audit, guard: guardResult, transportMode: mode };
  } catch (error) {
    guard?.stop();
    throw error;
  } finally {
    await transport?.close();
  }
}

export interface AgentContext {
  transport: HttpTransport;
  audit: FlowAudit;
  provider: Eip1193Provider;
  publicClient: PublicClient;
  rpcUrl: string;
  chainId: number;
  chain: Chain;
}

export function createAgentContext(options: {
  transport: HttpTransport;
  audit: FlowAudit;
  rpcUrl: string;
  chain: Chain;
}): AgentContext {
  const provider = createTransportProvider(options.transport, options.rpcUrl, options.audit);
  const publicClient = createPublicClient({
    chain: options.chain,
    transport: custom(provider as never),
  }) as PublicClient;
  return {
    transport: options.transport,
    audit: options.audit,
    provider,
    publicClient,
    rpcUrl: options.rpcUrl,
    chainId: options.chain.id,
    chain: options.chain,
  };
}

export function walletFor(context: AgentContext, account: PrivateKeyAccount): WalletClient {
  return createWalletClient({
    account,
    chain: context.chain,
    transport: custom(context.provider as never),
  }) as WalletClient;
}

export function accountFromKey(key: Hex): PrivateKeyAccount {
  return privateKeyToAccount(key);
}

export function requireEnv(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export function parseAddress(value: string | undefined, name: string): Address {
  if (!value || !/^0x[a-fA-F0-9]{40}$/.test(value)) {
    throw new Error(`${name} must be a 20-byte hex address.`);
  }
  return value as Address;
}

export function parseOptionalAddress(value: string | undefined): Address | undefined {
  return value && /^0x[a-fA-F0-9]{40}$/.test(value) ? (value as Address) : undefined;
}

export function parsePrivateKey(value: string | undefined, name: string): Hex {
  if (!value || !/^0x[a-fA-F0-9]{64}$/.test(value)) {
    throw new Error(`${name} must be a 32-byte hex private key.`);
  }
  return value as Hex;
}

export function parseMode(value: string | undefined, fallback: TransportMode = 'private'): TransportMode {
  if (!value) return fallback;
  if (value === 'private' || value === 'direct') return value;
  throw new Error(`Agent mode must be "private" or "direct", got "${value}".`);
}

export function jsonSafe(value: unknown): string {
  return JSON.stringify(
    value,
    (_key, item) => (typeof item === 'bigint' ? item.toString() : item),
    2,
  );
}
