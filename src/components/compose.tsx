'use client';

import { useEffect } from 'react';

import { Button } from '@/components/base/buttons/button';
import { IconPlus } from '@/components/icons';
import { PAGE_BAR_ACTION } from '@/components/page-bar';
import { requestCompose, setComposeDefaults, type ComposeDetail } from '@/lib/shell-events';

/**
 * The "New issue" action in a page's header. Mounting it is also what tells the
 * shell where the page would file one, for `C` and the sidebar's button.
 */
export function NewIssueButton({ defaults }: { defaults: ComposeDetail }) {
  // By value: the server hands down a new object on every revalidation.
  const key = JSON.stringify(defaults);
  useEffect(() => setComposeDefaults(JSON.parse(key) as ComposeDetail), [key]);

  return (
    <button type="button" onClick={() => requestCompose()} title="New issue (C)" className={PAGE_BAR_ACTION}>
      <IconPlus className="size-3.5" />
      New issue
    </button>
  );
}

/** "New issue" as a solid button, for a list with nothing in it. */
export function ComposeButton() {
  return (
    <Button size="sm" onPress={() => requestCompose()}>
      New issue
    </Button>
  );
}

/** The `+` on a group or column header: new issue, already in that group. */
export function ComposeInGroup({ name, detail }: { name: string; detail: ComposeDetail }) {
  return (
    <button
      type="button"
      onClick={(event) => {
        // A list's header is a <summary>; a click would also fold the group.
        event.preventDefault();
        requestCompose(detail);
      }}
      aria-label={`New issue in ${name}`}
      title={`New issue in ${name}`}
      // On touch the hit area grows to 44px, so a near miss does not fold the group.
      className="relative grid size-6 place-items-center rounded-md text-tertiary transition-colors hover:bg-quaternary hover:text-primary pointer-coarse:before:absolute pointer-coarse:before:-inset-2.5 pointer-coarse:before:content-['']"
    >
      <IconPlus className="size-3.5" />
    </button>
  );
}
