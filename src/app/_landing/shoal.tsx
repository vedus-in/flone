import type { CSSProperties } from 'react';

type Swimmer = [x: number, y: number, size: number, look?: 'pink' | 'far'];

/* Loose, and longer than it is high, as a shoal is. `x` is in lengths of a fish. */
const SHOALS: Record<'few' | 'many', Swimmer[]> = {
  few: [
    [0, 1.1, 0.8, 'far'],
    [1.3, 0.2, 1],
    [1.9, 1.5, 0.95, 'far'],
    [2.9, 0.8, 1, 'pink'],
    [4.1, 0.1, 0.9, 'far'],
    [4.4, 1.6, 1],
    [6, 0.7, 0.85],
  ],
  many: [
    [0, 2.3, 0.9],
    [1.4, 1.4, 1],
    [1.8, 2.9, 0.85, 'far'],
    [2.9, 2, 1, 'pink'],
    [3.7, 0.7, 0.95],
    [4.1, 2.9, 1],
    [4.9, 1.6, 0.9, 'far'],
    [5.6, 0.4, 1, 'pink'],
    [6, 2.3, 1],
    [6.9, 1.2, 0.95],
    [7.6, 2.8, 0.9, 'pink'],
    [8.2, 0.3, 0.9, 'far'],
    [8.9, 1.7, 1],
    [10.3, 0.9, 0.95],
  ],
};

/** Fish going the way the cards go. They swim as far as the page is scrolled. */
export function Shoal({ size, className = '' }: { size: keyof typeof SHOALS; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`lp-shoal ${className}`}
      style={{ '--long': Math.max(...SHOALS[size].map(([x]) => x)) + 1 } as CSSProperties}
    >
      {SHOALS[size].map(([x, y, scale, look], index) => (
        <svg
          key={index}
          viewBox="0 0 64 22"
          data-look={look}
          className="lp-fish"
          style={{ '--x': x, '--y': y, '--size': scale, '--reach': `${(8 + ((index * 5) % 7) * 1.3).toFixed(1)}rem` } as CSSProperties}
        >
          <path d="M13 11C24 0 46-1 64 10 48 22 26 22 13 11 11 13 6 16 1 20 4 14 4 9 0 3 6 5 11 9 13 11Z" />
        </svg>
      ))}
    </div>
  );
}
