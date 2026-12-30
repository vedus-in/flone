import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { Role, WorkflowStateType } from '@prisma/client';

import { ComposeButton, NewIssueButton } from '@/components/compose';
import { EmptyState } from '@/components/empty-state';
import { FilterChips, type FilterChip } from '@/components/filter-chips';
import { FilterMenu, type FilterGroup } from '@/components/filter-menu';
import { IconFolder, IconIssues, IconSearch, IconStar } from '@/components/icons';
import { PageBar, PageToolbar, ViewTab } from '@/components/page-bar';
import { ButtonLink } from '@/components/ui';
import { atLeast, loadPage, orgIssuesPath, orgProjectsPath, requireOrgBySlug } from '@/lib/authz';
import {
  issueViewQuery,
  parseIssueView,
  VIEW_COOKIE,
  VIEW_TABS,
  VIEW_TAB_LABEL,
  VIEW_TAB_TYPES,
  type ViewTabId,
} from '@/lib/issue-view';
import { isOpen, PRIORITY_LABEL, PRIORITY_ORDER } from '@/lib/model';
import { FINISHED_LIMIT, OPEN_LIMIT, loadOrgIssueOptions, loadOrgIssues } from '@/lib/org-issues';

import { IssueEditing } from './issue-pickers';
import { IssuesBoard } from './issues-board';
import { IssuesList } from './issues-list';
import { ClearFinished, ViewControls } from './view-controls';

/**
 * Every issue in the organization, from every project the viewer can see. This
 * is where the organization opens, and where a day's work happens: projects are
 * set up once and then only show here as a filter and a coloured tile.
 *
 * The tabs are the same list narrowed: Focus is the viewer's own starred issues,
 * the others are what their names say.
 *
 * The view lives entirely in the query string, so each one is a link. Only how
 * it is laid out falls back to a cookie -- see `@/lib/issue-view`.
 */

export const metadata: Metadata = { title: 'Issues' };

type Search = Record<string, string | string[] | undefined>;

const EMPTY: Record<ViewTabId, { title: string; description: string }> = {
  all: { title: 'No issues yet', description: 'An issue is one piece of work: a bug, a task, an idea.' },
  focus: {
    title: 'Nothing in focus',
    description:
      'Star the issues you want to concentrate on and they gather here. Only you see this list.',
  },
  mine: { title: 'Nothing assigned to you', description: 'Issues you are responsible for show up here.' },
  active: { title: 'No active issues', description: 'Issues marked Todo or In Progress show up here.' },
  backlog: {
    title: 'The backlog is empty',
    description: 'Issues you want to keep but not start yet land here.',
  },
};

