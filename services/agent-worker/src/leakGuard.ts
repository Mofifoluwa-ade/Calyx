import diagnostics from 'node:diagnostics_channel';
import type { Socket } from 'node:net';

export type GuardPhase = 'setup' | 'app' | 'baseline';

export interface ConnectionRecord {
  phase: GuardPhase;
  host: string;
  port?: number;
  /** True when enforce mode tore the socket down. */
  blocked?: boolean;
}

export interface GuardOptions {
  /**
   * Block, not only record, app-phase connections to hosts that were not part
   * of tunnel setup. Hostname connections are destroyed after DNS lookup and
   * before the TCP SYN; IP-literal connections are destroyed straight after
   * the connect attempt. Defaults to true.
   */
  enforce?: boolean;
  /**
   * Hosts the app phase may reach even if tunnel setup never contacted
   * them. Shield mode lists its OHTTP relay here and has no setup phase.
   */
  allowHosts?: string[];
  /** What a bypass goes around, for messages ("the Nym mixnet"). */
  networkLabel?: string;
}

export interface GuardResult {
  ok: boolean;
  mechanism: string;
  enforced: boolean;
  nodeVersion: string;
  setupHosts: string[];
  appConnections: ConnectionRecord[];
  bypass: ConnectionRecord[];
  limits: string[];
}

export function supportsBypassCheck(version = process.versions.node): boolean {
  const [major, minor] = version.split('.').map((part) => Number.parseInt(part, 10));
  if (!Number.isFinite(major) || !Number.isFinite(minor)) return false;
  if (major === 22) return minor >= 17;
  if (major === 24) return minor >= 2;
  return major >= 25;
}

/**
 * Node.js bypass check from the Nym Routing Report guidance.
 *
 * Subscribes to net.client.socket before setupMixTunnel(). Every TCP client
 * connection (native fetch, WebSocket, node:http/https) opens through
 * node:net, so a socket opened during the app phase to a host that was not
 * part of tunnel setup means a request went around the mixnet.
 *
 * By default the guard enforces: such a socket is destroyed before the
 * request leaves the process (see GuardOptions.enforce for the exact point).
 * Callers must still fail the run when result().ok is false, because a
 * blocked bypass means the code tried to leave the mixnet.
 */
export class RoutingBypassGuard {
  private connections: ConnectionRecord[] = [];
  private phase: GuardPhase = 'setup';
  private subscribed = false;
  private readonly setupHostSet = new Set<string>();
  readonly enforce: boolean;
  private readonly allowHosts: Set<string>;
  private readonly networkLabel: string;

  constructor(options: GuardOptions = {}) {
    this.enforce = options.enforce ?? true;
    this.allowHosts = new Set((options.allowHosts ?? []).map((host) => host.toLowerCase()));
    this.networkLabel = options.networkLabel ?? 'the Nym mixnet';
  }

  private allowed(host: string): boolean {
    return this.setupHostSet.has(host) || this.allowHosts.has(host.toLowerCase());
  }

  private blocks(openedIn: GuardPhase, host: string): boolean {
    return this.enforce && openedIn === 'app' && !this.allowed(host);
  }

  private readonly onSocket = (message: unknown) => {
    const { socket } = message as { socket?: Socket };
    if (!socket) return;
    const openedIn = this.phase;
    let host: string | undefined;
    let recorded = false;
    const record = (entry: ConnectionRecord) => {
      if (recorded) return;
      recorded = true;
      this.connections.push(entry);
      if (entry.phase === 'setup') this.setupHostSet.add(entry.host);
    };
    socket.once('lookup', (_error: Error | null, _address: string, _family: number, name?: string) => {
      if (name) host = name;
      if (name && this.blocks(openedIn, name)) {
        // net.Socket checks `connecting` after emitting 'lookup', so destroying
        // here stops the connection before any packet reaches the destination.
        record({ phase: openedIn, host: name, blocked: true });
        socket.destroy(bypassError(name, this.networkLabel));
      }
    });
    socket.on('connectionAttempt', (ip: string, port: number) => {
      if (recorded) return;
      const target = host ?? ip;
      const blocked = this.blocks(openedIn, target);
      record({ phase: openedIn, host: target, port, ...(blocked ? { blocked } : {}) });
      if (blocked) {
        // Destroying synchronously here crashes net internals, so tear the
        // socket down on the next microtask: before the connect completes and
        // before any request bytes are written.
        queueMicrotask(() => {
          if (!socket.destroyed) socket.destroy(bypassError(target, this.networkLabel));
        });
      }
    });
  };

  start(): void {
    if (this.subscribed) return;
    if (!supportsBypassCheck()) {
      throw new Error(
        `Node.js ${process.versions.node} does not publish every socket on net.client.socket. ` +
          'Use Node.js 22.17.0+, 24.2.0+ or 25+ for the routing bypass check.',
      );
    }
    this.setupHostSet.clear();
    this.connections = [];
    diagnostics.subscribe('net.client.socket', this.onSocket as never);
    this.subscribed = true;
  }

  setPhase(phase: GuardPhase): void {
    this.phase = phase;
  }

  stop(): void {
    if (!this.subscribed) return;
    diagnostics.unsubscribe('net.client.socket', this.onSocket as never);
    this.subscribed = false;
  }

  result(): GuardResult {
    const setupHosts = [
      ...new Set(
        this.connections
          .filter((connection) => connection.phase === 'setup')
          .map((connection) => connection.host),
      ),
    ];
    const setupSet = new Set(setupHosts);
    const appConnections = this.connections.filter((connection) => connection.phase === 'app');
    const bypass = appConnections.filter(
      (connection) => !setupSet.has(connection.host) && !this.allowHosts.has(connection.host.toLowerCase()),
    );
    return {
      ok: bypass.length === 0,
      mechanism: this.enforce
        ? 'node:diagnostics_channel net.client.socket, enforcing (started before Nym tunnel setup)'
        : 'node:diagnostics_channel net.client.socket, detect-only (started before Nym tunnel setup)',
      enforced: this.enforce,
      nodeVersion: process.versions.node,
      setupHosts: [...setupHosts, ...[...this.allowHosts].filter((host) => !setupSet.has(host))],
      appConnections,
      bypass,
      limits: [
        'Sees new TCP connections only; reused keep-alive sockets and UDP/QUIC or OS DNS lookups do not appear.',
        'Allows hosts contacted during tunnel setup after setup completes; direct app requests to those hosts must be listed in outbound flows manually.',
        'Sees one thread only; worker threads and child processes need their own subscriber.',
        this.enforce
          ? 'Blocks hostname connections after DNS lookup and before the TCP SYN (the OS resolver still sees the name); IP-literal connections are torn down right after the connect attempt, so a SYN can reach that IP. Either way the run fails.'
          : 'Detect-only mode: commands fail when a bypass is recorded, but the bypassing request is not stopped.',
      ],
    };
  }

  assertNoBypass(): GuardResult {
    const result = this.result();
    if (!result.ok) {
      const hosts = [...new Set(result.bypass.map((item) => item.host))].join(', ');
      throw new Error(`Routing bypass detected during app phase: direct TCP connection(s) to ${hosts}.`);
    }
    return result;
  }
}

function bypassError(host: string, networkLabel = 'the Nym mixnet'): Error {
  const error = new Error(
    `Private Agent Mode blocked a direct connection to ${host}: it would bypass ${networkLabel}.`,
  ) as Error & { code?: string };
  error.code = 'CALYX_MIXNET_BYPASS_BLOCKED';
  return error;
}
