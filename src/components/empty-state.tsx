import type { ReactNode } from 'react';

import { cx } from '@/lib/utils/cx';

/**
 * A real empty state, not a shrug: says what is missing, why, and offers the one
 * action that fixes it.
 *
 * Sits in the space the list would have filled, with no box of its own. Pass
 * the icon the page wears in the sidebar, so the two read as the same place.
 */
type EmptyStateProps = {
  /** A 20px icon. */
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  /** The call to action. Omit it when the viewer's role cannot perform it. */
  children?: ReactNode;
  className?: string;
};

export function EmptyState({ icon, title, description, children, className }: EmptyStateProps) {
  return (
    <div
      className={cx(
        'mx-auto flex w-full max-w-sm flex-col items-center px-6 py-16 text-center lg:py-24',
        className,
      )}
    >
      {icon ? (
        <span className="mb-4 grid size-10 place-items-center rounded-lg border border-secondary bg-secondary_subtle text-tertiary">
          {icon}
        </span>
      ) : null}
      <h2 className="text-md font-medium text-primary">{title}</h2>
      {description ? (
        <p className="mt-1 text-sm text-pretty text-tertiary">{description}</p>
      ) : null}
      {children ? <div className="mt-5 flex flex-wrap justify-center gap-2">{children}</div> : null}
    </div>
  );
}
