import type { ReactNode } from 'react';
import { Flock } from './flock';

/** Text on open water, and beside it (on a phone, under it) the flock taking off. */
export function Hero({ children }: { children: ReactNode }) {
  return (
    <section className="lp-hero">
      <div className="lp-wrap lp-hero-text">{children}</div>
      <Flock />
    </section>
  );
}
