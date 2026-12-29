'use client';

import { useEffect, useRef, useState } from 'react';
import birds from './flock.json';
import still from './flock.avif';
import stillSmall from './flock-small.avif';

const FPS = 24;
/** The frame the still picture is: some stand, some have just taken off. */
const STILL = 54;

const STATES = ['Todo', 'In progress', 'Done'] as const;

/** How many birds stand, fly and have left the picture at a frame of the film. */
function countAt(frame: number): [number, number, number] {
  const at = Math.min(frame / birds.every, birds.rows.length - 1);
  const [from, to] = [birds.rows[Math.floor(at)], birds.rows[Math.ceil(at)]];
  const [standing, flying] = [0, 1].map((state) => Math.round(from[state] + (to[state] - from[state]) * (at % 1)));
  return [standing, flying, birds.total - standing - flying];
}

/** Where one colour of the bar ends. */
const share = (count: number) => `scaleX(${(count / birds.total).toFixed(4)})`;

/** Puts a count on the page without rendering it again, many times a second. */
function write(board: HTMLElement, counts: [number, number, number]) {
  board.querySelectorAll('[data-count]').forEach((number, index) => {
    number.textContent = String(counts[index]);
  });
  board.querySelectorAll<HTMLElement>('[data-bar]').forEach((bar, index) => {
    bar.style.transform = share(index ? counts[0] : counts[0] + counts[1]);
  });
}

/**
 * A flock of flamingos taking off, filmed from above, as a board: the birds
 * that stand are to do, the ones in the air are in progress, and the ones that
 * have left are done. `flock.json` has them counted in the film itself.
 *
 * Film: "Aerial View of Flamingo Flock in Motion" by Adem Albayrak, Pexels video
 * 38326499, under the Pexels License (not the AGPL). Recoloured and looped.
 *
 * The server sends the still. The film starts on that same frame, so nothing
 * jumps, and only for a reader who wants motion and is not saving data.
 */
export function Flock() {
  const video = useRef<HTMLVideoElement>(null);
  const tally = useRef<HTMLDivElement>(null);
  const [film, setFilm] = useState(false);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    const { saveData } = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection ?? {};
    if (saveData) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      setFilm(!calm.matches);
      if (calm.matches) setReady(false);
    };
    update();
    calm.addEventListener('change', update);
    return () => calm.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const player = video.current;
    const board = tally.current;
    if (!board) return;
    if (!film || !player) {
      write(board, countAt(STILL));
      return;
    }

    let frame = 0;
    const draw = () => {
      write(board, countAt(player.currentTime * FPS));
      frame = requestAnimationFrame(draw);
    };

    let inView = false;
    const update = () => {
      cancelAnimationFrame(frame);
      if (!inView || !playing || document.hidden) {
        player.pause();
        return;
      }
      player.play().then(
        () => {
          cancelAnimationFrame(frame);
          if (!player.paused) frame = requestAnimationFrame(draw);
        },
        () => {
          // A browser that will not play by itself keeps the still.
        },
      );
    };
    const observer = new IntersectionObserver(([{ isIntersecting }]) => {
      inView = isIntersecting;
      update();
    });
    observer.observe(player);
    document.addEventListener('visibilitychange', update);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener('visibilitychange', update);
    };
  }, [film, playing]);

  const start = countAt(STILL);
  return (
    <>
      <div
        role="img"
        aria-label="A flock of flamingos in dark green water, seen from above. They open their pink wings and fly off, until the water is empty."
        className="lp-film"
      >
        <img
          src={still.src}
          srcSet={`${stillSmall.src} ${stillSmall.width}w, ${still.src} ${still.width}w`}
          // As wide as it has to be to fill the height it is given.
          sizes="(width < 64rem) 100vw, max(66vw, 134vh)"
          width={still.width}
          height={still.height}
          alt=""
          fetchPriority="high"
        />
        {film ? (
          <video
            ref={video}
            muted
            loop
            playsInline
            disablePictureInPicture
            preload="auto"
            tabIndex={-1}
            data-ready={ready || undefined}
            onLoadedMetadata={(event) => {
              event.currentTarget.currentTime = STILL / FPS;
            }}
            onPlaying={() => setReady(true)}
          >
            <source src={new URL('./flock-small.webm', import.meta.url).href} type="video/webm" media="(width < 48rem)" />
            <source src={new URL('./flock.webm', import.meta.url).href} type="video/webm" />
            <source src={new URL('./flock.mp4', import.meta.url).href} type="video/mp4" />
          </video>
        ) : null}
      </div>

      <div ref={tally} className="lp-wrap lp-tally">
        <dl>
          {STATES.map((state, index) => (
            <div key={state} data-state={state}>
              <dt>{state}</dt>
              <dd data-count>{start[index]}</dd>
            </div>
          ))}
        </dl>
        <div aria-hidden="true" className="lp-tally-bar">
          <span data-bar style={{ transform: share(start[0] + start[1]) }} />
          <span data-bar style={{ transform: share(start[0]) }} />
        </div>
        <p>
          <span>A real flock, counted frame by frame</span>
          {/* A film that comes back paused has not played yet, and needs its button too. */}
          {film && (ready || !playing) ? (
            <button type="button" onClick={() => setPlaying(!playing)}>
              {playing ? 'Pause' : 'Play'}
            </button>
          ) : null}
        </p>
      </div>
    </>
  );
}
