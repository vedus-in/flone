'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Chip, type Status } from './parts';

/** One picture, cut for a wide screen and a tall one. */
export type Shot = { wide: string; tall: string };

const STAGES: Array<{ name: string; by: string; status: Status; bar: string }> = [
  { name: 'Todo', by: 'Filed by Ada', status: 'plain', bar: 'var(--lp-plain)' },
  { name: 'In Progress', by: 'Moved by an agent', status: 'now', bar: 'var(--lp-now)' },
  { name: 'Done', by: 'Closed by Ada', status: 'good', bar: 'var(--lp-good)' },
];

function Picture({ shot, className = '', first = false }: { shot: Shot; className?: string; first?: boolean }) {
  return (
    <picture>
      <source media="(max-aspect-ratio: 4/5)" srcSet={shot.tall} />
      <img src={shot.wide} alt="" fetchPriority={first ? 'high' : 'low'} className={`lp-shot ${className}`} />
    </picture>
  );
}

/** Resolves once the picture this screen will use is ready to paint. */
async function decode({ wide, tall }: Shot) {
  const image = new Image();
  image.src = matchMedia('(max-aspect-ratio: 4/5)').matches ? tall : wide;
  await image.decode();
}

/**
 * The scene behind the headline (`children`), and the three stages it passes
 * through: one photograph, lit three ways, `shots` in order.
 *
 * The server renders the first, and that is all anyone needs. The other two are
 * only fetched once this has mounted, for a reader who has not asked for less
 * motion or less data. They fade in one after the other, once, within five
 * seconds; `landing.css` has the timing.
 */
export function Hero({ shots, children }: { shots: [Shot, Shot, Shot]; children: ReactNode }) {
  const [first, second, third] = shots;
  const later = useRef([second, third]);
  /** Counts the times it has played; zero is the still. */
  const [run, setRun] = useState(0);
  const [stage, setStage] = useState(0);

  useEffect(() => {
    const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
    if (connection?.saveData || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let current = true;
    Promise.all(later.current.map(decode)).then(
      () => current && setRun(1),
      // A picture that will not load leaves the first one standing.
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, []);

  const replay = () => {
    setStage(0);
    setRun((count) => count + 1);
  };

  return (
    <>
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        <div className="lp-shots">
          <Picture shot={first} first />
          {run > 0 ? (
            <div key={run} data-hero>
              <Picture shot={second} className="lp-stage-2" />
              <Picture shot={third} className="lp-stage-3" />
            </div>
          ) : null}
        </div>
        <div className="lp-grain" />
        <div className="absolute inset-x-0 top-0 h-44 bg-linear-to-b from-black/80 to-transparent" />
        <div className="lp-scrim h-[62%]" />
      </div>

      <div className="lp-wrap flex flex-col justify-between gap-x-12 gap-y-7 pb-6 lg:pb-14 xl:flex-row xl:items-end">
        <div>{children}</div>
        <div className="w-full shrink-0 xl:w-[27rem]">
          <div className="lp-mono mb-3 hidden items-center justify-between gap-4 text-(--lp-mute) xl:flex">
            <p>
              <span className="text-white">ENG-9</span> Login drops the session
            </p>
            <button
              type="button"
              onClick={replay}
              className={`relative cursor-pointer text-white transition-colors before:absolute before:-inset-2.5 before:content-[''] hover:text-(--lp-now) ${
                stage === 2 ? '' : 'invisible'
              }`}
            >
              Replay
            </button>
          </div>
          <ol key={run} data-hero={run > 0 ? '' : undefined} className="grid grid-cols-[1fr_1.35fr_1fr] gap-2 sm:grid-cols-3">
            {STAGES.map(({ name, by, status, bar }, index) => (
              <li key={name} aria-current={index === stage ? 'step' : undefined}>
                <span className="lp-track overflow-hidden rounded-[2px] bg-(--lp-idle)">
                  <span
                    onAnimationEnd={() => setStage(index)}
                    className={`lp-bar inset-x-0 origin-left ${index > 0 ? `lp-stage-${index + 1} ${run > 0 ? '' : 'scale-x-0'}` : ''}`}
                    style={{ backgroundColor: bar }}
                  />
                </span>
                <span className="mt-3 block">
                  <Chip status={index <= stage ? status : 'mute'}>{name}</Chip>
                </span>
                <span className="lp-mono mt-2 text-xs text-(--lp-mute) max-xl:hidden xl:block">{by}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </>
  );
}
