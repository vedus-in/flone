'use client';

import { useCallback, useEffect, useRef, type ReactNode } from 'react';

import { DismissContext } from '@/components/dismiss-context';

/**
 * A `<details>` that behaves like a menu: a press outside it or Escape closes
 * it, which the bare element does for neither.
 *
 * Still a `<details>`, so it opens before hydration, and still exclusive with
 * others sharing its `name`.
 */
export function DetailsMenu({
  name,
  className,
  children,
}: {
  name?: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);

  // Focus inside the panel would be lost with it, so it goes back to the trigger.
  const dismiss = useCallback(() => {
    const menu = ref.current;
    if (!menu?.open) return;
    const hadFocus = menu.contains(document.activeElement);
    menu.open = false;
    if (hadFocus) menu.querySelector('summary')?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (!ref.current?.contains(event.target as Node)) dismiss();
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented) dismiss();
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [dismiss]);

  return (
    <details ref={ref} name={name} className={className}>
      <DismissContext.Provider value={dismiss}>{children}</DismissContext.Provider>
    </details>
  );
}
