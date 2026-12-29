'use client';

import { useEffect, useRef, useState } from 'react';

export type CopyState = 'idle' | 'copied' | 'error';

/** Writes to the clipboard and reports how it went for two seconds after. */
export function useCopy() {
  const [state, setState] = useState<CopyState>('idle');
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy(text: string) {
    let next: CopyState = 'copied';
    try {
      // Undefined on an insecure origin, and can reject when the document is not
      // focused -- either way the user still has the text on screen to select.
      await navigator.clipboard.writeText(text);
    } catch {
      next = 'error';
    }
    setState(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState('idle'), 2000);
  }

  return [state, copy] as const;
}
