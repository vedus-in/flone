'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

type Phase = 'armed' | 'play';

/**
 * The landing page's only client code: it says WHEN something moves, and
 * `src/styles/landing.css` says how.
 *
 * The server renders the finished picture. Once this runs, whatever is still
 * off screen is put in its first frame (`armed`) and plays the first time it
 * scrolls into view. Anything already on screen by then is left alone: hiding
 * it to animate it back in would be a flash, not an entrance.
 *
 * `startsArmed` is for the hero, which is on screen from the start. Its first
 * frame is a complete picture of its own, so it can be server-rendered.
 *
 * A child marked `data-trigger` is what has to be visible, for a scene whose
 * point is further down than its top edge.
 */
export function InView({
  as = 'reveal',
  startsArmed = false,
  delay,
  className,
  children,
}: {
  as?: 'reveal' | 'scene';
  startsArmed?: boolean;
  /** Milliseconds, to stagger blocks that arrive together. */
  delay?: number;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<Phase | undefined>(startsArmed ? 'armed' : undefined);

  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;

    let armed = startsArmed;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) {
          armed = true;
          setPhase('armed');
          return;
        }
        if (armed) setPhase('play');
        observer.disconnect();
      },
      { threshold: as === 'scene' ? 0.5 : 0.1 },
    );
    observer.observe(element.querySelector('[data-trigger]') ?? element);
    return () => observer.disconnect();
  }, [as, startsArmed]);

  // Back to the plain markup once everything has played. A part that is hidden
  // at some widths would otherwise start over, alone, when a rotated tablet or
  // a resized window brings it back.
  useEffect(() => {
    if (phase !== 'play') return;
    let current = true;
    const running = ref.current?.getAnimations({ subtree: true }) ?? [];
    void Promise.allSettled(running.map((animation) => animation.finished)).then(() => {
      if (current) setPhase(undefined);
    });
    return () => {
      current = false;
    };
  }, [phase]);

  return (
    <div
      ref={ref}
      className={className}
      style={delay ? ({ '--delay': `${delay}ms` } as CSSProperties) : undefined}
      {...{ [`data-${as}`]: phase }}
    >
      {children}
    </div>
  );
}
