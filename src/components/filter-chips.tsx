import type { ReactNode } from 'react';
import Link from 'next/link';

import { IconClose } from '@/components/icons';

export type FilterChip = {
  field: string;
  value: string;
  /** The link that removes this one filter. */
  clear: string;
};

/** The filters in force, each removable, under a list's toolbar. */
export function FilterChips({
  chips,
  clearHref,
  children,
}: {
  chips: FilterChip[];
  /** The link that removes all of them. */
  clearHref: string;
  children?: ReactNode;
}) {
  return (
    <div className="relative flex flex-wrap items-center gap-1.5 px-2.5 pb-2">
      {chips.map((chip) => (
        <span
          key={chip.field}
          className="flex h-6 items-center overflow-hidden rounded-md border border-secondary text-xs"
        >
          <span className="px-2 text-tertiary">{chip.field}</span>
          <span className="border-s border-secondary px-2 text-tertiary">is</span>
          <span className="border-s border-secondary px-2 font-medium text-primary">{chip.value}</span>
          <Link
            href={chip.clear}
            aria-label={`Remove ${chip.field} filter`}
            className="grid h-full w-6 place-items-center border-s border-secondary text-tertiary no-underline transition-colors hover:bg-secondary hover:text-primary"
          >
            <IconClose className="size-3" />
          </Link>
        </span>
      ))}
      <Link
        href={clearHref}
        className="h-6 rounded-md px-2 text-xs leading-6 text-tertiary no-underline transition-colors hover:bg-secondary hover:text-primary"
      >
        Clear
      </Link>
      {children}
    </div>
  );
}
