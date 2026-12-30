'use client';

import {
  useOptimistic,
  useState,
  useTransition,
  type Dispatch,
  type FormEvent,
  type SetStateAction,
} from 'react';
import { unstable_rethrow } from 'next/navigation';

import { fail, type ActionResult } from '@/lib/result';
import { setTask, tickAt, type TaskTick } from '@/lib/tasks';

const NOT_SAVED = 'That was not saved. Check your connection and try again.';

function withTick(body: string, tick: TaskTick): string {
  return setTask(body, tick) ?? body;
}

/**
 * Checkboxes in a rendered body that save when clicked. Render `shown` through
 * `<Prose tickable>` and put `onChange` on an element around it.
 *
 * The box answers at once and goes back if the server refuses. Ticks still in
 * flight are re-applied over whatever body arrives meanwhile, so going quickly
 * down a list never shows an earlier one coming undone.
 *
 * Do not open an editor on the body while `pending`: the saved text is still on
 * its way, and would replace whatever had been typed by then.
 */
export function useTaskTicks(
  body: string,
  setBody: Dispatch<SetStateAction<string>>,
  save: (tick: TaskTick) => Promise<ActionResult>,
) {
  const [shown, showTick] = useOptimistic(body, withTick);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onChange(event: FormEvent<HTMLElement>): void {
    const box = event.target as HTMLInputElement;
    const tick = tickAt(shown, Number(box.dataset.line), box.checked);

    startTransition(async () => {
      showTick(tick);
      const result = await save(tick).catch((error: unknown) => {
        // A redirect travels as a throw. Anything else is the request itself
        // failing, which should cost this one tick and not the page.
        unstable_rethrow(error);
        return fail(NOT_SAVED);
      });
      if (result.ok) setBody((current) => withTick(current, tick));
      setError(result.ok ? null : result.error);
    });
  }

  return { shown, onChange, error, pending };
}
