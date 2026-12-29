'use client';

import { useEffect, useRef, type CSSProperties } from 'react';
import { Logo } from './logo';
import { Arrow } from './parts';

/**
 * The header's links on a small screen, as a sheet over the whole page.
 *
 * A native modal `<dialog>`: the browser keeps focus inside, closes it on Escape
 * and gives focus back to the button.
 */
export function Menu({ links, action }: { links: Array<[label: string, href: string]>; action: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();

  // On a wider screen the sheet is hidden, and an open one would still hold the page.
  useEffect(() => {
    const wide = matchMedia('(width >= 64rem)');
    const onChange = () => wide.matches && dialog.current?.close();
    wide.addEventListener('change', onChange);
    return () => wide.removeEventListener('change', onChange);
  }, []);

  return (
    <div className="lg:hidden">
      <button
        type="button"
        aria-label="Open menu"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
        className="relative grid size-11 cursor-pointer place-items-center rounded-full bg-(--lp-ink) text-(--lp-cream)"
      >
        <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="size-4">
          <path d="M1 5h14M1 11h14" />
        </svg>
      </button>
      <dialog ref={dialog} aria-label="Menu" className="lp-menu">
        <div className="lp-wrap flex h-full flex-col overflow-y-auto pt-4 pb-8 md:pt-6">
          <div className="flex items-center justify-between">
            <Logo />
            <button
              type="button"
              aria-label="Close menu"
              onClick={close}
              className="grid size-11 cursor-pointer place-items-center rounded-full bg-(--lp-ink) text-(--lp-cream)"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="size-4">
                <path d="M3 3l10 10M13 3L3 13" />
              </svg>
            </button>
          </div>
          <ul className="my-auto py-8">
            {links.map(([label, href], index) => (
              <li key={href} style={{ '--i': index } as CSSProperties} className="border-b border-(--lp-line) first:border-t">
                <a href={href} onClick={close} className="lp-headline block py-4 text-[2.5rem]!">
                  {label}
                </a>
              </li>
            ))}
          </ul>
          <a href="/register" onClick={close} className="lp-btn lp-btn-large">
            {action} <Arrow />
          </a>
        </div>
      </dialog>
    </div>
  );
}
