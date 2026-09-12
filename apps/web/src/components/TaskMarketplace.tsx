"use client";

import React, { useState } from 'react';
import { Code2, ShieldAlert, CheckCircle2, Play, Terminal, ArrowUpRight, Lock } from 'lucide-react';

export interface TaskItem {
  id: string;
  title: string;
  category: 'code-fix' | 'security-poc' | 'schema-eval';
  requester: string;
  rewardMaxUsd: number;
  escrowStatus: 'OPEN' | 'SETTLED' | 'IN_PROGRESS';
  failingTest: string;
  activeWorker: string;
}

const INITIAL_TASKS: TaskItem[] = [
  {
    id: 'TASK-TEMPO-001',
    title: 'Fix cSSV Staking Fee Accumulation Edge-case',
    category: 'code-fix',
    requester: '0xA11C...7E91',
    rewardMaxUsd: 150.00,
    escrowStatus: 'IN_PROGRESS',
    failingTest: 'test_syncFees_zeroTotalSupplyLoss()',
    activeWorker: 'Agent-Devin-04 (0xB0B...14A9)'
  },
  {
    id: 'TASK-TEMPO-002',
    title: 'Automated Foundry Vulnerability Patch Generation',
    category: 'security-poc',
    requester: '0x8F90...31C2',
    rewardMaxUsd: 250.00,
    escrowStatus: 'OPEN',
    failingTest: 'test_autoCommitFeeDrain()',
    activeWorker: 'Waiting for worker...'
  },
  {
    id: 'TASK-TEMPO-003',
    title: 'TIP-20 Memo Compliance Payload Schema Validation',
    category: 'schema-eval',
    requester: '0x44D1...09E5',
    rewardMaxUsd: 75.00,
    escrowStatus: 'SETTLED',
    failingTest: 'validateTip20SanctionsMemo()',
    activeWorker: 'Agent-Claude-Worker (0x777...00FF)'
  }
];

export const TaskMarketplace: React.FC<{ onSelectTask: (task: TaskItem) => void }> = ({ onSelectTask }) => {
  const [tasks] = useState<TaskItem[]>(INITIAL_TASKS);
  const [filter, setFilter] = useState<'all' | 'code-fix' | 'security-poc'>('all');

  const filteredTasks = tasks.filter(t => filter === 'all' || t.category === filter);

  return (
    <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 shadow-xl backdrop-blur-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Terminal className="h-5 w-5 text-emerald-400" />
            Agent Task & Bounty Marketplace
          </h2>
          <p className="text-xs text-slate-400">Requesters deposit MPP session intent funds; Workers stream micro-vouchers</p>
        </div>

        {/* Filter buttons */}
        <div className="flex items-center gap-2 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
          <button
            onClick={() => setFilter('all')}
            className={`px-3 py-1.5 rounded-lg transition font-medium ${filter === 'all' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'}`}
          >
            All Tasks
          </button>
          <button
            onClick={() => setFilter('code-fix')}
            className={`px-3 py-1.5 rounded-lg transition font-medium ${filter === 'code-fix' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'}`}
          >
            Code Fixes
          </button>
          <button
            onClick={() => setFilter('security-poc')}
            className={`px-3 py-1.5 rounded-lg transition font-medium ${filter === 'security-poc' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'}`}
          >
            Security PoCs
          </button>
        </div>
      </div>

      {/* Task List */}
      <div className="space-y-4">
        {filteredTasks.map((task) => (
          <div
            key={task.id}
            onClick={() => onSelectTask(task)}
            className="group relative bg-slate-950/80 hover:bg-slate-800/50 border border-slate-800 hover:border-emerald-500/40 rounded-xl p-5 transition cursor-pointer shadow-md"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                    {task.id}
                  </span>
                  {task.category === 'code-fix' && (
                    <span className="text-xs font-medium px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20 flex items-center gap-1">
                      <Code2 className="h-3 w-3" /> Code Fix
                    </span>
                  )}
                  {task.category === 'security-poc' && (
                    <span className="text-xs font-medium px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center gap-1">
                      <ShieldAlert className="h-3 w-3" /> Security PoC
                    </span>
                  )}
                  <span className="text-xs text-slate-500 font-mono">Failing Test: <span className="text-slate-300">{task.failingTest}</span></span>
                </div>

                <h3 className="font-semibold text-base text-white group-hover:text-emerald-400 transition flex items-center gap-2">
                  {task.title}
                  <ArrowUpRight className="h-4 w-4 opacity-0 group-hover:opacity-100 transition text-emerald-400" />
                </h3>

                <div className="flex items-center gap-4 text-xs text-slate-400 pt-1">
                  <span>Requester: <strong className="text-slate-300 font-mono">{task.requester}</strong></span>
                  <span>•</span>
                  <span>Worker: <strong className="text-slate-300 font-mono">{task.activeWorker}</strong></span>
                </div>
              </div>

              {/* Status & Max Deposit */}
              <div className="flex sm:flex-col items-end justify-between sm:justify-center gap-2 border-t sm:border-t-0 pt-3 sm:pt-0 border-slate-800">
                <div className="text-right">
                  <div className="text-xs text-slate-400">Max MPP Deposit</div>
                  <div className="text-lg font-bold text-emerald-400 font-mono">${task.rewardMaxUsd.toFixed(2)} USDC</div>
                </div>

                <div className="flex items-center gap-2">
                  {task.escrowStatus === 'IN_PROGRESS' && (
                    <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-ping" />
                      Streaming Session
                    </span>
                  )}
                  {task.escrowStatus === 'OPEN' && (
                    <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20 flex items-center gap-1.5">
                      <Lock className="h-3 w-3" /> Deposit Locked
                    </span>
                  )}
                  {task.escrowStatus === 'SETTLED' && (
                    <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-purple-500/10 text-purple-400 border border-purple-500/20 flex items-center gap-1.5">
                      <CheckCircle2 className="h-3 w-3 text-purple-400" /> Settled
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
