'use client';

import { Button } from '@/components/base/buttons/button';
import { IconPlus } from '@/components/icons';
import { requestCompose } from '@/lib/shell-events';

/** "New issue" as a solid button, for a list with nothing in it. */
export function ComposeButton() {
  return (
    <Button size="sm" onPress={() => requestCompose()}>
      New issue
    </Button>
  );
}

/** The `+` on a list group header: new issue, already in that state. */
export function ComposeInState({ stateId, stateName }: { stateId: string; stateName: string }) {
  return (
    <button
      type="button"
      onClick={(event) => {
        // The header is a <summary>; a click would also fold the group.
        event.preventDefault();
        requestCompose({ stateId });
      }}
      aria-label={`New issue in ${stateName}`}
      title={`New issue in ${stateName}`}
      // On touch the hit area grows to 44px, so a near miss does not fold the group.
      className="relative grid size-6 place-items-center rounded-md text-tertiary transition-colors hover:bg-quaternary hover:text-primary pointer-coarse:before:absolute pointer-coarse:before:-inset-2.5 pointer-coarse:before:content-['']"
    >
      <IconPlus className="size-3.5" />
    </button>
  );
}
