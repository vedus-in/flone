'use client';

import { useOptimistic, useState, useTransition } from 'react';

import { addFocus, removeFocus } from '@/app/(app)/orgs/[orgSlug]/issues/actions';
import { IconStar, IconStarFilled } from '@/components/icons';
import { cx } from '@/lib/utils/cx';

/**
 * The star that puts an issue on your own Focus list, and takes it off again.
 *
 * Private to the person clicking it and written to nothing the issue owns, so it
 * answers at once and corrects itself if the server refuses.
 */
export function FocusStar({
  ticketId,
  issueKey,
  focused,
  quiet = false,
  className,
}: {
  ticketId: string;
  issueKey: string;
  focused: boolean;
  /** Hide the empty star until its row or card is hovered. Touch always sees it. */
  quiet?: boolean;
  className?: string;
}) {
  const [on, setOn] = useOptimistic(focused);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const label = on ? `Remove ${issueKey} from Focus` : `Add ${issueKey} to Focus`;

  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      title={error ?? label}
      // Cards live under a drag sensor; a press here is not the start of a drag.
      onPointerDown={(event) => event.stopPropagation()}
      onClick={() =>
        startTransition(async () => {
          setOn(!on);
          const result = await (on ? removeFocus : addFocus)({ ticketId });
          setError(result.ok ? null : result.error);
        })
      }
      className={cx(
        'no-native-drag relative z-10 grid size-6 shrink-0 place-items-center rounded-md transition-[color,opacity] outline-focus-ring focus-visible:opacity-100 focus-visible:outline-2',
        // On touch the hit area grows past the glyph without moving the layout.
        "pointer-coarse:before:absolute pointer-coarse:before:-inset-2 pointer-coarse:before:content-['']",
        on ? 'text-status-warning' : 'text-tertiary hover:text-primary',
        quiet &&
          !on &&
          '[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/card:opacity-100 [@media(hover:hover)]:group-hover/row:opacity-100',
        error && 'text-error-primary opacity-100',
        className,
      )}
    >
      {on ? <IconStarFilled className="size-3.5" /> : <IconStar className="size-3.5" />}
      {error ? (
        <span role="alert" className="sr-only">
          {error}
        </span>
      ) : null}
    </button>
  );
}
