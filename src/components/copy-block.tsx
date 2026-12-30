'use client';

import { Check, Copy01 } from '@untitledui/icons';

import { useCopy } from '@/lib/use-copy';
import { cx } from '@/lib/utils/cx';

/**
 * A snippet that copies itself. The whole block is the hit target because that
 * is what people try first; the button is what keyboards and screen readers get,
 * and it carries the confirmation as text rather than only as a colour change.
 *
 * The button has a bar of its own rather than floating over the snippet, where
 * on a phone it covered half of a one-line command.
 */
export function CopyBlock({
  title,
  text,
  label,
  wrap = false,
}: {
  /** What the snippet is, in the bar above it. */
  title: string;
  text: string;
  label: string;
  /** For a single unbroken string (a token): wrap it instead of scrolling it. */
  wrap?: boolean;
}) {
  const [state, copy] = useCopy();

  return (
    <div
      onClick={() => void copy(text)}
      className={cx(
        'flex cursor-pointer flex-col overflow-hidden rounded-lg border bg-primary transition-colors',
        state === 'copied' ? 'border-brand' : 'border-secondary hover:border-primary',
      )}
    >
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-secondary ps-3 pe-1.5">
        <span className="truncate text-xs text-tertiary">{title}</span>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            void copy(text);
          }}
          aria-label={`Copy ${label}`}
          className="flex h-6 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-secondary outline-focus-ring transition-colors hover:bg-tertiary hover:text-primary focus-visible:outline-2"
        >
          {state === 'copied' ? (
            <Check className="size-3.5 text-success-primary" aria-hidden="true" />
          ) : (
            <Copy01 className="size-3.5" aria-hidden="true" />
          )}
          <span role="status">
            {state === 'copied' ? 'Copied' : state === 'error' ? 'Select and copy' : 'Copy'}
          </span>
        </button>
      </div>
      <pre
        className={cx(
          'p-3 text-xs leading-5',
          wrap ? 'whitespace-pre-wrap [overflow-wrap:anywhere]' : 'overflow-x-auto',
        )}
      >
        <code>{text}</code>
      </pre>
    </div>
  );
}
