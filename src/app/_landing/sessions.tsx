'use client';

import { useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { InView } from './motion';
import { Chip, Dot } from './parts';

export type Session = {
  ask: string;
  role: string;
  ms: number;
  spans: Array<{ tool: string; seen: string; start: number; ms: number; refused?: string }>;
};

const SLOWER = 10;

/** Tools that only look. Everything else leaves the board different. */
const reads = (tool: string) => /^(whoami|get_|list_|search_)/.test(tool);

const milliseconds = (ms: number) => ms.toFixed(1);

/** Round numbers to rule the chart with, three to five of them. */
function ticks(total: number): number[] {
  const step = [20, 25, 50, 100, 200].find((size) => total / size <= 5) ?? 500;
  return Array.from({ length: Math.floor(total / step) }, (_, index) => (index + 1) * step).filter(
    (tick) => tick < total * 0.94,
  );
}

function Calls({ session }: { session: Session }) {
  const at = (ms: number) => `${(ms / session.ms) * 100}%`;
  const rules = ticks(session.ms);
  const columns = 'md:grid-cols-[17rem_minmax(0,1fr)_5.5rem] xl:grid-cols-[23rem_minmax(0,1fr)_5.5rem]';

  return (
    <div role="table" aria-label={`Calls made for “${session.ask}”`} className="lp-mono">
      <div role="row" className={`grid h-11 items-center gap-x-6 border-b border-(--lp-line) px-5 text-(--lp-mute) max-md:hidden ${columns}`}>
        <span role="columnheader">SPAN</span>
        <span role="columnheader" className="relative">
          START
          <span aria-hidden="true">
            {rules.map((tick) => (
              <span
                key={tick}
                className={`absolute top-0 -translate-x-1/2 text-xs leading-5 ${tick < session.ms * 0.35 ? 'max-xl:hidden' : ''}`}
                style={{ left: at(tick) }}
              >
                {tick}
              </span>
            ))}
          </span>
        </span>
        <span role="columnheader" className="text-right">
          DURATION
        </span>
      </div>
      {session.spans.map((span, index) => (
        <div
          key={index}
          role="row"
          className={`lp-row group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2.5 px-5 py-3 not-last:border-b not-last:border-(--lp-hair) hover:bg-(--lp-wash) md:h-13 md:py-0 ${columns}`}
          style={{ '--at': `${span.start * SLOWER}ms` } as CSSProperties}
        >
          <span role="cell" className="flex min-w-0 items-center gap-3">
            <Dot status={span.refused ? 'plain' : 'good'} />
            <span className="min-w-0 truncate">
              <span className="text-(--lp-text)">{span.tool}</span> <span className="text-(--lp-mute)">{span.seen}</span>
            </span>
          </span>
          <span
            role="cell"
            aria-label={`${milliseconds(span.start)} milliseconds in`}
            className="relative flex items-center max-md:order-last max-md:col-span-2 md:h-full"
          >
            {rules.map((tick) => (
              <span
                key={tick}
                aria-hidden="true"
                className="absolute inset-y-0 w-px bg-(--lp-hair) max-md:hidden"
                style={{ left: at(tick) }}
              />
            ))}
            <span className="lp-track">
              <span
                className="lp-bar lp-call"
                style={
                  {
                    left: at(span.start),
                    width: at(span.ms),
                    '--at': `${span.start * SLOWER}ms`,
                    '--for': `${span.ms * SLOWER}ms`,
                    '--bar': span.refused ? 'var(--lp-mute)' : reads(span.tool) ? undefined : 'var(--lp-good)',
                  } as CSSProperties
                }
              />
            </span>
          </span>
          <span role="cell" className="text-right text-(--lp-soft)">
            {milliseconds(span.ms)} <span className="text-(--lp-mute)">ms</span>
          </span>
        </div>
      ))}
    </div>
  );
}

/**
 * Six recorded agent sessions as an event stream: what was asked on the left,
 * the calls it took on the right. The data is `sessions.json`, which
 * `scripts/landing-trace.mjs` writes.
 */
export function Sessions({ sessions }: { sessions: Session[] }) {
  const [selected, setSelected] = useState(0);
  const [touched, setTouched] = useState(false);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const id = useId();
  const session = sessions[selected];
  const refused = session.spans.find((span) => span.refused);
  const longest = Math.max(...sessions.map(({ spans }) => spans.length));

  const select = (index: number) => {
    setSelected(index);
    setTouched(true);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const moves: Record<string, number> = {
      ArrowDown: selected + 1,
      ArrowRight: selected + 1,
      ArrowUp: selected - 1,
      ArrowLeft: selected - 1,
      Home: 0,
      End: sessions.length - 1,
    };
    if (!(event.key in moves)) return;
    event.preventDefault();
    const next = (moves[event.key] + sessions.length) % sessions.length;
    select(next);
    tabs.current[next]?.focus();
  };

  return (
    <div className="lp-panel">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-(--lp-line) px-5 py-4">
        <p className="lp-title min-w-0 grow basis-80 max-md:min-h-14">{session.ask}</p>
        <div className="flex flex-wrap gap-2">
          <Chip>session {String(selected + 1).padStart(2, '0')}</Chip>
          <Chip>{session.spans.length} calls</Chip>
          <Chip>{milliseconds(session.ms)} ms</Chip>
          {/* A replay says how it went once its last call is in. */}
          <span
            key={selected}
            className={touched ? 'lp-verdict' : undefined}
            style={{ '--at': `${session.ms * SLOWER}ms` } as CSSProperties}
          >
            <Chip status={refused ? 'plain' : 'good'}>{refused ? '1 refused' : 'pass'}</Chip>
          </span>
        </div>
      </div>

      <div className="grid lg:grid-cols-[240px_minmax(0,1fr)]">
        <div
          role="tablist"
          aria-label="Recorded sessions"
          onKeyDown={onKeyDown}
          className="lp-scroll flex border-(--lp-line) max-lg:snap-x max-lg:overflow-x-auto max-lg:border-b lg:flex-col lg:border-r"
        >
          {sessions.map(({ ask, spans }, index) => (
            <button
              key={ask}
              ref={(node) => {
                tabs.current[index] = node;
              }}
              type="button"
              role="tab"
              id={`${id}-tab-${index}`}
              aria-selected={index === selected}
              aria-controls={`${id}-panel`}
              tabIndex={index === selected ? 0 : -1}
              onClick={() => select(index)}
              className={`lp-mono relative flex shrink-0 cursor-pointer items-start gap-3 px-5 py-3.5 text-left transition-colors focus-visible:-outline-offset-2! max-lg:w-60 max-lg:snap-start max-lg:border-r max-lg:border-(--lp-line) lg:grow lg:border-b lg:border-(--lp-hair) lg:last:border-b-0 ${
                index === selected ? 'bg-(--lp-wash) text-(--lp-text)' : 'text-(--lp-mute) hover:text-(--lp-text)'
              }`}
            >
              <span className="flex h-5 items-center">
                <Dot status={spans.some((span) => span.refused) ? 'plain' : 'good'} />
              </span>
              <span className="line-clamp-2">{ask}</span>
            </button>
          ))}
        </div>

        <div
          role="tabpanel"
          id={`${id}-panel`}
          aria-labelledby={`${id}-tab-${selected}`}
          className="min-h-(--narrow) min-w-0 md:min-h-(--wide)"
          // Room for the longest one, so choosing another never moves the page.
          style={{ '--narrow': `${longest * 3.8125}rem`, '--wide': `${2.75 + longest * 3.25}rem` } as CSSProperties}
        >
          {touched ? (
            <div key={selected} data-scene="play">
              <Calls session={session} />
            </div>
          ) : (
            <InView as="scene">
              <Calls session={session} />
            </InView>
          )}
        </div>
      </div>
      {/* Nothing answers the list above without scripts, so the rest is written out. */}
      <noscript>
        <div className="lp-mono grid gap-8 border-t border-(--lp-line) p-5 md:grid-cols-2 xl:grid-cols-3">
          {sessions.slice(1).map(({ ask, spans }) => (
            <div key={ask}>
              <p className="text-pretty">{ask}</p>
              <ul className="mt-3 flex flex-col gap-1.5 text-(--lp-mute)">
                {spans.map((span, index) => (
                  <li key={index}>
                    {span.tool} {span.seen}, {span.refused ? `refused: “${span.refused}”` : `${milliseconds(span.ms)} ms`}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </noscript>
      <p className="lp-mono border-t border-(--lp-line) px-5 py-4 text-pretty text-(--lp-mute) max-md:min-h-33" aria-live="polite">
        {refused ? (
          <>
            <span className="text-(--lp-text)">{refused.tool}</span> came back with “{refused.refused}” This token belongs to a{' '}
            {session.role.toLowerCase()}, and deleting a board takes an admin.
          </>
        ) : (
          <span className="flex flex-wrap gap-x-6 gap-y-2">
            <span className="flex items-center gap-2.5">
              <span className="h-1.5 w-5 rounded-[2px] bg-(--lp-good)" /> changes the board
            </span>
            <span className="flex items-center gap-2.5">
              <span className="h-1.5 w-5 rounded-[2px] bg-(--lp-idle)" /> only reads it
            </span>
            <span className="sm:ml-auto">Replayed ten times slower than it ran</span>
          </span>
        )}
      </p>
    </div>
  );
}
