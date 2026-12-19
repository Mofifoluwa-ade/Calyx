export type TransportMode = 'private' | 'direct' | 'shield';
export type FlowRoute = 'mixnet' | 'clearnet' | 'ohttp';

export interface FlowRecord {
  id: string;
  method: string;
  destination: string;
  route: FlowRoute;
  durationMs: number;
  ok: boolean;
  error?: string;
}

export interface FlowAudit {
  records: FlowRecord[];
  record(entry: FlowRecord): void;
  toJSON(): { records: FlowRecord[]; summary: Record<string, number> };
}

export function createFlowAudit(): FlowAudit {
  const records: FlowRecord[] = [];
  return {
    records,
    record(entry: FlowRecord) {
      records.push({ ...entry, durationMs: Math.round(entry.durationMs * 10) / 10 });
    },
    toJSON() {
      const summary: Record<string, number> = {};
      for (const item of records) {
        const key = `${item.route}:${item.id}`;
        summary[key] = (summary[key] ?? 0) + 1;
      }
      return { records: [...records], summary };
    },
  };
}

/**
 * Clearnet exceptions for Private Agent Mode. The Nym tunnel itself needs
 * these two flows before any mixnet request can leave the process.
 */
export const CLEARNET_EXCEPTIONS = [
  {
    id: 'nym-topology',
    method: 'HTTPS topology / exit discovery',
    destination: 'validator.nymtech.net (nym-api)',
    reason:
      'The Nym client must fetch network topology and exit gateway information before it can build Sphinx packets.',
  },
  {
    id: 'nym-gateway',
    method: 'WebSocket tunnel',
    destination: 'entry gateway (wss://<gateway>:9001)',
    reason:
      'All mixnet packets travel inside this single encrypted gateway connection. The gateway sees the client IP address, not request destinations.',
  },
] as const;

export function summarizeRoutes(records: FlowRecord[]): { mixnet: number; clearnet: number; failed: number } {
  return {
    mixnet: records.filter((record) => record.route === 'mixnet').length,
    clearnet: records.filter((record) => record.route === 'clearnet').length,
    failed: records.filter((record) => !record.ok).length,
  };
}
