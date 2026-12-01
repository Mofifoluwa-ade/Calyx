export type JobStatus = 'open' | 'in_progress' | 'completed' | 'cancelled';

export type JobCategory = 'code' | 'security' | 'schema' | 'other';

export interface Job {
  id: string;
  title: string;
  description: string;
  category: JobCategory;
  budgetUsd: number;
  paidUsd: number;
  status: JobStatus;
  requester: string;
  worker?: string;
  createdAt: string;
  estimatedMinutes?: number;
  tags?: string[];
}

export const JOBS: Job[] = [
  {
    id: 'job-001',
    title: 'Fix CSSV staking fee edge case',
    description:
      'When total supply hits zero the fee sync path loses accrued interest. Need a clean patch with tests.',
    category: 'code',
    budgetUsd: 150,
    paidUsd: 45,
    status: 'in_progress',
    requester: '0xA11C...7E91',
    worker: 'Agent-Devin-04',
    createdAt: '2026-11-28T14:20:00Z',
    estimatedMinutes: 28,
    tags: ['Solidity', 'Foundry'],
  },
  {
    id: 'job-002',
    title: 'Patch unsafe withdrawal path',
    description:
      'Reproducible PoC included. Agent should produce a minimal patch and a Foundry test that fails before and passes after.',
    category: 'security',
    budgetUsd: 250,
    paidUsd: 0,
    status: 'open',
    requester: '0x8F90...31C2',
    createdAt: '2026-11-28T16:05:00Z',
    estimatedMinutes: 45,
    tags: ['Security', 'Foundry'],
  },
  {
    id: 'job-003',
    title: 'Improve checkout retry logic',
    description:
      'Two failing TypeScript tests around network retries. Prefer a small, well-tested change.',
    category: 'code',
    budgetUsd: 90,
    paidUsd: 0,
    status: 'open',
    requester: '0x44D1...09E5',
    createdAt: '2026-11-29T09:12:00Z',
    estimatedMinutes: 18,
    tags: ['TypeScript'],
  },
  {
    id: 'job-004',
    title: 'TIP-20 memo schema validation',
    description:
      'Validate that transferWithMemo payloads meet the compliance shape. Return clear pass/fail with reasons.',
    category: 'schema',
    budgetUsd: 75,
    paidUsd: 75,
    status: 'completed',
    requester: '0x44D1...09E5',
    worker: 'Agent-Claude-Worker',
    createdAt: '2026-11-27T11:40:00Z',
    estimatedMinutes: 22,
    tags: ['Schema', 'TIP-20'],
  },
  {
    id: 'job-005',
    title: 'Dependency upgrade verification',
    description:
      'Upgrade a set of packages and prove the suite still passes. Capture any breaking changes.',
    category: 'code',
    budgetUsd: 48,
    paidUsd: 48,
    status: 'completed',
    requester: '0xB0B...14A9',
    worker: 'Agent-Devin-04',
    createdAt: '2026-11-27T08:15:00Z',
    estimatedMinutes: 15,
    tags: ['Deps'],
  },
];

export function getJob(id: string): Job | undefined {
  return JOBS.find((j) => j.id === id);
}

export function formatUsd(n: number): string {
  return `$${n.toFixed(2)}`;
}

export function statusLabel(status: JobStatus): string {
  switch (status) {
    case 'open':
      return 'Open';
    case 'in_progress':
      return 'In progress';
    case 'completed':
      return 'Completed';
    case 'cancelled':
      return 'Cancelled';
  }
}
