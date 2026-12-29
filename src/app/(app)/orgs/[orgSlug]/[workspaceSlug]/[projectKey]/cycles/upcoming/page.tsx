import Link from 'next/link';

import { projectCrumb } from '@/components/crumbs';
import { EmptyState } from '@/components/empty-state';
import { IconCycle } from '@/components/icons';
import { IssueListView } from '@/components/issue-row';
import { PageBar } from '@/components/page-bar';
import { cyclePath, cyclesPath, loadPage, requireProjectByKey } from '@/lib/authz';
import { ensureCycles, listCycles } from '@/lib/cycles';
import { loadIssues, parseIssueFilters } from '@/lib/issues';
import { loadWorkspace } from '@/lib/workspace';

import { RowBoardMenu } from '../../row-board-menu';

/**
 * Every cycle that has not started yet.
 *
 * One list per upcoming cycle rather than one combined list: the point of the
 * page is to see how the next few sprints are shaped, and merging them would
 * lose exactly the boundary you came to look at.
 */

type Params = { orgSlug: string; workspaceSlug: string; projectKey: string };

const RANGE = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export default async function UpcomingCyclesPage({ params }: { params: Promise<Params> }) {
  const { orgSlug, workspaceSlug, projectKey } = await params;
  const ctx = await loadPage(() => requireProjectByKey(orgSlug, workspaceSlug, projectKey.toUpperCase()));

  const state = await ensureCycles(ctx.project.id);
  const crumbs = [
    projectCrumb(ctx.org, ctx.project),
    { label: 'Cycles', href: cyclesPath(ctx.org, ctx.project) },
    { label: 'Upcoming' },
  ];

  if (!state) {
    return (
      <>
        <PageBar crumbs={crumbs} />
        <EmptyState
          icon={<IconCycle className="size-5" />}
          title="Cycles are off"
          description="An owner or admin can turn them on in the project settings."
        />
      </>
    );
  }

  // From the current one, not the one after it: a new project's first cycle can
  // still be ahead.
  const now = new Date();
  const cycles = (await listCycles(ctx.project.id, state.current))
    .filter((cycle) => cycle.startsAt > now)
    .slice(0, 6);
  const filters = parseIssueFilters({}, 'all');

  const [workspace, sections] = await Promise.all([
    loadWorkspace(ctx),
    Promise.all(
      cycles.map(async (cycle) => ({
        cycle,
        loaded: await loadIssues(ctx, { filters, scope: { cycleId: cycle.id } }),
      })),
    ),
  ]);

  return (
    <>
      <PageBar crumbs={crumbs} />

      {sections.length === 0 ? (
        <EmptyState
          icon={<IconCycle className="size-5" />}
          title="No upcoming cycles"
          description="New cycles appear here as the project's schedule reaches them."
        />
      ) : (
        sections.map(({ cycle, loaded }) => (
          <section key={cycle.id} className="flex flex-col pt-2 pb-4">
            <header className="flex h-10 items-center gap-2 px-4.5">
              <IconCycle className="size-4 shrink-0 text-tertiary" />
              <Link
                href={cyclePath(ctx.org, ctx.project, cycle.number)}
                className="min-w-0 truncate text-sm font-medium text-primary no-underline hover:underline"
              >
                {cycle.name ?? `Cycle ${cycle.number}`}
              </Link>
              <span className="shrink-0 text-xs text-tertiary tabular-nums">
                {RANGE.format(cycle.startsAt)} – {RANGE.format(cycle.endsAt)}
              </span>
              <span className="ms-auto shrink-0 text-xs text-tertiary tabular-nums">
                {loaded.total} {loaded.total === 1 ? 'issue' : 'issues'}
              </span>
            </header>
            <IssueListView
              groups={loaded.groups}
              renderAction={(row) => (
                <RowBoardMenu
                  ticketId={row.id}
                  issueLabel={row.label}
                  boardId={row.board?.id ?? null}
                  boards={workspace.boards}
                />
              )}
              emptyMessage={
                <p className="px-4.5 py-3 text-sm text-tertiary">Nothing planned for this cycle yet.</p>
              }
              hideCycle
            />
          </section>
        ))
      )}
    </>
  );
}
