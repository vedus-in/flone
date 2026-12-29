import type { ReactNode } from 'react';
import bed from './bed.avif';
import bedSmall from './bed-small.avif';
import { Scene } from './scene';
import { Shoal } from './shoal';
import { Ticket } from './ticket';

/** The bottom of the lagoon, where the leg that ran down the page stands. */
export function Bed({ children }: { children: ReactNode }) {
  return (
    <section className="lp-bottom">
      <div aria-hidden="true" className="lp-bed">
        <Scene small={bedSmall} large={bed} />
        <Shoal size="many" />
        <div className="lp-foot" />
        <div data-state="todo" className="lp-first">
          <Ticket id="ENG-1" task="Your first card" state="todo" />
        </div>
      </div>
      <div className="lp-wrap">{children}</div>
    </section>
  );
}
