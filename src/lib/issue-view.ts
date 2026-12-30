import { Priority, WorkflowStateType } from '@prisma/client';

/**
 * What the organization's Issues page is showing: which tab, which filters, a
 * list or a board, and how the list is grouped.
 *
 * All of it lives in the query string, so every view is a link. Layout and
 * grouping are also remembered in a cookie, because they are how a person likes
 * to look at things rather than what they are looking for.
 *
 * Not `server-only` and free of path aliases, like `model.ts`: the page parses
 * with it, the client writes the cookie it names, and `scripts/check-model.ts`
 * imports it straight from Node.
 */

export const VIEW_TABS = ['all', 'focus', 'mine', 'active', 'backlog'] as const;
export type ViewTabId = (typeof VIEW_TABS)[number];

export const VIEW_TAB_LABEL: Record<ViewTabId, string> = {
  all: 'All issues',
  focus: 'Focus',
  mine: 'Assigned to me',
  active: 'Active',
  backlog: 'Backlog',
};

const EVERY_TYPE = Object.values(WorkflowStateType);

export const VIEW_TAB_TYPES: Record<ViewTabId, readonly WorkflowStateType[]> = {
  all: EVERY_TYPE,
  focus: EVERY_TYPE,
  mine: EVERY_TYPE,
  active: [WorkflowStateType.UNSTARTED, WorkflowStateType.STARTED],
  backlog: [WorkflowStateType.BACKLOG],
};

export const VIEW_LAYOUTS = ['list', 'board'] as const;
export type ViewLayout = (typeof VIEW_LAYOUTS)[number];

export const VIEW_GROUPINGS = ['status', 'project', 'priority'] as const;
export type ViewGrouping = (typeof VIEW_GROUPINGS)[number];

export const VIEW_GROUPING_LABEL: Record<ViewGrouping, string> = {
  status: 'Status',
  project: 'Project',
  priority: 'Priority',
};

export type IssueView = {
  tab: ViewTabId;
  projectId: string | null;
  workspaceId: string | null;
  assigneeId: string | null;
  priority: Priority | null;
  query: string | null;
  layout: ViewLayout;
  grouping: ViewGrouping;
};

/** Holds `<layout>.<grouping>`. */
export const VIEW_COOKIE = 'flone_issue_view';

function member<T extends string>(values: readonly T[], value: string | null): T | null {
  return values.find((candidate) => candidate === value) ?? null;
}

/**
 * Read a view out of the URL, falling back to the remembered layout.
 *
 * Anything unrecognised is dropped rather than rejected: a stale link naming a
 * deleted project should show an unfiltered or empty list, not a 400.
 */
export function parseIssueView(
  params: Record<string, string | string[] | undefined>,
  remembered: string | undefined,
): IssueView {
  const one = (key: string): string | null => {
    const value = params[key];
    const raw = (Array.isArray(value) ? value[0] : value)?.trim();
    return raw && raw.length <= 200 ? raw : null;
  };
  const [layout = null, grouping = null] = remembered?.split('.') ?? [];

  return {
    tab: member(VIEW_TABS, one('tab')) ?? 'all',
    projectId: one('project'),
    workspaceId: one('workspace'),
    assigneeId: one('assignee'),
    priority: member(Object.values(Priority), one('priority')),
    query: one('q'),
    layout: member(VIEW_LAYOUTS, one('layout')) ?? member(VIEW_LAYOUTS, layout) ?? 'list',
    grouping: member(VIEW_GROUPINGS, one('group')) ?? member(VIEW_GROUPINGS, grouping) ?? 'status',
  };
}

/**
 * The query string for this view with some of it changed; null clears a filter.
 *
 * Layout and grouping appear only when the patch names them. Every other link
 * leaves them to the cookie, which keeps shared links about WHAT is shown.
 */
export function issueViewQuery(
  view: IssueView,
  patch: Partial<
    Record<'tab' | 'project' | 'workspace' | 'assignee' | 'priority' | 'q' | 'layout' | 'group', string | null>
  > = {},
): string {
  const params = new URLSearchParams();
  const base = {
    tab: view.tab === 'all' ? null : view.tab,
    project: view.projectId,
    workspace: view.workspaceId,
    assignee: view.assigneeId,
    priority: view.priority,
    q: view.query,
  };
  for (const [key, value] of Object.entries({ ...base, ...patch })) {
    if (value && !(key === 'tab' && value === 'all')) params.set(key, value);
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}

/** `ENG-12`, the way people name an issue: a project key and a number. */
export function issueKeyOf(query: string): { key: string; number: number } | null {
  const match = /^([A-Za-z][A-Za-z0-9]{1,9})-(\d{1,9})$/.exec(query.trim());
  return match ? { key: match[1].toUpperCase(), number: Number(match[2]) } : null;
}
