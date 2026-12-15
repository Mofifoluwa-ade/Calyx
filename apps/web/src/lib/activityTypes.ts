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
  'faucet_requested',
] as const;

export type ActivityEventType = (typeof ACTIVITY_EVENT_TYPES)[number];

export type ActivityEvent = {
  id: string;
  type: ActivityEventType;
  timestamp: number;
  visitorId: string;
  path: string;
  title?: string;
  wallet?: string;
  chainId?: number;
  label?: string;
  ref?: string;
};

export type OnlineVisitor = {
  id: string;
  path: string;
  wallet: string | null;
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
