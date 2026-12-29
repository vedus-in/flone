import Link from 'next/link';
import { Role } from '@prisma/client';

import {
  IconBoard,
  IconCycle,
  IconDocument,
  IconIssues,
  IconRepeat,
  IconSettings,
  IconViews,
} from '@/components/icons';
import { Assignee, IssueListView } from '@/components/issue-row';
import { PageBar, ProjectGlyph, ToolbarIconLink } from '@/components/page-bar';
import {
  atLeast,
  boardsPath,
  cyclePath,
  cyclesPath,
  docsPath,
  issuesPath,
  loadPage,
  orgSettingsPath,
  projectPath,
  projectSettingsPath,
  requireProjectByKey,
  viewsPath,
} from '@/lib/authz';
import { ensureCycles } from '@/lib/cycles';
import { prisma } from '@/lib/db';
import { loadCycleProgress, loadIssues, parseIssueFilters } from '@/lib/issues';
import { ROLE_LABEL } from '@/lib/model';
import { defaultComposeState } from '@/lib/states';
import { loadWorkspace } from '@/lib/workspace';

import { IssueComposer } from './issue-composer';
import { RowBoardMenu } from './row-board-menu';

/**
 * The project overview -- Linear's team home.
 *
 * Description, where to go next, who is in the team, and the one thing anybody
 * actually opens this page for: what is in flight right now.
 */

type Params = { orgSlug: string; workspaceSlug: string; projectKey: string };

const RANGE = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** The sidebar's destinations, in its order and with its icons. */
const GO_TO = [
  { key: 'issues', label: 'Issues', icon: IconIssues },
  { key: 'cycles', label: 'Cycles', icon: IconCycle },
  { key: 'boards', label: 'Boards', icon: IconBoard },
  { key: 'recurring', label: 'Recurring', icon: IconRepeat },
  { key: 'views', label: 'Views', icon: IconViews },
  { key: 'docs', label: 'Documents', icon: IconDocument },
] as const;

