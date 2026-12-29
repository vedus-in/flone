import type { ReactNode } from 'react';
import { Lagoon } from './lagoon';

/**
 * A lagoon with the logo's bird standing in it on one leg. Everything below the
 * hero is under the water, so the leg goes on down the page (`.lp-stem`) to the
 * bed at the end of it (`Bed`).
 */
export function Hero({ children }: { children: ReactNode }) {
  return (
    <section className="lp-hero">
      <div className="lp-wrap">{children}</div>
      <Lagoon />
    </section>
  );
}
