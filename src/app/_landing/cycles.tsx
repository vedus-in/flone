import type { CSSProperties } from 'react';
import { InView } from './motion';
import { Dot, type Status } from './parts';

/* An example, not anyone's numbers. A cycle that has ended holds only what was
   finished in it, because `rollForward` in `src/lib/cycles.ts` moves the rest
   to the current one. */
const CYCLES: Array<{ name: string; when: string; counts: [done: number, active: number, left: number] }> = [
  { name: 'Cycle 11', when: 'Ended', counts: [17, 0, 0] },
  { name: 'Cycle 12', when: 'Ended', counts: [21, 0, 0] },
  { name: 'Cycle 13', when: 'Ended', counts: [19, 0, 0] },
  { name: 'Cycle 14', when: 'Now', counts: [9, 5, 10] },
  { name: 'Cycle 15', when: 'Next', counts: [0, 0, 7] },
];
const MOST = Math.max(...CYCLES.map(({ counts }) => counts[0] + counts[1] + counts[2]));

const PARTS: Array<{ label: string; status: Status; bar: string }> = [
  { label: 'Done', status: 'good', bar: 'var(--lp-good)' },
  { label: 'In progress', status: 'now', bar: 'var(--lp-now)' },
  { label: 'To do', status: 'mute', bar: 'var(--lp-idle)' },
];

export function Cycles() {
  return (
    <div className="flex h-full flex-col">
      <ul className="lp-mono flex h-11 shrink-0 items-center gap-5 border-b border-(--lp-line) px-5 text-(--lp-mute)">
        {PARTS.map(({ label, status }) => (
          <li key={label} className="flex items-center gap-2 whitespace-nowrap">
            <Dot status={status} />
            {label}
          </li>
        ))}
      </ul>
      <InView as="scene" className="flex grow flex-col">
        <ul className="lp-mono flex grow flex-col">
          {CYCLES.map(({ name, when, counts }, row) => (
            <li key={name} className="flex min-h-15 grow flex-col justify-center gap-2.5 px-5 not-last:border-b not-last:border-white/6">
              <span className="flex justify-between gap-4">
                <span className={when === 'Now' ? 'text-white' : 'text-(--lp-mute)'}>{name}</span>
                <span className={when === 'Now' ? 'text-(--lp-now)' : 'text-(--lp-mute)'}>{when}</span>
              </span>
              <span
                className="lp-fill flex h-1.5 gap-0.5"
                style={{ '--at': `${row * 110}ms`, '--for': '800ms' } as CSSProperties}
              >
                {counts.map((count, index) =>
                  count ? (
                    <span
                      key={index}
                      className="h-full rounded-[2px]"
                      style={{ width: `${(count / MOST) * 100}%`, backgroundColor: PARTS[index].bar }}
                    >
                      <span className="sr-only">
                        {count} {PARTS[index].label.toLowerCase()}
                      </span>
                    </span>
                  ) : null,
                )}
              </span>
            </li>
          ))}
        </ul>
      </InView>
    </div>
  );
}
