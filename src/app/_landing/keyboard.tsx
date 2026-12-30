'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';

/** A shortcut: the word on the key, and what the app calls it. */
type Shortcut = [key: string, legend: string];

/* The app's own shortcuts. `SHORTCUT_GROUPS` in `(app)/command-menu.tsx` is the
   list this has to agree with. */
const PRESS: Record<string, Shortcut> = {
  c: ['New issue', 'Create new issue'],
  s: ['Status', 'Change status'],
  p: ['Priority', 'Change priority'],
  a: ['Assign', 'Assign'],
  l: ['Labels', 'Add labels'],
  j: ['Down', 'Move down the list'],
  k: ['Up', 'Move up the list'],
  g: ['Go to', 'Go to…'],
  '/': ['Search', 'Search'],
  enter: ['Open', 'Open focused issue'],
};
const GO: Record<string, Shortcut> = {
  i: ['Issues', 'Go to issues'],
  f: ['Focus', 'Go to my focus'],
  m: ['Mine', 'Go to my issues'],
  a: ['Active', 'Go to active issues'],
  b: ['Backlog', 'Go to backlog'],
  e: ['All', 'Go to all project issues'],
  v: ['This cycle', 'Go to current cycle'],
  c: ['Cycles', 'Go to cycles'],
  k: ['Boards', 'Go to boards'],
  d: ['Docs', 'Go to documents'],
  h: ['Home', 'Go to project home'],
  w: ['Projects', 'Go to workspaces & projects'],
  s: ['Settings', 'Go to settings'],
};

type Cap = { id: string; face: string; wide: number; narrow: number };
const cap = (id: string, wide = 4, narrow = 4, face = id.toUpperCase()): Cap => ({ id, face, wide, narrow });
const letters = (row: string) => [...row].map((letter) => cap(letter));

/* Widths in fortieths of the board on a phone and forty-eighths above it, where
   there is room for the keys that do nothing here. */
const ROWS: Cap[] = [
  cap('tab', 4, 0, '⇥'),
  ...letters('qwertyuiop'),
  cap('back', 4, 0, '⌫'),
  cap('caps', 5, 0, '⇪'),
  ...letters('asdfghjkl'),
  cap('enter', 7, 4, '↵'),
  cap('shift', 7, 6, '⇧'),
  ...letters('zxcvbnm'),
  cap(',', 4, 0),
  cap('.', 4, 0),
  cap('/', 5, 6),
];

type Reading = { keys: string[]; label: string };
const MENU: Reading = { keys: ['⌘', 'K'], label: 'Open command menu' };
const HELP: Reading = { keys: ['?'], label: 'Keyboard shortcuts' };

/**
 * The app's shortcuts on a keyboard that works. The space bar says what the last
 * key does.
 *
 * It listens only while it is on screen, and never takes a key away from the
 * browser. The first time it scrolls into view it shows one shortcut by itself.
 */
