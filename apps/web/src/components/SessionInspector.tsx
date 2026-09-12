"use client";

import React, { useState, useEffect } from 'react';
import { Activity, ShieldCheck, Zap, Lock, DollarSign, Cpu, Layers, FileCheck } from 'lucide-react';
import type { TaskItem } from './TaskMarketplace';

interface VoucherLog {
  sequenceNumber: number;
  incrementUsd: number;
  cumulativeUsd: number;
  signature: string;
  timestamp: string;
  verified: boolean;
}

export const SessionInspector: React.FC<{ selectedTask: TaskItem }> = ({ selectedTask }) => {
  const [cumulativeAmount, setCumulativeAmount] = useState<number>(45.00);
  const [sequenceNumber, setSequenceNumber] = useState<number>(3);
  const [vouchers, setVouchers] = useState<VoucherLog[]>([
    {
      sequenceNumber: 1,
      incrementUsd: 15.00,
      cumulativeUsd: 15.00,
      signature: '0x8f1e9c2a...4b0d',
      timestamp: '03:04:12.102',
      verified: true
    },
    {
      sequenceNumber: 2,
      incrementUsd: 15.00,
      cumulativeUsd: 30.00,
      signature: '0x3a4b91e0...7d82',
      timestamp: '03:04:12.485',
      verified: true
    },
    {
      sequenceNumber: 3,
      incrementUsd: 15.00,
      cumulativeUsd: 45.00,
      signature: '0x992c10fa...1e44',
      timestamp: '03:04:12.890',
      verified: true
    }
  ]);
  const [isStreaming, setIsStreaming] = useState<boolean>(true);
  const [tip20Memo, setTip20Memo] = useState<string>('CALYX_VERIFIED_TASK_PASSED_SESSION_001');

  // Interactive step button to simulate live voucher streaming
  const simulateMicroVoucher = () => {
    if (cumulativeAmount >= selectedTask.rewardMaxUsd) return;

    const nextSeq = sequenceNumber + 1;
    const nextCumulative = Math.min(selectedTask.rewardMaxUsd, cumulativeAmount + 15.00);
    const now = new Date();
    const timeStr = `${now.toTimeString().split(' ')[0]}.${now.getMilliseconds()}`;

    const newVoucher: VoucherLog = {
      sequenceNumber: nextSeq,
      incrementUsd: 15.00,
      cumulativeUsd: nextCumulative,
      signature: `0x${Math.random().toString(16).substring(2, 10)}...${Math.random().toString(16).substring(2, 6)}`,
      timestamp: timeStr,
      verified: true
    };

    setSequenceNumber(nextSeq);
    setCumulativeAmount(nextCumulative);
    setVouchers((prev) => [newVoucher, ...prev]);
  };

  const progressPercent = Math.min(100, (cumulativeAmount / selectedTask.rewardMaxUsd) * 100);

  return (
    <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Zap className="h-5 w-5 text-emerald-400" />
              Tempo MPP Session Inspector
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Session Intent ID: <span className="font-mono text-emerald-400">0xSESSION_TEMPO_{selectedTask.id.replace('-', '_')}</span>
          </p>
        </div>

        <button
          onClick={simulateMicroVoucher}
          disabled={cumulativeAmount >= selectedTask.rewardMaxUsd}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-medium text-xs shadow-lg shadow-emerald-500/20 disabled:opacity-50 transition"
        >
          <Zap className="h-4 w-4 fill-current" />
          Simulate Worker Voucher (+ $15.00)
        </button>
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {/* Metric 1: Deposit Capacity */}
        <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
          <div className="text-xs text-slate-400 flex items-center gap-1.5 mb-1">
            <Lock className="h-3.5 w-3.5 text-blue-400" /> Max Deposit Locked
          </div>
          <div className="text-xl font-bold font-mono text-white">${selectedTask.rewardMaxUsd.toFixed(2)}</div>
          <div className="text-[10px] text-slate-500 mt-1">Token: USDC (Tempo TIP-20)</div>
        </div>

        {/* Metric 2: Claimed Voucher Stream */}
        <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
          <div className="text-xs text-slate-400 flex items-center gap-1.5 mb-1">
            <DollarSign className="h-3.5 w-3.5 text-emerald-400" /> Streamed Vouchers
          </div>
          <div className="text-xl font-bold font-mono text-emerald-400">${cumulativeAmount.toFixed(2)}</div>
          <div className="text-[10px] text-slate-500 mt-1">Sequence Count: #{sequenceNumber}</div>
        </div>

        {/* Metric 3: Verification Latency */}
        <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
          <div className="text-xs text-slate-400 flex items-center gap-1.5 mb-1">
            <Cpu className="h-3.5 w-3.5 text-purple-400" /> Signature Latency
          </div>
          <div className="text-xl font-bold font-mono text-purple-300">42 ms</div>
          <div className="text-[10px] text-slate-500 mt-1">Off-chain ecrecover</div>
        </div>

        {/* Metric 4: Protocol Fee */}
        <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
          <div className="text-xs text-slate-400 flex items-center gap-1.5 mb-1">
            <Layers className="h-3.5 w-3.5 text-amber-400" /> Protocol Take-Rate
          </div>
          <div className="text-xl font-bold font-mono text-amber-300">1.5% (150 BPS)</div>
          <div className="text-[10px] text-slate-500 mt-1">Fee: ${(cumulativeAmount * 0.015).toFixed(2)}</div>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs text-slate-300 font-mono">
          <span>Session Deposit Capacity Utilized</span>
          <span>{progressPercent.toFixed(0)}% (${cumulativeAmount.toFixed(2)} / ${selectedTask.rewardMaxUsd.toFixed(2)})</span>
        </div>
        <div className="w-full h-3 bg-slate-950 rounded-full overflow-hidden border border-slate-800 p-0.5">
          <div
            className="h-full bg-gradient-to-r from-emerald-500 via-teal-400 to-blue-500 rounded-full transition-all duration-300 shadow-sm shadow-emerald-500/50"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* TIP-20 Memo Decoder */}
      <div className="bg-slate-950/90 p-4 rounded-xl border border-slate-800 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
            <FileCheck className="h-4 w-4 text-emerald-400" /> Tempo TIP-20 Memo Payload
          </span>
          <span className="text-[10px] font-mono text-slate-500">transferWithMemo()</span>
        </div>
        <div className="bg-slate-900 px-3 py-2 rounded-lg border border-slate-800 font-mono text-xs text-emerald-300 break-all">
          {tip20Memo}
        </div>
      </div>

      {/* Live Voucher Log Stream */}
      <div className="space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
          <Activity className="h-3.5 w-3.5 text-emerald-400" />
          Live Signed Voucher Stream (Off-chain Sub-100ms)
        </h3>

        <div className="bg-slate-950 rounded-xl border border-slate-800 overflow-hidden text-xs font-mono">
          <div className="grid grid-cols-12 gap-2 bg-slate-900/90 p-3 text-slate-400 font-semibold border-b border-slate-800">
            <div className="col-span-2">SEQ #</div>
            <div className="col-span-3">VOUCHER AMT</div>
            <div className="col-span-3">CUMULATIVE</div>
            <div className="col-span-3">SIGNATURE</div>
            <div className="col-span-1 text-right">VERIFIED</div>
          </div>

          <div className="divide-y divide-slate-800/60 max-h-48 overflow-y-auto">
            {vouchers.map((v) => (
              <div key={v.sequenceNumber} className="grid grid-cols-12 gap-2 p-3 text-slate-200 hover:bg-slate-900/50 transition">
                <div className="col-span-2 text-slate-400">#{v.sequenceNumber}</div>
                <div className="col-span-3 font-semibold text-emerald-400">+${v.incrementUsd.toFixed(2)}</div>
                <div className="col-span-3 font-bold text-white">${v.cumulativeUsd.toFixed(2)}</div>
                <div className="col-span-3 text-slate-400 text-[11px] truncate">{v.signature}</div>
                <div className="col-span-1 text-right flex justify-end">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
