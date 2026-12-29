import { DetailsMenu } from '@/components/details-menu';

import { ActionForm } from '../../../../../action-form';
import { createSavedView } from '../actions';

/**
 * "Save this filter as a view."
 *
 * A small panel rather than a dialog: it is one text field, and it only appears
 * once a filter is actually set.
 *
 * The view stores the query string it was saved from, so replaying it is a plain
 * link and there is no second filter language to keep in sync.
 *
 * Below `lg` the panel spans the caller's positioned row instead of hanging off
 * the summary, which can sit far enough right to push Save off the screen.
 */
export function SaveViewForm({ projectId, query }: { projectId: string; query: string }) {
  return (
    <DetailsMenu className="w-fit lg:relative">
      <summary className="h-6 w-fit cursor-pointer list-none rounded-md px-2 text-xs leading-6 text-tertiary transition-colors outline-focus-ring hover:bg-secondary hover:text-primary focus-visible:outline-2">
        Save as view
      </summary>
      <div className="absolute inset-x-2.5 z-30 mt-1 rounded-lg border border-secondary_alt bg-elevated p-2 shadow-lg lg:inset-x-auto lg:start-0 lg:top-7 lg:mt-0 lg:w-max">
        <ActionForm
          action={createSavedView}
          className="flex flex-wrap items-center gap-2"
          aria-label="Save this view"
          resetOnSuccess
          dismissOnSuccess
        >
          <input type="hidden" name="projectId" value={projectId} />
          <input type="hidden" name="query" value={query} />
          <input
            name="name"
            required
            maxLength={60}
            autoComplete="off"
            placeholder="View name"
            aria-label="View name"
            className="h-7 rounded-md border border-primary bg-secondary_subtle px-2.5 text-sm text-primary placeholder:text-placeholder focus:border-brand focus:outline-none"
          />
          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-tertiary">
            <input
              type="checkbox"
              name="isShared"
              defaultChecked
              className="size-3.5"
            />
            Share with the team
          </label>
          <button
            type="submit"
            className="h-7 rounded-md bg-brand-solid px-3 text-sm font-medium text-white transition-colors outline-focus-ring hover:bg-brand-solid_hover focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            Save
          </button>
        </ActionForm>
      </div>
    </DetailsMenu>
  );
}
