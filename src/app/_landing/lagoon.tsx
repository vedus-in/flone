'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import lagoon from './lagoon.avif';
import lagoonSmall from './lagoon-small.avif';
import { BIRD } from './logo';
import { Scene } from './scene';
import { Ticket, WORD, type State } from './ticket';

/** An example, not anyone's work. In the order they reach the bird, last first. */
const CARDS: Array<[id: string, task: string, who: string]> = [
  ['ENG-18', 'Check the backups', 'Sam'],
  ['ENG-17', 'Write the release notes', 'Claude Code'],
  ['ENG-16', 'Faster issue search', 'Cursor'],
  ['ENG-14', 'Flaky invite test', 'Claude Code'],
  ['ENG-12', 'Export the board as CSV', 'Ada'],
  ['ENG-9', 'Login drops the session', 'Claude Code'],
  ['ENG-8', 'Rename a label', 'Sam'],
  ['ENG-7', 'Invite link expires', 'Ada'],
  ['ENG-5', 'Dark mode for email', 'Cursor'],
  ['ENG-3', 'Move to Postgres 16', 'Sam'],
];

/** Seconds a card takes to drift as far as the one ahead of it was. */
const BEAT = 7.5;
/** How many cards are still upstream of the bird. */
const UPSTREAM = 5;
/** The still picture: the bird is upright again and has just touched a card. */
const START = 0.26;

/** Where a card is, in card lengths past the bird. */
const position = (index: number, time: number) => ((index + START + time) % CARDS.length) - UPSTREAM;
/** How the water tips it there, -1 to 1. */
const bobAt = (index: number, time: number) => Math.sin(time * 9 + index * 2.1).toFixed(3);
const stateAt = (at: number): State => (at < 0 ? 'todo' : at < 0.62 ? 'now' : 'done');

const ease = (from: number, to: number, value: number) => {
  const share = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return share * share * (3 - 2 * share);
};
/** How far the bird has bent to the card nearest to it, 0 to 1. */
const reach = (at: number) => ease(-0.32, -0.03, at) * (1 - ease(0.03, 0.26, at));

/* The neck is two curves that meet in its middle: upright as in the logo, and
   bent to the water. `turn` is the way it points where they meet, in degrees,
   and `handles` are how far each curve keeps going the way it set out. */
const UPRIGHT = { from: [101, 112], middle: [101, 62], to: [150, 56], lift: -90, turn: -90, handles: [17, 17, 38, 34] };
const BENT = { from: [104.9, 112.3], middle: [151, 91], to: [162, 146], lift: -72, turn: 50, handles: [30, 24, 19, 24] };

function neck(bend: number) {
  const mix = (rest: number, bent: number) => rest + (bent - rest) * bend;
  // Halfway down it reaches forward, or it would have to shrink to get there.
  const out = Math.sin(bend * Math.PI);
  const from = UPRIGHT.from.map((value, axis) => mix(value, BENT.from[axis]));
  const middle = UPRIGHT.middle.map((value, axis) => mix(value, BENT.middle[axis]) - out * [2, 17][axis]);
  const to = UPRIGHT.to.map((value, axis) => mix(value, BENT.to[axis]) + out * [17, -4][axis]);
  const handles = UPRIGHT.handles.map((value, index) => mix(value, BENT.handles[index]));
  const step = ([x, y]: number[], degrees: number, length: number) => {
    const angle = (degrees * Math.PI) / 180;
    return `${(x + Math.cos(angle) * length).toFixed(2)} ${(y + Math.sin(angle) * length).toFixed(2)}`;
  };
  const turn = mix(UPRIGHT.turn, BENT.turn);
  return {
    path:
      `M${step(from, 0, 0)}C${step(from, mix(UPRIGHT.lift, BENT.lift), handles[0])} ${step(middle, turn, -handles[1])} ${step(middle, 0, 0)}` +
      `C${step(middle, turn, handles[2])} ${step(to, 90, -handles[3])} ${step(to, 0, 0)}`,
    head: `translate(${(to[0] - UPRIGHT.to[0]).toFixed(2)} ${(to[1] - UPRIGHT.to[1]).toFixed(2)})`,
    body: `rotate(${(bend * 8).toFixed(2)} ${BIRD.leg} ${BIRD.hip})`,
  };
}

/**
 * The logo's bird at work. Cards drift down the lagoon; it bends to one of them
 * at a time, and that one goes on and gets done.
 *
 * One clock moves all of it. It runs only while the lagoon is on screen, and
 * there is a button that stops it.
 */
