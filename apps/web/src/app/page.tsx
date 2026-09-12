"use client";

import React, { useState } from 'react';
import { Navbar } from '@/components/Navbar';
import { HeroAndBalance } from '@/components/HeroAndBalance';
import { TaskWorkspace } from '@/components/TaskWorkspace';
import { LedgerAndWhy } from '@/components/LedgerAndWhy';

export default function Home() {
  const [toastMessage, setToastMessage] = useState<string>('');
  const [showToast, setShowToast] = useState<boolean>(false);

  const notify = (message: string) => {
    setToastMessage(message);
    setShowToast(true);
    setTimeout(() => {
      setShowToast(false);
    }, 2600);
  };

  return (
    <main className="shell">
      <Navbar />
      <HeroAndBalance notify={notify} />
      <TaskWorkspace notify={notify} />
      <LedgerAndWhy />

      {/* Floating Toast Notification */}
      <div className={`toast ${showToast ? 'show' : ''}`}>
        {toastMessage}
      </div>
    </main>
  );
}
