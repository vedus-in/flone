'use client';

import { IconMenu } from '@/components/icons';
import { OPEN_NAV_EVENT } from '@/lib/shell-events';

/** The hamburger in a `PageBar` on narrow screens; opens the shell's drawer. */
export function NavToggle() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_NAV_EVENT))}
      aria-label="Open navigation"
      className="relative -ms-1 grid size-7 shrink-0 place-items-center rounded-md text-tertiary transition-colors outline-focus-ring hover:bg-secondary hover:text-primary focus-visible:outline-2 lg:hidden"
    >
      <IconMenu />
      {/* Something is unread in the inbox. The shell says so on its root element. */}
      <span
        aria-hidden="true"
        className="absolute end-0.5 top-0.5 hidden size-2 rounded-full bg-brand-solid in-data-unread:block"
      />
    </button>
  );
}
