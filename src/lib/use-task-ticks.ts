'use client';

import {
  useOptimistic,
  useState,
  useTransition,
  type Dispatch,
  type FormEvent,
  type SetStateAction,
} from 'react';

import type { ActionResult } from '@/lib/result';
import { setTask, type TaskTick } from '@/lib/tasks';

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
 */
export function useTaskTicks(
  body: string,
  setBody: Dispatch<SetStateAction<string>>,
  save: (tick: TaskTick) => Promise<ActionResult>,
) {
  const [shown, showTick] = useOptimistic(body, withTick);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function onChange(event: FormEvent<HTMLElement>): void {
    const box = event.target as HTMLInputElement;
    const line = Number(box.dataset.line);
    const tick = { line, text: shown.split('\n')[line - 1] ?? '', done: box.checked };

    startTransition(async () => {
      showTick(tick);
      const result = await save(tick);
      if (result.ok) setBody((current) => withTick(current, tick));
      setError(result.ok ? null : result.error);
    });
  }

  return { shown, onChange, error };
}
