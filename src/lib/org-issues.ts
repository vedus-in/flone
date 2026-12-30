import 'server-only';

import { Prisma, WorkflowStateType } from '@prisma/client';

import { visibleProject, type OrgRef } from '@/lib/authz';
import { prisma } from '@/lib/db';
import { ISSUE_SELECT, loadChildProgress, toIssueRow, utcToday, type IssueRow } from '@/lib/issues';
import { issueKeyOf, VIEW_TAB_TYPES, type IssueView } from '@/lib/issue-view';
import { arrangeColumns, isOpen } from '@/lib/model';
import { STATE_ORDER, WORKSPACE_ORDER } from '@/lib/validation';

/**
 * Reads behind the organization's Issues page: every issue in every project the
 * viewer can see, plus what its filters and pickers offer.
 *
 * Rows are shaped by the same code as a project's own list. What differs is that
 * nothing here can lean on a project id from the URL, so every query carries
 * `visibleProject` for this organization instead -- a private project the viewer
 * is not on contributes no row, no filter option and no count.
 */

type OrgScope = { user: { id: string }; org: OrgRef; role: string };

export type OrgIssueRow = IssueRow & {
  project: { id: string; key: string; name: string };
  /** On the VIEWER's Focus list. Nobody else can see it there. */
  focused: boolean;
};

export type OrgIssues = {
  rows: OrgIssueRow[];
  total: number;
  /** True when a cap trimmed the result, so the UI can say so. */
  truncated: boolean;
};

export const OPEN_LIMIT = 500;
/** Finished work is reference, not a plan: the latest is enough. */
export const FINISHED_LIMIT = 100;

/**
 * The default, until somebody drags a column into an order of their own: most
 * urgent first, then most recently touched. `Ticket.position` is dense per
 * (project, state) and says nothing across projects. The enum is declared
 * NONE..URGENT, so `desc` really is "urgent at the top".
 */
const OPEN_ORDER = [
  { priority: 'desc' as const },
  { updatedAt: 'desc' as const },
  { id: 'asc' as const },
];
const FINISHED_ORDER = [{ updatedAt: 'desc' as const }, { id: 'asc' as const }];

/**
 * One whole column of the Issues board, top to bottom, as ids: what a drop is
 * worked into. Every project in the organization is in it, including any the
 * person dropping cannot see, because the order is one everybody shares and
 * leaving some out would shuffle them for the people who can. It goes back into
 * the database and never to the client.
 */
export async function loadColumn(
  tx: Prisma.TransactionClient,
  organizationId: string,
  type: WorkflowStateType,
): Promise<string[]> {
  const rows = await tx.ticket.findMany({
    where: { project: { workspace: { organizationId } }, state: { type } },
    orderBy: isOpen(type) ? OPEN_ORDER : FINISHED_ORDER,
    select: { id: true, columnType: true, columnPosition: true, state: { select: { type: true } } },
  });
  return arrangeColumns(rows).map((row) => row.id);
}

/**
 * How a Focus list reads: the arrangement first, then the default for a list
 * nobody has dragged, where every `position` is still 0. Shared by the page, the
 * drop that rearranges it and the MCP tool, so all three see the same list.
 */
export const FOCUS_ORDER = [
  { position: 'asc' },
  { ticket: { priority: 'desc' } },
  { ticket: { updatedAt: 'desc' } },
  { id: 'asc' },
] satisfies Prisma.ChallengePickOrderByWithRelationInput[];

function selectFor(userId: string) {
  return {
    ...ISSUE_SELECT,
    columnType: true,
    columnPosition: true,
    project: {
      select: { id: true, name: true, key: true, workspace: { select: { slug: true } } },
    },
    challengePicks: { where: { userId }, select: { id: true } },
  } satisfies Prisma.TicketSelect;
}

function whereFor(ctx: OrgScope, view: IssueView): Prisma.TicketWhereInput {
  const named = view.query ? issueKeyOf(view.query) : null;
  return {
    project: visibleProject(ctx.user.id, {
      organizationId: ctx.org.id,
      ...(view.projectId ? { id: view.projectId } : {}),
      ...(view.workspaceId ? { workspaceId: view.workspaceId } : {}),
      ...(named ? { key: named.key } : {}),
    }),
    ...(named
      ? { number: named.number }
      : view.query
        ? // A filter box, not full-text search -- the same call the project's
          // own list makes, and a trigram index is not worth carrying for it.
          { title: { contains: view.query, mode: Prisma.QueryMode.insensitive } }
        : {}),
    ...(view.priority ? { priority: view.priority } : {}),
    ...(view.assigneeId ? { assigneeId: view.assigneeId } : {}),
    // Combined with the filter above rather than overwriting it, so "assigned to
    // me" plus "assignee is Dana" is empty instead of silently Dana's.
    ...(view.tab === 'mine' ? { AND: { assigneeId: ctx.user.id } } : {}),
  };
}

