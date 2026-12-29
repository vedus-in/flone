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
 * `startsArmed` is for the hero, which is on screen from the start: the server
 * renders its first frame, so there is nothing to flash.
 *
 * In a scene, a child marked `data-trigger` is what has to be visible: half of
 * it, so it must be shorter than twice the smallest screen and not cropped.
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

    const threshold = as === 'scene' ? 0.5 : 0.1;
    let armed = startsArmed;
    const observer = new IntersectionObserver(
      (entries) => {
        // The ratio and not `isIntersecting`, which some browsers already
        // report as true for a sliver below the threshold.
        const { intersectionRatio } = entries[entries.length - 1];
        if (intersectionRatio === 0) {
          armed = true;
          setPhase('armed');
        } else if (intersectionRatio >= threshold) {
          if (armed) setPhase('play');
          observer.disconnect();
        }
      },
      { threshold },
    );
    // A reveal hides all of itself, so its own edge is what counts.
    observer.observe((as === 'scene' && element.querySelector('[data-trigger]')) || element);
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
