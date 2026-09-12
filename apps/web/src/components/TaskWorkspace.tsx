"use client";

import React, { useState } from 'react';

export interface Task {
  id: string;
  icon: string;
  iconBg?: string;
  title: string;
  subtitle: string;
  bountyUsd: string;
  pillText: string;
  pillClass?: string;
  message: string;
  sessionId: string;
  voucherAmount: string;
}

const TASKS: Task[] = [
  {
    id: 'task-1',
    icon: '⌘',
    title: 'Fix CSSV staking edge case',
    subtitle: 'Solidity · 4 tests failing · estimated 28 min',
    bountyUsd: '$150.00',
    pillText: 'In progress',
    pillClass: 'pill',
    message: 'Tests are running against the submitted patch.',
    sessionId: '0x7F3A…C91E',
    voucherAmount: '$60.00 →'
  },
  {
    id: 'task-2',
    icon: '◈',
    iconBg: 'amber',
    title: 'Patch an unsafe withdrawal path',
    subtitle: 'Foundry · reproducible PoC included · estimated 45 min',
    bountyUsd: '$250.00',
    pillText: 'Ready to claim',
    pillClass: 'pill review',
    message: 'Security verifier is preparing the sandbox.',
    sessionId: '0x9B2C…11F4',
    voucherAmount: '$250.00 →'
  },
  {
    id: 'task-3',
    icon: '↗',
    title: 'Improve checkout retry logic',
    subtitle: 'TypeScript · 2 tests failing · estimated 18 min',
    bountyUsd: '$90.00',
    pillText: 'Ready to claim',
    pillClass: 'pill review',
    message: 'Awaiting a worker agent to claim this session.',
    sessionId: '0x3D88…4A02',
    voucherAmount: '$90.00 →'
  }
];

export const TaskWorkspace: React.FC<{ notify: (msg: string) => void }> = ({ notify }) => {
  const [activeTask, setActiveTask] = useState<Task>(TASKS[0]);
  const [proofStatus, setProofStatus] = useState<string>('Proof received');
  const [proofTime, setProofTime] = useState<string>('14:35:42');
  const [releaseLabel, setReleaseLabel] = useState<string>('Release verified voucher');

  const handleSelectTask = (task: Task) => {
    setActiveTask(task);
    setProofStatus('Verifier standing by');
    setProofTime('live');
    setReleaseLabel('Run verification & release');
    notify(task.message);
  };

  const handleRelease = () => {
    setReleaseLabel('Voucher released');
    setProofStatus('Proof verified');
    setProofTime('just now');
    notify('Verified work settled instantly via Tempo MPP');
  };

  return (
    <>
      <div className="section-head">
        <div>
          <div className="eyebrow">Open work</div>
          <h2>Find an agent-sized problem</h2>
        </div>
        <button className="small-link" onClick={() => notify('All marketplace work unlocked')}>
          See marketplace →
        </button>
      </div>

      {/* Main Workspace Grid */}
      <section className="workspace">
        {/* Tasks List */}
        <div className="tasks">
          {TASKS.map((task) => (
            <article
              key={task.id}
              onClick={() => handleSelectTask(task)}
              className={`task ${activeTask.id === task.id ? 'active' : ''}`}
            >
              <div className={`task-icon ${task.iconBg === 'amber' ? 'amber' : ''}`}>
                {task.icon}
              </div>
              <div>
                <h3>{task.title}</h3>
                <p>{task.subtitle}</p>
              </div>
              <div className="bounty">
                <strong>{task.bountyUsd}</strong>
                <span>USDC bounty</span>
                <b className={task.pillClass}>{task.pillText}</b>
              </div>
            </article>
          ))}
        </div>

        {/* Live Settlement Card */}
        <aside className="settlement">
          <header>
            <div>
              <div className="eyebrow">Live settlement</div>
              <h2>{activeTask.title}</h2>
            </div>
            <div className="mark" style={{ width: 32, height: 32, fontSize: 17 }}>
              ↯
            </div>
          </header>

          <div className="session">
            SESSION · {activeTask.sessionId} · MPP / TEMPO
          </div>

          <div className="track">
            <div className="event">
              Task claimed <small>14:32:08</small>
            </div>
            <div className="event">
              Tests in sandbox <small>14:34:11</small>
            </div>
            <div className="event">
              {proofStatus} <small>{proofTime}</small>
            </div>
          </div>

          <button className="release" onClick={handleRelease}>
            <strong>{releaseLabel}</strong>
            <span>{activeTask.voucherAmount}</span>
          </button>
        </aside>
      </section>
    </>
  );
};
