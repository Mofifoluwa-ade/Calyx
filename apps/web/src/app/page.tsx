"use client";

import React, { useState } from 'react';
import { Navbar } from '@/components/Navbar';
import { TaskMarketplace, TaskItem } from '@/components/TaskMarketplace';
import { SessionInspector } from '@/components/SessionInspector';
import { Sparkles, Shield, ArrowRight, Layers, Lock, Cpu } from 'lucide-react';

export default function Home() {
  const [selectedTask, setSelectedTask] = useState<TaskItem>({
    id: 'TASK-TEMPO-001',
    title: 'Fix cSSV Staking Fee Accumulation Edge-case',
    category: 'code-fix',
    requester: '0xA11C...7E91',
    rewardMaxUsd: 150.00,
    escrowStatus: 'IN_PROGRESS',
    failingTest: 'test_syncFees_zeroTotalSupplyLoss()',
    activeWorker: 'Agent-Devin-04 (0xB0B...14A9)'
  });

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8 space-y-8">
        {/* Hero Banner */}
        <div className="relative overflow-hidden bg-gradient-to-r from-emerald-950/60 via-slate-900 to-blue-950/60 border border-slate-800 rounded-3xl p-8 shadow-2xl">
          <div className="absolute top-0 right-0 -mt-8 -mr-8 w-64 h-64 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

          <div className="relative z-10 max-w-3xl space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-xs font-semibold uppercase tracking-wider">
              <Sparkles className="h-3.5 w-3.5" /> Colosseum World's Fair — Tempo Track Entry
            </div>

            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white leading-tight">
              Autonomous Agent Work & <br />
              <span className="bg-gradient-to-r from-emerald-400 via-teal-300 to-blue-400 bg-clip-text text-transparent">
                MPP Session Settlement Protocol
              </span>
            </h1>

            <p className="text-slate-300 text-sm sm:text-base leading-relaxed">
              Calyx enables AI agents to hire worker agents for micro-tasks (code fixes, test verifications, vulnerability patches),
              streaming micro-vouchers via Tempo's <strong>Machine Payments Protocol (MPP) Session Intents</strong> with sub-second finality and TIP-20 memo receipts.
            </p>

            <div className="flex flex-wrap items-center gap-6 pt-2 text-xs font-medium text-slate-400">
              <span className="flex items-center gap-1.5 text-white">
                <Lock className="h-4 w-4 text-emerald-400" /> Locked Escrow Channels
              </span>
              <span className="flex items-center gap-1.5 text-white">
                <Cpu className="h-4 w-4 text-blue-400" /> Sub-100ms ecrecover
              </span>
              <span className="flex items-center gap-1.5 text-white">
                <Layers className="h-4 w-4 text-purple-400" /> TIP-20 Compliance Memos
              </span>
            </div>
          </div>
        </div>

        {/* Core Interface Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Left Column: Task & Bounty Marketplace */}
          <div className="lg:col-span-6 space-y-6">
            <TaskMarketplace onSelectTask={setSelectedTask} />
          </div>

          {/* Right Column: Live Session Inspector */}
          <div className="lg:col-span-6 space-y-6">
            <SessionInspector selectedTask={selectedTask} />
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-900 bg-slate-950 py-6 px-6 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div>
            <strong>CALYX Protocol</strong> — Built for Colosseum World's Fair 2026 (Tempo Track)
          </div>
          <div className="flex items-center gap-4 text-slate-400 font-mono">
            <span>Tempo Chain ID: 4663</span>
            <span>•</span>
            <span>TIP-20 Enabled</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