export function Keyboard() {
  const board = useRef<HTMLDivElement>(null);
  const visible = useRef(false);
  const timers = useRef<number[]>([]);
  const going = useRef(false);
  const [go, setGo] = useState(false);
  const [down, setDown] = useState<string[]>([]);
  const [reading, setReading] = useState<Reading | null>(null);

  const later = (ms: number, run: () => void) => timers.current.push(window.setTimeout(run, ms));

  const rest = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    going.current = false;
    setGo(false);
    setDown([]);
    setReading(null);
  }, []);

  const show = useCallback((keys: string[], next: Reading, chord = false) => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    going.current = chord;
    setGo(chord || keys[0] === 'chord');
    setDown(keys);
    setReading(next);
    later(chord ? 260 : 700, () => {
      setDown([]);
      if (!chord) setGo(false);
    });
    // The app gives up on a chord after 1.2 seconds. A visitor who is seeing the
    // keys light up for the first time gets longer to read them.
    if (chord) later(4000, rest);
  }, [rest]);

  const press = useCallback(
    (key: string) => {
      if (going.current) {
        // Whatever follows a G belongs to it, as in the app, whether it leads anywhere or not.
        if (GO[key]) show(['chord', key], { keys: ['G', key.toUpperCase()], label: GO[key][1] });
        else rest();
      } else if (PRESS[key]) {
        show([key], { keys: [key === 'enter' ? '↵' : key.toUpperCase()], label: PRESS[key][1] }, key === 'g');
      }
    },
    [rest, show],
  );

  useEffect(() => {
    const element = board.current;
    if (!element) return;
    let demonstrated = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const demo: number[] = [];
    const stopDemo = () => {
      demonstrated = true;
      demo.forEach(clearTimeout);
    };

    const observer = new IntersectionObserver(
      ([{ intersectionRatio }]) => {
        visible.current = intersectionRatio >= 0.6;
        if (!visible.current || demonstrated) return;
        demonstrated = true;
        demo.push(window.setTimeout(() => press('g'), 500), window.setTimeout(() => press('b'), 1900));
      },
      { threshold: [0, 0.6] },
    );
    observer.observe(element);

    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (!visible.current || event.repeat || event.altKey) return;
      if (target.closest('input, textarea, select, dialog, [role="tab"]')) return;
      const key = event.key.toLowerCase();
      if (['shift', 'control', 'meta'].includes(key)) return;
      if (event.metaKey || event.ctrlKey) {
        if (key !== 'k') return;
        stopDemo();
        show(['cmd', 'k'], MENU);
        return;
      }
      // Enter belongs to whatever has focus.
      if (key === 'enter' && target.closest('a, button')) return;
      stopDemo();
      if (event.key === '?' && !going.current) show(['shift', '/'], HELP);
      else press(key);
    };
    const taps = () => stopDemo();
    element.addEventListener('pointerdown', taps, true);
    window.addEventListener('keydown', onKeyDown);
    const pending = timers;
    return () => {
      observer.disconnect();
      element.removeEventListener('pointerdown', taps, true);
      window.removeEventListener('keydown', onKeyDown);
      demo.forEach(clearTimeout);
      pending.current.forEach(clearTimeout);
    };
  }, [press, show]);

  const onPointerDown = (event: PointerEvent) => {
    const key = (event.target as HTMLElement).closest<HTMLElement>('[data-key]')?.dataset.key;
    if (key === 'cmd') show(['cmd', 'k'], MENU);
    else if (key === 'shift') show(['shift', '/'], HELP);
    else if (key) press(key);
  };

  const face = ({ id, face: letter, wide, narrow }: Cap) => {
    const legend = go && id !== 'g' ? GO[id]?.[0] : (PRESS[id]?.[0] ?? (id === 'shift' ? 'All keys' : undefined));
    return (
      <span
        key={id}
        data-key={id}
        data-on={legend ? '' : undefined}
        data-go={go && legend ? '' : undefined}
        data-down={down.includes(id) || (go && id === 'g') ? '' : undefined}
        className={`lp-key ${narrow ? 'max-md:col-span-(--narrow)' : 'max-md:hidden'} md:col-span-(--wide)`}
        style={{ '--wide': wide, '--narrow': narrow } as CSSProperties}
      >
        <span>{letter}</span>
        <span key={legend ?? ''}>{legend}</span>
      </span>
    );
  };

  return (
    <>
      <div
        ref={board}
        aria-hidden="true"
        onPointerDown={onPointerDown}
        className="lp-keys md:[--columns:48]"
      >
        {ROWS.map(face)}
        <span
          data-key="cmd"
          data-on={go ? undefined : ''}
          data-down={down.includes('cmd') ? '' : undefined}
          className="lp-key col-span-6 md:col-span-9"
        >
          <span>⌘</span>
          <span>with K, menu</span>
        </span>
        <span className="lp-space col-span-34 md:col-span-39">
          {reading ? (
            <span key={reading.label} className="lp-reading">
              {reading.keys.map((key) => (
                <kbd key={key}>{key}</kbd>
              ))}
              {reading.label}
            </span>
          ) : (
            'Press any light key'
          )}
        </span>
      </div>
      <ul className="lp-spoken">
        <li>⌘ K: {MENU.label}</li>
        <li>?: {HELP.label}</li>
        {Object.entries(PRESS).map(([key, [, label]]) =>
          key === 'g' ? null : (
            <li key={key}>
              {key.toUpperCase()}: {label}
            </li>
          ),
        )}
        {Object.entries(GO).map(([key, [, label]]) => (
          <li key={key}>
            G then {key.toUpperCase()}: {label}
          </li>
        ))}
      </ul>
    </>
  );
}
