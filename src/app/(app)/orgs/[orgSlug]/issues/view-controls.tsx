'use client';

import { useEffect, useState, useTransition } from 'react';
import { Button as AriaButton } from 'react-aria-components';

import { Dropdown } from '@/components/base/dropdown/dropdown';
import { IconBoard, IconCheck, IconDisplay, IconMenu } from '@/components/icons';
import { ToolbarIconLink } from '@/components/page-bar';
import {
  VIEW_COOKIE,
  VIEW_GROUPING_LABEL,
  type ViewGrouping,
  type ViewLayout,
} from '@/lib/issue-view';
import { cx } from '@/lib/utils/cx';

import { clearFinishedFocus } from './actions';

/**
 * List or board, and how the list is grouped.
 *
 * Every choice is a link the server built, so the page renders what the URL
 * says. Whatever is on screen is also written to a cookie, which is what the
 * page falls back to when a link does not say.
 */
export function ViewControls({
  layout,
  grouping,
  layoutHrefs,
  groupingHrefs,
}: {
  layout: ViewLayout;
  grouping: ViewGrouping;
  layoutHrefs: Record<ViewLayout, string>;
  groupingHrefs: Record<ViewGrouping, string>;
}) {
  useEffect(() => {
    document.cookie = `${VIEW_COOKIE}=${layout}.${grouping}; path=/orgs; max-age=31536000; samesite=lax`;
  }, [layout, grouping]);

  return (
    <>
      {layout === 'list' ? (
        <Dropdown.Root>
          <AriaButton className="flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium whitespace-nowrap text-tertiary transition-colors outline-focus-ring hover:bg-secondary hover:text-primary focus-visible:outline-2">
            <IconDisplay className="size-3.5" />
            <span className="max-sm:sr-only">Group by</span>
            {VIEW_GROUPING_LABEL[grouping]}
          </AriaButton>
          <Dropdown.Popover placement="bottom end" className="w-44">
            <Dropdown.Menu aria-label="Group by">
              {(Object.keys(groupingHrefs) as ViewGrouping[]).map((id) => (
                <Dropdown.Item key={id} id={id} href={groupingHrefs[id]} textValue={VIEW_GROUPING_LABEL[id]}>
                  <span className="flex flex-1 items-center">
                    {VIEW_GROUPING_LABEL[id]}
                    {id === grouping ? (
                      <IconCheck aria-hidden={false} aria-label="Selected" className="ms-auto size-3.5" />
                    ) : null}
                  </span>
                </Dropdown.Item>
              ))}
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown.Root>
      ) : null}
      <span className="flex items-center gap-0.5">
        <ToolbarIconLink href={layoutHrefs.list} label="List" active={layout === 'list'}>
          <IconMenu />
        </ToolbarIconLink>
        <ToolbarIconLink href={layoutHrefs.board} label="Board" active={layout === 'board'}>
          <IconBoard />
        </ToolbarIconLink>
      </span>
    </>
  );
}

/** Takes finished work off the Focus list in one go. */
export function ClearFinished({ orgSlug, count }: { orgSlug: string; count: number }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await clearFinishedFocus({ orgSlug });
          setError(result.ok ? null : result.error);
        })
      }
      title="Take finished issues off your Focus. The issues themselves do not change."
      className={cx(
        'h-7 rounded-md px-2 text-xs font-medium whitespace-nowrap transition-colors outline-focus-ring hover:bg-secondary focus-visible:outline-2 disabled:opacity-50',
        error ? 'text-error-primary' : 'text-tertiary hover:text-primary',
      )}
    >
      <span aria-live="polite">{pending ? 'Clearing…' : (error ?? `Clear ${count} done`)}</span>
    </button>
  );
}