export async function loadOrgIssues(ctx: OrgScope, view: IssueView): Promise<OrgIssues> {
  const select = selectFor(ctx.user.id);
  const where = whereFor(ctx, view);

  let found: Array<Prisma.TicketGetPayload<{ select: typeof select }>>;
  let total: number;

  if (view.tab === 'focus') {
    const picked: Prisma.ChallengePickWhereInput = { userId: ctx.user.id, ticket: where };
    const [picks, count] = await Promise.all([
      prisma.challengePick.findMany({
        where: picked,
        orderBy: FOCUS_ORDER,
        take: OPEN_LIMIT,
        select: { ticket: { select } },
      }),
      prisma.challengePick.count({ where: picked }),
    ]);
    found = picks.map((pick) => pick.ticket);
    total = count;
  } else {
    // Open and finished work are capped apart, so a year of closed issues can
    // never push today's off the page.
    const types = VIEW_TAB_TYPES[view.tab];
    const of = (kept: WorkflowStateType[]): Prisma.TicketWhereInput => ({
      ...where,
      state: { type: { in: kept } },
    });
    const finished = types.filter((type) => !isOpen(type));
    const [open, done, count] = await Promise.all([
      prisma.ticket.findMany({
        where: of(types.filter(isOpen)),
        orderBy: OPEN_ORDER,
        take: OPEN_LIMIT,
        select,
      }),
      finished.length > 0
        ? prisma.ticket.findMany({
            where: of(finished),
            orderBy: FINISHED_ORDER,
            take: FINISHED_LIMIT,
            select,
          })
        : [],
      prisma.ticket.count({ where: of([...types]) }),
    ]);
    found = [...open, ...done];
    // Arranged after the caps, which are still about what is most urgent. Under
    // any other grouping these columns are not on screen, and their order would
    // only look like none at all.
    if (view.layout === 'board' || view.grouping === 'status') found = arrangeColumns(found);
    total = count;
  }

  const childProgress = await loadChildProgress(
    ctx,
    found.filter((row) => row._count.children > 0).map((row) => row.id),
  );
  const startOfToday = utcToday();

  const rows = found.map(({ project, challengePicks, ...ticket }) => ({
    ...toIssueRow(
      ticket,
      {
        ...ctx,
        project: {
          id: project.id,
          name: project.name,
          key: project.key,
          description: null,
          workspaceSlug: project.workspace.slug,
        },
      },
      childProgress,
      startOfToday,
    ),
    project: { id: project.id, key: project.key, name: project.name },
    focused: challengePicks.length > 0,
  }));

  return { rows, total, truncated: total > rows.length };
}

export type OrgState = {
  id: string;
  name: string;
  type: WorkflowStateType;
  color: string;
};

export type OrgIssueOptions = {
  /** In sidebar order, each with the projects the viewer can see. */
  workspaces: Array<{
    id: string;
    name: string;
    slug: string;
    projects: Array<{ id: string; key: string; name: string }>;
  }>;
  members: Array<{ id: string; name: string }>;
  /** Every project's own states, in board order, keyed by project id. */
  statesByProject: Record<string, OrgState[]>;
  /** How much of the viewer's Focus list is still open. */
  openFocus: number;
};

export async function loadOrgIssueOptions(ctx: OrgScope): Promise<OrgIssueOptions> {
  const visible = visibleProject(ctx.user.id, { organizationId: ctx.org.id });

  const [workspaces, memberships, states, openFocus] = await Promise.all([
    prisma.workspace.findMany({
      where: {
        organizationId: ctx.org.id,
        organization: { memberships: { some: { userId: ctx.user.id } } },
      },
      orderBy: WORKSPACE_ORDER,
      select: {
        id: true,
        name: true,
        slug: true,
        projects: {
          where: visibleProject(ctx.user.id),
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          select: { id: true, key: true, name: true },
        },
      },
    }),
    prisma.membership.findMany({
      where: {
        organization: { id: ctx.org.id, memberships: { some: { userId: ctx.user.id } } },
      },
      orderBy: [{ user: { name: 'asc' } }, { userId: 'asc' }],
      select: { user: { select: { id: true, name: true } } },
    }),
    prisma.workflowState.findMany({
      where: { project: visible },
      orderBy: STATE_ORDER,
      select: { id: true, name: true, type: true, color: true, projectId: true },
    }),
    prisma.challengePick.count({
      where: {
        userId: ctx.user.id,
        ticket: {
          project: visible,
          state: { type: { in: Object.values(WorkflowStateType).filter(isOpen) } },
        },
      },
    }),
  ]);

  const statesByProject: Record<string, OrgState[]> = {};
  for (const { projectId, ...state } of states) (statesByProject[projectId] ??= []).push(state);

  return {
    workspaces,
    members: memberships.map((row) => row.user),
    statesByProject,
    openFocus,
  };
}

