import type { ReactNode } from 'react';

export function Arrow() {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="lp-arrow">
      <path d="M2 10l8-8M3.5 2H10v6.5" />
    </svg>
  );
}

/** `good` is done and `now` is moving; the other two are neither. */
export type Status = 'good' | 'now' | 'plain' | 'mute';

const DOT: Record<Status, string> = {
  good: 'var(--lp-good)',
  now: 'var(--lp-now)',
  plain: 'var(--lp-soft)',
  mute: 'var(--lp-mute)',
};

export function Dot({ status }: { status: Status }) {
  return <span aria-hidden="true" className="lp-dot" style={{ backgroundColor: DOT[status] }} />;
}

export function Chip({ status, children }: { status?: Status; children: ReactNode }) {
  return (
    <span className="lp-chip">
      {status ? <Dot status={status} /> : null}
      {children}
    </span>
  );
}
