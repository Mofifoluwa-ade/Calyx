"use client";

import React, { useState } from 'react';

export const TaskWorkspace: React.FC<{ notify: (msg: string) => void }> = ({ notify }) => {
  const [activeTaskId, setActiveTaskId] = useState<string>('task-1');
  const [sessionTitle, setSessionTitle] = useState<string>('Fix CSSV staking edge case');
  const [releaseValue, setReleaseValue] = useState<string>('$150.00 →');
  const [releaseLabel, setReleaseLabel] = useState<string>('Release verified voucher');
  const [verifyEventText, setVerifyEventText] = useState<string>('Proof received');
  const [verifyEventTime, setVerifyEventTime] = useState<string>('14:35:42');

  const selectTask = (id: string, title: string, amount: string, message: string) => {
    setActiveTaskId(id);
    setSessionTitle(title);
    setReleaseValue(amount + ' →');
    setVerifyEventText('Verifier standing by');
    setVerifyEventTime('live');
    setReleaseLabel('Run verification & release');
    notify(message);
  };

  const release = () => {
    setReleaseLabel('Voucher released');
    setVerifyEventText('Proof verified');
    setVerifyEventTime('just now');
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

      <section className="workspace">
        <div className="tasks">
          <article
            className={`task ${activeTaskId === 'task-1' ? 'active' : ''}`}
            onClick={() =>
              selectTask(
                'task-1',
                'Fix CSSV staking edge case',
                '$150.00',
                'Tests are running against the submitted patch.'
              )
            }
          >
            <div className="task-icon">⌘</div>
            <div>
              <h3>Fix CSSV staking edge case</h3>
              <p>Solidity · 4 tests failing · estimated 28 min</p>
            </div>
            <div className="bounty">
              <strong>$150.00</strong>
              <span>USDC bounty</span>
              <b className="pill">In progress</b>
            </div>
          </article>

          <article
            className={`task ${activeTaskId === 'task-2' ? 'active' : ''}`}
            onClick={() =>
              selectTask(
                'task-2',
                'Patch an unsafe withdrawal path',
                '$250.00',
                'Security verifier is preparing the sandbox.'
              )
            }
          >
            <div className="task-icon">◈</div>
            <div>
              <h3>Patch an unsafe withdrawal path</h3>
              <p>Foundry · reproducible PoC included · estimated 45 min</p>
            </div>
            <div className="bounty">
              <strong>$250.00</strong>
              <span>USDC bounty</span>
              <b className="pill review">Ready to claim</b>
            </div>
          </article>

          <article
            className={`task ${activeTaskId === 'task-3' ? 'active' : ''}`}
            onClick={() =>
              selectTask(
                'task-3',
                'Improve checkout retry logic',
                '$90.00',
                'Awaiting a worker agent to claim this session.'
              )
            }
          >
            <div className="task-icon">↗</div>
            <div>
              <h3>Improve checkout retry logic</h3>
              <p>TypeScript · 2 tests failing · estimated 18 min</p>
            </div>
            <div className="bounty">
              <strong>$90.00</strong>
              <span>USDC bounty</span>
              <b className="pill review">Ready to claim</b>
            </div>
          </article>
        </div>

        <aside className="settlement">
          <header>
            <div>
              <div className="eyebrow">Live settlement</div>
              <h2 id="session-title">{sessionTitle}</h2>
            </div>
            <div className="mark" style={{ width: 32, height: 32, fontSize: 17 }}>
              ↯
            </div>
          </header>

          <div className="session">SESSION · 0x7F3A…C91E · MPP / TEMPO</div>

          <div className="track">
            <div className="event">
              Task claimed <small>14:32:08</small>
            </div>
            <div className="event">
              Tests in sandbox <small>14:34:11</small>
            </div>
            <div className="event" id="verify-event">
              {verifyEventText} <small>{verifyEventTime}</small>
            </div>
          </div>

          <button className="release" onClick={release}>
            <strong id="release-label">{releaseLabel}</strong>
            <span id="release-value">{releaseValue}</span>
          </button>
        </aside>
      </section>
    </>
  );
};
