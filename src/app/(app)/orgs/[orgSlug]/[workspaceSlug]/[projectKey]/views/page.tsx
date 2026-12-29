import Link from 'next/link';

import { projectCrumb } from '@/components/crumbs';
import { EmptyState } from '@/components/empty-state';
import { IconViews } from '@/components/icons';
import { PageBar } from '@/components/page-bar';
import { MENU_DANGER_CLASS, MenuNote, RowMenu } from '@/components/settings-ui';
import { ButtonLink } from '@/components/ui';
import { issuesPath, loadPage, requireProjectByKey, visibleProject } from '@/lib/authz';
import { prisma } from '@/lib/db';
import { ActionForm } from '../../../../../action-form';
import { deleteSavedView } from '../actions';

/**
 * Saved views: named filters.
 *
 * A view is a stored query string and a name, so replaying one is a plain link
 * back to the issues list. Nothing is duplicated and nothing can go stale
 * against the filters the list actually understands -- a view naming a label
 * that was since deleted simply shows the unfiltered list.
 *
 * Private views belong to their creator. The `where` clause makes that a
 * database predicate rather than a render-time `if`, so another member's private
 * view is not merely hidden -- it is never fetched.
 */

/** One template for the header and every row, so the columns line up. */
const ROW =
  'grid grid-cols-[minmax(0,1fr)_1.75rem] items-center gap-3 sm:grid-cols-[minmax(0,1fr)_8rem_7rem_1.75rem]';

type Params = { orgSlug: string; workspaceSlug: string; projectKey: string };

const DATE = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeZone: 'UTC',
});

export default async function ViewsPage({ params }: { params: Promise<Params> }) {
  const { orgSlug, workspaceSlug, projectKey } = await params;
  const ctx = await loadPage(() => requireProjectByKey(orgSlug, workspaceSlug, projectKey.toUpperCase()));

  const views = await prisma.savedView.findMany({
    where: {
      projectId: ctx.project.id,
      // Shared, or your own. Never anyone else's private view.
      OR: [{ isShared: true }, { createdById: ctx.user.id }],
      project: visibleProject(ctx.user.id),
    },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      name: true,
      query: true,
      isShared: true,
      createdAt: true,
      createdById: true,
      createdBy: { select: { name: true } },
    },
  });

  const base = issuesPath(ctx.org, ctx.project);
  const canManage = ctx.role === 'ADMIN' || ctx.role === 'OWNER';

  return (
    <>
      <PageBar crumbs={[projectCrumb(ctx.org, ctx.project), { label: 'Views' }]} />

      {views.length === 0 ? (
        <EmptyState
          icon={<IconViews className="size-5" />}
          title="No saved views"
          description="Filter the issues list, then choose “Save as view”. The filter is kept here under a name."
        >
          <ButtonLink href={base}>Go to issues</ButtonLink>
        </EmptyState>
      ) : (
        <section aria-label="Saved views">
          <div
            className={`${ROW} h-9 border-b border-tertiary px-4.5 text-xs text-tertiary`}
            aria-hidden="true"
          >
            <span>Name</span>
            <span className="max-sm:hidden">Created by</span>
            <span className="max-sm:hidden">Created</span>
          </div>

          <ul className="flex flex-col">
            {views.map((view) => (
              <li
                key={view.id}
                className={`${ROW} relative h-11 px-4.5 text-sm transition-colors hover:bg-secondary has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-focus-ring`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <IconViews className="size-4 shrink-0 text-tertiary" />
                  <Link
                    href={`${base}${view.query ? `?${view.query}` : ''}`}
                    className="truncate font-medium text-primary no-underline outline-none after:absolute after:inset-0 after:content-['']"
                  >
                    {view.name}
                  </Link>
                  {!view.isShared ? (
                    <span className="shrink-0 rounded-full border border-secondary px-2 py-px text-[0.6875rem] text-tertiary">
                      Private
                    </span>
                  ) : null}
                </span>

                <span className="truncate text-xs text-tertiary max-sm:hidden">
                  {view.createdBy.name}
                </span>
                <span className="text-xs text-tertiary tabular-nums max-sm:hidden">
                  {DATE.format(view.createdAt)}
                </span>

                {view.createdById === ctx.user.id || canManage ? (
                  <RowMenu label={`More actions for ${view.name}`}>
                    <MenuNote>
                      {view.isShared
                        ? 'Removes it for everyone. The issues are not touched.'
                        : 'Removes it from your list. The issues are not touched.'}
                    </MenuNote>
                    <ActionForm
                      action={deleteSavedView}
                      className="flex flex-col gap-2"
                      aria-label={`Delete ${view.name}`}
                    >
                      <input type="hidden" name="projectId" value={ctx.project.id} />
                      <input type="hidden" name="viewId" value={view.id} />
                      <button type="submit" className={MENU_DANGER_CLASS}>
                        Delete view
                      </button>
                    </ActionForm>
                  </RowMenu>
                ) : null}
              </li>
            ))}
          </ul>

          <p className="px-4.5 py-3 text-xs text-tertiary">
            To add a view, filter the{' '}
            <Link href={base} className="text-secondary underline underline-offset-2 hover:text-primary">
              issues list
            </Link>{' '}
            and choose &ldquo;Save as view&rdquo;.
          </p>
        </section>
      )}
    </>
  );
}
