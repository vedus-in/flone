'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Chip, type Status } from './parts';

/* When the card sets off and lands, in seconds. The same numbers move it in
   `scripts/landing-film/scene.py`, which is where the film comes from. */
const STAGES: Array<{ name: string; by: string; status: Status; bar: string; from: number; to: number }> = [
  { name: 'Todo', by: 'Filed by Ada', status: 'plain', bar: 'var(--lp-plain)', from: 0, to: 0 },
  { name: 'In Progress', by: 'Moved by an agent', status: 'now', bar: 'var(--lp-now)', from: 0.55, to: 2.05 },
  { name: 'Done', by: 'Closed by Ada', status: 'good', bar: 'var(--lp-good)', from: 2.45, to: 3.95 },
];

/** How far through a stage's move the film is. */
const progress = (time: number, { from, to }: { from: number; to: number }) =>
  to === 0 ? 1 : Math.min(1, Math.max(0, (time - from) / (to - from)));

/**
 * The film behind the headline (`children`), and the three stages it passes
 * through.
 *
 * The server renders the film's first frame as a picture (see `page.tsx`), and
 * that is all anyone needs. The film is only fetched once this has mounted, for
 * a reader who has not asked for less motion or less data. It plays once, ends
 * within five seconds and rests on its last frame.
 */
export function Film({ children }: { children: ReactNode }) {
  const video = useRef<HTMLVideoElement>(null);
  const bars = useRef<Array<HTMLSpanElement | null>>([]);
  const [stage, setStage] = useState(0);
  const [phase, setPhase] = useState<'still' | 'blocked' | 'playing' | 'ended'>('still');

  useEffect(() => {
    const element = video.current;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (!element || saveData || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const tall = matchMedia('(max-aspect-ratio: 4/5)').matches;
    // Set here and not through the prop: React does not render `muted`, and a
    // film that might make a sound is not allowed to start by itself.
    element.muted = true;
    element.src = tall
      ? new URL('./hero-tall.mp4', import.meta.url).href
      : new URL('./hero-wide.mp4', import.meta.url).href;
    element.play().catch((error: DOMException) => {
      // Phones on low power refuse to autoplay. Offer a button instead.
      if (error.name === 'NotAllowedError') setPhase('blocked');
    });
    return () => {
      element.pause();
      element.removeAttribute('src');
      element.load();
    };
  }, []);

  useEffect(() => {
    const element = video.current;
    if (!element || (phase !== 'playing' && phase !== 'ended')) return;
    let frame = 0;
    const follow = () => {
      const time = element.currentTime;
      STAGES.forEach((entry, index) => {
        const bar = bars.current[index];
        if (bar) bar.style.transform = `scaleX(${progress(time, entry)})`;
      });
      setStage(STAGES.findLastIndex((entry) => progress(time, entry) > 0.7));
      if (phase === 'playing') frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [phase]);

  return (
    <>
      <video
        ref={video}
        muted
        playsInline
        disablePictureInPicture
        tabIndex={-1}
        aria-hidden="true"
        className="lp-shot lp-shot-hero -z-10"
        style={{ opacity: phase === 'playing' || phase === 'ended' ? 1 : 0 }}
        onPlaying={() => setPhase('playing')}
        onEnded={() => setPhase('ended')}
      />
      <div aria-hidden="true" className="lp-grain -z-10" />
      <div aria-hidden="true" className="absolute inset-x-0 top-0 -z-10 h-44 bg-linear-to-b from-black/80 to-transparent" />
      <div aria-hidden="true" className="lp-scrim -z-10 h-[62%]" />

      <div className="lp-wrap flex flex-col justify-between gap-x-12 gap-y-7 pb-6 lg:pb-14 xl:flex-row xl:items-end">
        <div>{children}</div>
        <div className="w-full shrink-0 xl:w-[27rem]">
          <div className="lp-mono mb-3 hidden items-center justify-between gap-4 text-(--lp-mute) xl:flex">
            <p>
              <span className="text-white">ENG-9</span> Login drops the session
            </p>
            <button
              type="button"
              onClick={() => void video.current?.play()}
              className={`relative cursor-pointer text-white transition-colors before:absolute before:-inset-2.5 before:content-[''] hover:text-(--lp-now) ${
                phase === 'ended' || phase === 'blocked' ? '' : 'invisible'
              }`}
            >
              {phase === 'blocked' ? 'Play' : 'Replay'}
            </button>
          </div>
          <ol className="grid grid-cols-[1fr_1.35fr_1fr] gap-2 sm:grid-cols-3">
            {STAGES.map(({ name, by, status, bar }, index) => (
              <li key={name} aria-current={index === stage ? 'step' : undefined}>
                <span className="lp-track overflow-hidden rounded-[2px] bg-(--lp-idle)">
                  <span
                    ref={(node) => {
                      bars.current[index] = node;
                    }}
                    className="lp-bar inset-x-0 origin-left"
                    style={{ backgroundColor: bar, transform: index === 0 ? undefined : 'scaleX(0)' }}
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
