import React from 'react';
import { Zap, Shield, Cpu, Activity } from 'lucide-react';

export const Navbar: React.FC = () => {
  return (
    <header className="border-b border-slate-800 bg-slate-950/80 backdrop-blur-md sticky top-0 z-50 px-6 py-4">
      <div className="max-w-7xl mx-auto flex items-center justify-between">
        {/* Brand Logo & Name */}
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-emerald-500 via-teal-500 to-blue-600 p-0.5 shadow-lg shadow-emerald-500/20">
            <div className="h-full w-full bg-slate-950 rounded-[10px] flex items-center justify-center">
              <Zap className="h-5 w-5 text-emerald-400 fill-emerald-400/20" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-xl tracking-tight text-white">CALYX</span>
              <span className="text-[10px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                Tempo MPP Protocol
              </span>
            </div>
            <p className="text-xs text-slate-400">Autonomous Agent Work & Session Settlement</p>
          </div>
        </div>

        {/* Network & Live Metrics */}
        <div className="hidden md:flex items-center gap-6 text-xs text-slate-300">
          <div className="flex items-center gap-2 bg-slate-900/90 border border-slate-800 px-3 py-1.5 rounded-lg">
            <Activity className="h-4 w-4 text-emerald-400 animate-pulse" />
            <span className="text-slate-400">Tempo Mainnet:</span>
            <span className="font-medium text-white">400ms Finality</span>
          </div>

          <div className="flex items-center gap-2 bg-slate-900/90 border border-slate-800 px-3 py-1.5 rounded-lg">
            <Cpu className="h-4 w-4 text-blue-400" />
            <span className="text-slate-400">Fee Token:</span>
            <span className="font-medium text-white">USDC (Gas-Free)</span>
          </div>

          <div className="flex items-center gap-2 bg-slate-900/90 border border-slate-800 px-3 py-1.5 rounded-lg">
            <Shield className="h-4 w-4 text-purple-400" />
            <span className="text-slate-400">Compliance:</span>
            <span className="font-medium text-white">TIP-20 Memos</span>
          </div>
        </div>

        {/* Wallet Status Button */}
        <div className="flex items-center gap-3">
          <button className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-sm transition shadow-lg shadow-emerald-600/20">
            <div className="h-2 w-2 rounded-full bg-emerald-300 animate-ping" />
            Connected (Agent Requester)
          </button>
        </div>
      </div>
    </header>
  );
};