export function Lagoon() {
  const ref = useRef<HTMLDivElement>(null);
  const time = useRef(0);
  const [playing, setPlaying] = useState<boolean>();

  // Only a reader who can see it move gets the button that stops it.
  useEffect(() => {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) setPlaying(true);
  }, []);

  useEffect(() => {
    const stage = ref.current;
    if (!stage || !playing) return;
    const find = (part: string) => stage.querySelector<SVGElement>(`[data-part="${part}"]`)!;
    const parts = { neck: find('neck'), head: find('head'), body: find('body') };
    const cards = [...stage.querySelectorAll<HTMLElement>('[data-card]')].map((card) => ({
      card,
      word: card.querySelector('[data-word]')!,
    }));

    // Tall cards on a small screen need less of a bow.
    let deepest = 1;
    const measure = () => {
      const style = getComputedStyle(stage);
      const unit = stage.querySelector('[data-bird]')!.getBoundingClientRect().height / 200;
      const top = (cards[0].card.offsetHeight - parseFloat(style.getPropertyValue('--sunk'))) / unit;
      deepest = Math.min(1, (Number(style.getPropertyValue('--water')) - top - 32 - 56) / 90);
    };
    measure();

    const draw = () => {
      let bend = 0;
      cards.forEach(({ card, word }, index) => {
        const at = position(index, time.current);
        const state = stateAt(at);
        card.style.setProperty('--at', at.toFixed(4));
        card.style.setProperty('--bob', bobAt(index, time.current));
        if (card.dataset.state !== state) {
          card.dataset.state = state;
          card.dataset.pop = state;
          word.textContent = WORD[state];
        }
        bend = Math.max(bend, reach(at));
      });
      const { path, head, body } = neck(bend * deepest);
      parts.neck.setAttribute('d', path);
      parts.head.setAttribute('transform', head);
      parts.body.setAttribute('transform', body);
    };

    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      // A slow frame slows the water down; it never makes a card jump.
      if (last) time.current += Math.min(now - last, 50) / 1000 / BEAT;
      last = now;
      draw();
      frame = requestAnimationFrame(tick);
    };
    let inView = false;
    const update = () => {
      cancelAnimationFrame(frame);
      last = 0;
      const on = inView && !document.hidden;
      stage.dataset.flow = on ? 'on' : 'off';
      if (on) frame = requestAnimationFrame(tick);
    };
    const observer = new IntersectionObserver(([{ isIntersecting }]) => {
      inView = isIntersecting;
      update();
    });
    observer.observe(stage);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(frame);
      stage.dataset.flow = 'off';
      observer.disconnect();
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('resize', measure);
    };
  }, [playing]);

  const rest = neck(0);
  return (
    <div ref={ref} data-flow="off" className="lp-lagoon">
      <Scene small={lagoonSmall} large={lagoon} first />
      <div aria-hidden="true" className="lp-water lp-water-back" />
      <div aria-hidden="true" className="lp-leg" />
      <svg data-bird viewBox="0 0 200 200" aria-hidden="true" fill="none" className="lp-bird">
        <path data-part="neck" d={rest.path} stroke="var(--lp-pink)" strokeWidth="24" />
        <g data-part="head" transform={rest.head}>
          <path d={BIRD.beak} className="lp-beak" />
          <path d={BIRD.tip} fill="var(--lp-ink)" stroke="var(--lp-ink)" />
          <circle cx="146" cy="50" r="4.5" fill="var(--lp-ink)" className="lp-eye" />
        </g>
        <g data-part="body" transform={rest.body}>
          <path d={BIRD.body} fill="var(--lp-pink)" />
          <path d={BIRD.wing} fill="var(--lp-wing)" />
        </g>
      </svg>
      <div
        role="img"
        aria-label="An example. Cards drift from Todo to Done past a flamingo, which touches one at a time."
      >
        {CARDS.map(([id, task, who], index) => {
          const at = position(index, 0);
          return (
            <div key={id} data-card data-state={stateAt(at)} className="lp-float" style={{ '--at': at, '--bob': bobAt(index, 0) } as CSSProperties}>
              <Ticket id={id} task={task} who={who} state={stateAt(at)} />
            </div>
          );
        })}
      </div>
      <div aria-hidden="true" className="lp-water" />
      <div aria-hidden="true" className="lp-deep" />
      <div aria-hidden="true" className="lp-ring" />
      <div className="lp-wrap lp-lagoon-foot">
        <span>Example cards</span>
        {playing === undefined ? null : (
          <button type="button" onClick={() => setPlaying(!playing)}>
            {playing ? 'Pause' : 'Play'}
          </button>
        )}
      </div>
    </div>
  );
}