export default async function OrgIssuesPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Search>;
}) {
  const { orgSlug } = await params;
  const ctx = await loadPage(() => requireOrgBySlug(orgSlug));
  const view = parseIssueView(await searchParams, (await cookies()).get(VIEW_COOKIE)?.value);

  const [{ rows, total, truncated }, options] = await Promise.all([
    loadOrgIssues(ctx, view),
    loadOrgIssueOptions(ctx),
  ]);

  const base = orgIssuesPath(ctx.org);
  const href = (patch: Parameters<typeof issueViewQuery>[1]) => `${base}${issueViewQuery(view, patch)}`;

  const projects = options.workspaces.flatMap((workspace) => workspace.projects);
  if (projects.length === 0) {
    const first = options.workspaces[0];
    const setup = orgProjectsPath(ctx.org);
    return (
      <>
        <PageBar crumbs={[{ label: 'Issues', icon: <IconIssues className="size-3.5 text-tertiary" /> }]} />
        <EmptyState
          icon={<IconFolder className="size-5" />}
          title="Set up your first project"
          description={
            atLeast(ctx.role, Role.ADMIN)
              ? 'You do this once. After that, every issue from every project shows up here.'
              : 'Ask an owner or admin to create one. Every issue from every project shows up here.'
          }
        >
          {atLeast(ctx.role, Role.ADMIN) ? (
            <ButtonLink
              href={
                first
                  ? `${setup}?dialog=new-project-${encodeURIComponent(first.slug)}`
                  : `${setup}?dialog=new-workspace`
              }
            >
              {first ? 'New project' : 'New workspace'}
            </ButtonLink>
          ) : null}
        </EmptyState>
      </>
    );
  }

  const filterGroups: FilterGroup[] = [
    {
      id: 'project',
      label: 'Project',
      options: projects.map((project) => ({
        id: `project-${project.id}`,
        label: project.name,
        href: href({ project: view.projectId === project.id ? null : project.id }),
        active: view.projectId === project.id,
        glyph: { type: 'project', projectKey: project.key },
      })),
    },
    // With one workspace the filter could only ever say "everything".
    ...(options.workspaces.length > 1
      ? [
          {
            id: 'workspace',
            label: 'Workspace',
            options: options.workspaces.map((workspace) => ({
              id: `workspace-${workspace.id}`,
              label: workspace.name,
              href: href({ workspace: view.workspaceId === workspace.id ? null : workspace.id }),
              active: view.workspaceId === workspace.id,
            })),
          },
        ]
      : []),
    // "Assigned to me" has already answered this one.
    ...(view.tab === 'mine'
      ? []
      : [
          {
            id: 'assignee',
            label: 'Assignee',
            options: options.members.map((member) => ({
              id: `assignee-${member.id}`,
              label: member.name,
              href: href({ assignee: view.assigneeId === member.id ? null : member.id }),
              active: view.assigneeId === member.id,
              glyph: { type: 'person', name: member.name } as const,
            })),
          },
        ]),
    {
      id: 'priority',
      label: 'Priority',
      options: PRIORITY_ORDER.map((priority) => ({
        id: `priority-${priority}`,
        label: PRIORITY_LABEL[priority],
        href: href({ priority: view.priority === priority ? null : priority }),
        active: view.priority === priority,
        glyph: { type: 'priority', value: priority },
      })),
    },
  ];

  // A filter naming something that is gone, or that the viewer cannot see, still
  // gets a chip: it is why the list is empty, and the chip is how to drop it.
  const chips: FilterChip[] = [];
  if (view.projectId) {
    const project = projects.find((row) => row.id === view.projectId);
    chips.push({ field: 'Project', value: project?.name ?? 'Unavailable', clear: href({ project: null }) });
  }
  const workspace = options.workspaces.find((row) => row.id === view.workspaceId);
  if (view.workspaceId) {
    chips.push({ field: 'Workspace', value: workspace?.name ?? 'Unavailable', clear: href({ workspace: null }) });
  }
  if (view.assigneeId) {
    const member = options.members.find((row) => row.id === view.assigneeId);
    chips.push({ field: 'Assignee', value: member?.name ?? 'Unavailable', clear: href({ assignee: null }) });
  }
  if (view.priority) {
    chips.push({ field: 'Priority', value: PRIORITY_LABEL[view.priority], clear: href({ priority: null }) });
  }
  if (view.query) chips.push({ field: 'Search', value: `“${view.query}”`, clear: href({ q: null }) });
  const filtered = chips.length > 0;
  const clearHref = href({ project: null, workspace: null, assignee: null, priority: null, q: null });

  const finished = rows.filter((row) => !isOpen(row.state.type)).length;
  // Canceled is rare enough that an empty column for it is only in the way.
  const boardTypes = VIEW_TAB_TYPES[view.tab].filter(
    (type) =>
      type !== WorkflowStateType.CANCELED || rows.some((row) => row.state.type === type),
  );

  return (
    <>
      <PageBar
        crumbs={[{ label: 'Issues', icon: <IconIssues className="size-3.5 text-tertiary" /> }]}
        actions={
          <NewIssueButton
            // What you are looking at is what you are filing, so the new issue
            // lands in the list it was created from.
            defaults={{
              projectId: view.projectId ?? workspace?.projects[0]?.id,
              priority: view.priority ?? undefined,
              assigneeId: view.tab === 'mine' ? ctx.user.id : (view.assigneeId ?? undefined),
              stateType: view.tab === 'backlog' ? WorkflowStateType.BACKLOG : undefined,
              focus: view.tab === 'focus' || undefined,
            }}
          />
        }
      />

      <PageToolbar
        actions={
          <>
            {/* A native GET form, like the project's own list: no client state,
                and the URL it leads to is the shareable thing. */}
            <form method="get" action={base} role="search" className="relative flex items-center max-sm:flex-1">
              {view.tab === 'all' ? null : <input type="hidden" name="tab" value={view.tab} />}
              {view.projectId ? <input type="hidden" name="project" value={view.projectId} /> : null}
              {view.workspaceId ? <input type="hidden" name="workspace" value={view.workspaceId} /> : null}
              {view.assigneeId ? <input type="hidden" name="assignee" value={view.assigneeId} /> : null}
              {view.priority ? <input type="hidden" name="priority" value={view.priority} /> : null}
              <IconSearch className="pointer-events-none absolute start-2 size-3.5 text-tertiary" />
              <input
                // Uncontrolled, so a cleared or changed search has to remount it.
                key={view.query ?? ''}
                type="search"
                name="q"
                defaultValue={view.query ?? ''}
                placeholder="Search…"
                maxLength={200}
                aria-label="Search by title or issue ID"
                title="Search by title or issue ID"
                className="h-7 w-28 rounded-md border border-transparent bg-transparent ps-7 pe-2 text-xs text-primary transition-[width,border-color] placeholder:text-tertiary hover:border-secondary focus:w-44 focus:border-primary focus:outline-none max-sm:w-full max-sm:border-secondary max-sm:focus:w-full"
              />
            </form>
            {view.tab === 'focus' && finished > 0 && !filtered ? (
              <ClearFinished orgSlug={ctx.org.slug} count={finished} />
            ) : null}
            <FilterMenu
              groups={filterGroups}
              activeCount={chips.filter((chip) => chip.field !== 'Search').length}
            />
            <ViewControls
              layout={view.layout}
              grouping={view.grouping}
              layoutHrefs={{ list: href({ layout: 'list' }), board: href({ layout: 'board' }) }}
              groupingHrefs={{
                status: href({ group: 'status' }),
                project: href({ group: 'project' }),
                priority: href({ group: 'priority' }),
              }}
            />
            <span className="px-2 text-xs whitespace-nowrap text-tertiary tabular-nums max-sm:hidden">
              {total} {total === 1 ? 'issue' : 'issues'}
            </span>
          </>
        }
      >
        <nav aria-label="Issue view" className="flex items-center gap-1.5">
          {VIEW_TABS.map((tab) => (
            <ViewTab
              key={tab}
              href={href({ tab, ...(tab === 'mine' ? { assignee: null } : {}) })}
              active={view.tab === tab}
            >
              {tab === 'focus' ? <IconStar className="size-3" /> : null}
              {VIEW_TAB_LABEL[tab]}
              {tab === 'focus' && options.openFocus > 0 ? (
                <span className="text-tertiary tabular-nums">{options.openFocus}</span>
              ) : null}
            </ViewTab>
          ))}
        </nav>
      </PageToolbar>

      {filtered ? <FilterChips chips={chips} clearHref={clearHref} /> : null}

      <IssueEditing statesByProject={options.statesByProject}>
        {rows.length === 0 ? (
          filtered ? (
            <EmptyState
              icon={<IconSearch className="size-5" />}
              title="No matching issues"
              description={
                view.tab === 'all'
                  ? 'Nothing matches these filters.'
                  : `Nothing under ${VIEW_TAB_LABEL[view.tab]} matches these filters.`
              }
            >
              <ButtonLink href={clearHref}>Clear filters</ButtonLink>
            </EmptyState>
          ) : (
            <EmptyState
              icon={view.tab === 'focus' ? <IconStar className="size-5" /> : <IconIssues className="size-5" />}
              title={EMPTY[view.tab].title}
              description={EMPTY[view.tab].description}
            >
              {view.tab === 'focus' ? <ButtonLink href={href({ tab: null })}>Browse all issues</ButtonLink> : null}
              <ComposeButton />
            </EmptyState>
          )
        ) : view.layout === 'board' ? (
          <IssuesBoard
            // Its columns are state, so a tab with other columns is another board.
            key={boardTypes.join()}
            rows={rows}
            types={boardTypes}
            arrangeable={view.tab === 'focus'}
          />
        ) : (
          <div className="pb-6">
            <IssuesList rows={rows} grouping={view.grouping} hideProject={Boolean(view.projectId)} />
          </div>
        )}
      </IssueEditing>

      {truncated ? (
        <p className="px-4.5 pb-6 text-xs text-tertiary">
          {view.tab === 'focus'
            ? `Showing the first ${OPEN_LIMIT} issues.`
            : `Showing the ${OPEN_LIMIT} most urgent open issues and the ${FINISHED_LIMIT} most recently finished.`}{' '}
          Narrow the filters to see the rest.
        </p>
      ) : null}
    </>
  );
}
