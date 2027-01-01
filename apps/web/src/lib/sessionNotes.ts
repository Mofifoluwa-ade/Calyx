export type SessionNote = {
  sessionId: string;
  chainId: number;
  title: string;
  description: string;
  /** Random 32-byte salt committed with the public on-chain taskHash. */
  taskSalt?: string;
};

const KEY = 'calyx.sessionNotes';

function readAll(): SessionNote[] {
  if (typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? '[]') as SessionNote[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSessionNote(note: SessionNote) {
  const next = [note, ...readAll().filter((item) => item.sessionId.toLowerCase() !== note.sessionId.toLowerCase())].slice(0, 80);
  window.localStorage.setItem(KEY, JSON.stringify(next));
}

export function readSessionNote(sessionId: string) {
  return readAll().find((item) => item.sessionId.toLowerCase() === sessionId.toLowerCase()) ?? null;
}

export function readSessionNotes() {
  return readAll();
}

/** Remove every locally kept brief. On-chain sessions are untouched. */
export function clearSessionNotes() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Storage can be blocked in private mode; the UI still shows the in-memory list.
  }
}
