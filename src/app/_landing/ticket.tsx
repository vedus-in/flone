export type State = 'todo' | 'now' | 'done';

export const WORD: Record<State, string> = { todo: 'Todo', now: 'In progress', done: 'Done' };

/** A card off the board. `data-state` on anything around it picks its sign. */
export function Ticket({ id, task, who, state }: { id: string; task: string; who?: string; state: State }) {
  return (
    <span className="lp-ticket">
      <span className="lp-mono flex justify-between text-(--lp-mute)">
        <span>{id}</span>
        <span>{who}</span>
      </span>
      <span className="lp-ticket-task">{task}</span>
      <span className="flex items-center gap-2 text-sm leading-5 font-semibold">
        <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lp-state">
          <circle cx="8" cy="8" r="7" />
          <path d="M8 4a4 4 0 010 8z" />
          <path d="M4.7 8.3l2.3 2.3 4.3-4.8" />
        </svg>
        <span data-word>{WORD[state]}</span>
      </span>
    </span>
  );
}
