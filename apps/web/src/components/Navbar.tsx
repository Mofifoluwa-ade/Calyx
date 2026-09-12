"use client";

import React from 'react';

export const Navbar: React.FC = () => {
  return (
    <nav>
      <div className="brand">
        <div className="mark">⌁</div> calyx
      </div>
      <div className="nav-right">
        <a>Workspaces</a>
        <a>Activity</a>
        <a>Docs</a>
        <div className="status">
          <span className="dot"></span> Agent online
        </div>
      </div>
    </nav>
  );
};