export default async function ProjectPage({ params }: { params: Promise<Params> }) {
  const { orgSlug, workspaceSlug, projectKey } = await params;

  // SPEC 5: the project segment is the uppercase key, normalized before it ever
  // reaches Prisma so a lowercase deep link still resolves.
  const ctx = await loadPage(() => requireProjectByKey(orgSlug, workspaceSlug, projectKey.toUpperCase()));

  const workspace = await loadWorkspace(ctx);
  const cycleState = await ensureCycles(ctx.project.id);

  const current = cycleState
    ? await prisma.cycle.findFirst({
        where: { projectId: ctx.project.id, number: cycleState.current },
        select: { id: true, number: true, name: true, startsAt: true, endsAt: true },
      })
    : null;

  const [inFlight, progress, memberships] = await Promise.all([
    loadIssues(ctx, {
      filters: parseIssueFilters({}, 'active'),
      ...(current ? { scope: { cycleId: current.id } } : {}),
      take: 25,
    }),
    current ? loadCycleProgress(ctx.project.id, current.id) : null,
    prisma.membership.findMany({
      where: { organizationId: ctx.org.id },
      orderBy: [{ role: 'asc' }, { user: { name: 'asc' } }, { id: 'asc' }],
      select: { id: true, role: true, user: { select: { id: true, name: true } } },
    }),
  ]);

  const paths: Record<(typeof GO_TO)[number]['key'], string> = {
    issues: issuesPath(ctx.org, ctx.project),
    cycles: cyclesPath(ctx.org, ctx.project),
    boards: boardsPath(ctx.org, ctx.project),
    recurring: `${projectPath(ctx.org, ctx.project)}/recurring`,
    views: viewsPath(ctx.org, ctx.project),
    docs: docsPath(ctx.org, ctx.project),
  };

  const composeState = defaultComposeState(workspace.states);
  const canManage = atLeast(ctx.role, Role.ADMIN);

  return (
    <>
      <PageBar
        crumbs={[
          {
            label: ctx.project.name,
            icon: <ProjectGlyph projectKey={ctx.project.key} />,
          },
        ]}
        actions={
          <>
            {canManage ? (
              <ToolbarIconLink href={projectSettingsPath(ctx.org, ctx.project)} label="Project settings">
                <IconSettings />
              </ToolbarIconLink>
            ) : null}
            {composeState ? (
              <IssueComposer
                projectId={ctx.project.id}
                projectKey={ctx.project.key}
                states={workspace.states}
                boards={workspace.boards}
                cycles={workspace.cycles}
                labels={workspace.labels}
                members={workspace.members}
                defaultStateId={composeState.id}
                defaultCycleId={current?.id ?? ''}
              />
            ) : null}
          </>
        }
      >
        <span className="rounded bg-tertiary px-1.5 py-0.5 font-mono text-[0.6875rem] text-tertiary">
          {ctx.project.key}
        </span>
      </PageBar>

      <div className="flex items-start">
        <section className="flex min-w-0 flex-1 flex-col py-2">
          <header className="flex h-10 flex-wrap items-center justify-between gap-2 px-4.5">
            <h2 className="flex min-w-0 items-center gap-2 text-sm font-medium text-primary">
              {current ? (
                <>
                  <IconCycle className="size-4 shrink-0 text-brand-secondary" />
                  <span className="truncate">{current.name ?? `Cycle ${current.number}`}</span>
                  <span className="shrink-0 text-xs font-normal text-tertiary max-sm:hidden">
                    {current.startsAt > new Date() ? 'Next cycle' : 'Current cycle'}
                  </span>
                </>
              ) : (
                'In progress'
              )}
            </h2>
            {current ? (
              <Link
                href={cyclePath(ctx.org, ctx.project, current.number)}
                className="text-xs text-tertiary no-underline tabular-nums hover:text-primary"
              >
                {RANGE.format(current.startsAt)} – {RANGE.format(current.endsAt)}
                {progress ? ` · ${progress.completed}/${progress.scope} done` : null}
              </Link>
            ) : null}
          </header>

          <IssueListView
            groups={inFlight.groups}
            renderAction={(row) => (
              <RowBoardMenu
                ticketId={row.id}
                issueLabel={row.label}
                boardId={row.board?.id ?? null}
                boards={workspace.boards}
              />
            )}
            emptyMessage={
              current
                ? 'Nothing active in this cycle yet.'
                : 'Nothing active right now.'
            }
            hideCycle={current !== null}
          />

          {inFlight.total > 25 ? (
            <Link
              href={issuesPath(ctx.org, ctx.project)}
              className="mx-4.5 mt-2 w-fit text-sm text-tertiary no-underline hover:text-primary"
            >
              See all {inFlight.total} active issues
            </Link>
          ) : null}
        </section>

        <aside className="sticky top-13 m-2 hidden w-[300px] shrink-0 flex-col gap-6 rounded-lg border border-secondary_alt bg-secondary p-4 lg:flex">
          <section className="flex flex-col gap-1.5">
            <h2 className="text-xs font-medium text-tertiary">About</h2>
            <p className="text-sm text-pretty text-secondary">
              {ctx.project.description ?? 'No description yet.'}
            </p>
          </section>

          <section className="flex flex-col gap-1">
            <h2 className="pb-1 text-xs font-medium text-tertiary">Go to</h2>
            <ul className="-mx-2 flex flex-col gap-px">
              {GO_TO.map((entry) => (
                <li key={entry.key}>
                  <Link
                    href={paths[entry.key]}
                    className="flex h-8 items-center gap-2 rounded-md px-2 text-sm text-secondary no-underline transition-colors hover:bg-quaternary hover:text-primary"
                  >
                    <entry.icon className="text-tertiary" />
                    {entry.label}
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section className="flex flex-col gap-1">
            <div className="flex items-center justify-between pb-1">
              <h2 className="text-xs font-medium text-tertiary">Members</h2>
              <Link
                href={orgSettingsPath(ctx.org)}
                className="text-xs text-tertiary no-underline hover:text-primary"
              >
                Manage
              </Link>
            </div>
            <ul className="flex flex-col">
              {memberships.map((membership) => (
                <li key={membership.id} className="flex h-8 items-center gap-2">
                  <Assignee name={membership.user.name} />
                  <span className="min-w-0 flex-1 truncate text-sm text-secondary">
                    {membership.user.name}
                  </span>
                  <span className="shrink-0 text-xs text-tertiary">
                    {ROLE_LABEL[membership.role]}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
