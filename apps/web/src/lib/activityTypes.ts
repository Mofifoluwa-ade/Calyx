export const ACTIVITY_EVENT_TYPES = [
  'pageview',
  'heartbeat',
  'wallet_connected',
  'wallet_disconnected',
  'network_switched',
  'session_opened',
  'session_claimed',
  'session_settled',
  'session_refunded',
  'voucher_signed',
  'faucet_requested',
] as const;

export type ActivityEventType = (typeof ACTIVITY_EVENT_TYPES)[number];

/**
 * A recorded action. Deliberately carries no visitor id, wallet address,
 * user agent or page title, so the feed cannot be joined back to a person.
 */
export type ActivityEvent = {
  id: string;
  type: ActivityEventType;
  timestamp: number;
  path: string;
  chainId?: number;
  label?: string;
  /** A public onchain session id, for linking into the app. */
  ref?: string;
};

export type OnlineVisitor = {
  /** Random id that rotates every UTC day in the visitor's browser. */
  id: string;
  path: string;
  walletConnected: boolean;
  chainId: number | null;
  firstSeen: number;
  lastSeen: number;
  pageviews: number;
};

export type DailyActivity = {
  date: string;
  visitors: number;
  pageviews: number;
  walletConnections: number;
  sessionActions: number;
};

export type ActivityStorage = {
  mode: 'kv' | 'file' | 'memory';
  persistent: boolean;
  label: string;
  /** Owner-facing explanation when counts cannot be trusted yet. */
  hint?: string;
};

export type ActivitySnapshot = {
  generatedAt: number;
  online: number;
  visitors: OnlineVisitor[];
  stats: {
    online: number;
    uniqueVisitors24h: number;
    pageviewsToday: number;
    onlineWallets: number;
    walletConnectionsToday: number;
    sessionActionsToday: number;
  };
  daily: DailyActivity[];
  events: ActivityEvent[];
  storage: ActivityStorage;
};
