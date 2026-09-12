"use client";

import React from 'react';

export const Navbar: React.FC = () => {
  return (
    <nav className="h-[88px] flex items-center justify-between border-b border-[var(--line)]">
      {/* Brand */}
      <div className="brand flex items-center gap-[12px] text-[21px] font-extrabold tracking-[-0.06em]">
        <div className="mark w-[34px] h-[34px] rounded-[12px] bg-[var(--deep)] text-[#c9f4d2] grid place-items-center text-[22px] shadow-[inset_0_0_0_1px_#315a51]">
          ⌁
        </div>
        calyx
      </div>

      {/* Nav Right Links & Status */}
      <div className="nav-right flex items-center gap-[27px] text-[13px] font-bold text-[#66706d] tracking-normal">
        <a href="#workspaces" className="hover:text-[var(--ink)] transition">Workspaces</a>
        <a href="#activity" className="hover:text-[var(--ink)] transition">Activity</a>
        <a href="#docs" className="hover:text-[var(--ink)] transition">Docs</a>
        
        <div className="status flex items-center gap-[8px] text-[var(--deep)] bg-[#e1f5e5] px-[13px] py-[9px] rounded-full">
          <span className="dot w-[7px] h-[7px] bg-[#37a667] rounded-full shadow-[0_0_0_3px_rgba(55,166,103,0.13)]" />
          Agent online
        </div>
      </div>
    </nav>
  );
};
