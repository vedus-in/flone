import type { ReactNode } from 'react';

/** Flone's own mark, the three bars of `icon.svg`. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="3 5 26 22" aria-hidden="true" fill="currentColor" className={className}>
      <rect x="3" y="5" width="6" height="22" rx="2" />
      <rect x="13" y="5" width="6" height="16" rx="2" />
      <rect x="23" y="5" width="6" height="11" rx="2" />
    </svg>
  );
}

export function Arrow() {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" className="lp-arrow">
      <path d="M1.5 10.5l9-9M3 1.5h7.5V9" />
    </svg>
  );
}

export type Status = 'good' | 'now' | 'plain' | 'mute';

const DOT: Record<Status, string> = {
  good: 'var(--lp-good)',
  now: 'var(--lp-now)',
  plain: 'var(--lp-plain)',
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
