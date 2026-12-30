/**
 * Every sentence written for an agent, or about one. Import-free so the browser,
 * the MCP route and `scripts/check-agents.ts` can all share it.
 */

/** What to paste into a project's CLAUDE.md or AGENTS.md. */
export function agentInstructions(agent: {
  name: string;
  agentId: string;
  ownerName: string;
}): string {
  return `## Flone

You are the agent "${agent.name}" in Flone, the issue tracker. Pass \`agent: "${agent.agentId}"\` on every Flone MCP tool call, so the work shows under your name.

- Taking an issue: \`update_ticket\` with \`assignee: "me"\`, then \`move_ticket\` to In Progress.
- Finding issues given to you: \`search_tickets\` with \`assignee: "me"\`.
- Finishing: comment what you did, then move the issue on.
- Write @${agent.ownerName} in a comment only when you need an answer. It sends an email.`;
}

/* -------------------------------------------------------------------------- */
/* What an agent did                                                           */
/* -------------------------------------------------------------------------- */

type Values = Record<string, unknown>;

/** The start of a comment, enough to tell whether it needs opening. */
const BODY_CHARS = 280;

const cut = (value: string, max: number) =>
  value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;

/** A comment is Markdown and the inbox shows a line of plain text. */
const plain = (markdown: string) =>
  markdown
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[ \t]*(#{1,6}|>|[-*])[ \t]+/gm, '')
    .replace(/\*\*|`+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** A name given by whoever made the call, quoted. Empty when there is none. */
function named(value: unknown): string {
  return typeof value === 'string' && value.trim() !== '' ? ` “${cut(value.trim(), 80)}”` : '';
}

function list(words: string[]): string {
  return words.length < 2
    ? words.join('')
    : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

const FIELD_NAME: Record<string, string> = { dueDate: 'due date', parent: 'parent issue' };

function updated(args: Values, result: Values): string {
  const fields = Array.isArray(result.updated) ? result.updated.map(String) : [];
  const parts: string[] = [];
  if (fields.includes('assignee')) {
    const to = typeof args.assignee === 'string' ? args.assignee.trim().toLowerCase() : '';
    parts.push(to === 'me' ? 'took it' : to === '' ? 'unassigned it' : 'reassigned it');
  }
  const rest = fields.filter((field) => field !== 'assignee');
  if (rest.length > 0) parts.push(`changed the ${list(rest.map((f) => FIELD_NAME[f] ?? f))}`);
  return parts.join(' and ') || 'updated it';
}

/**
 * One sentence per tool that changes something, read after the agent's name.
 * "it" is the issue, whose title is shown beside the sentence.
 */
export const ACTIVITY: Record<string, (args: Values, result: Values) => string> = {
  create_ticket: () => 'created it',
  update_ticket: updated,
  move_ticket: (_args, result) => `moved it to ${String(result.status)}`,
  move_ticket_to_board: (_args, result) =>
    result.board ? `put it on the board${named(result.board)}` : 'took it off its board',
  delete_ticket: (_args, result) => `deleted ${String(result.deleted)}${named(result.title)}`,

  create_comment: () => 'commented',
  update_comment: () => 'edited a comment',
  delete_comment: () => 'deleted a comment',

  create_document: (args) => `wrote the document${named(args.title)}`,
  update_document: (_args, result) => `edited the document${named(result.title)}`,
  move_document: (_args, result) => `moved the document${named(result.title)}`,
  set_document_shared: (_args, result) =>
    result.shared
      ? `published the document${named(result.title)} on a public link`
      : `closed the public link to the document${named(result.title)}`,
  delete_document: (_args, result) => `deleted the document${named(result.title)}`,

  create_recurring_ticket: (args) => `set up the recurring issue${named(args.title)}`,
  update_recurring_ticket: (args) => `changed the recurring issue${named(args.title)}`,
  reschedule_recurring_ticket: () => 'rescheduled a recurring issue',
  set_recurring_ticket_paused: (args) =>
    args.paused ? 'paused a recurring issue' : 'resumed a recurring issue',
  delete_recurring_ticket: () => 'deleted a recurring issue',

  create_view: (args) => `saved the view${named(args.name)}`,
  delete_view: () => 'deleted a saved view',
  create_label: (args) => `created the label${named(args.name)}`,
  update_label: (args) => `changed the label${named(args.label)}`,
  delete_label: (args) => `deleted the label${named(args.label)}`,
  create_board: (args) => `created the board${named(args.name)}`,
  rename_board: (args) => `renamed a board to${named(args.name)}`,
  delete_board: () => 'deleted a board',

  create_project: (args) => `created the project${named(args.name)}`,
  update_project: (args) => `changed the project${named(args.projectKey)}`,
  delete_project: (args) => `deleted the project${named(args.projectKey)}`,
  create_workspace: (args) => `created the workspace${named(args.name)}`,
  create_organization: (args) => `created the organization${named(args.name)}`,
  rename_organization: (args) => `renamed the organization to${named(args.name)}`,
  delete_organization: (args) => `deleted the organization${named(args.orgSlug)}`,
  add_member: (args) => `invited${named(args.email)}`,
  set_member_role: (args) => `made a member${named(args.role)}`,
  remove_member: () => 'removed a member',
  create_agent: (args) => `created the agent${named(args.name)}`,

  add_focus: () => 'put it in your Focus',
  remove_focus: () => 'took it off your Focus',

  admin_set_registration: () => 'changed who can register',
  admin_set_user_admin: () => 'changed a site administrator',
};

const text = (value: unknown) => (typeof value === 'string' && value !== '' ? value : null);

/** The notification row for one successful tool call. */
export function describeActivity(tool: string, args: Values, output: unknown) {
  const result = (output && typeof output === 'object' ? output : {}) as Values;
  const url = text(result.url);
  const body = tool === 'create_comment' || tool === 'update_comment' ? text(args.body) : null;
  return {
    text: ACTIVITY[tool]?.(args, result) ?? `used ${tool}`,
    body: body && cut(plain(body), BODY_CHARS),
    ticketId: text(result.ticketId),
    // A path in this app and nothing else: it is rendered as a link.
    url: url && /^\/(?!\/)/.test(url) ? url : null,
  };
}

/* -------------------------------------------------------------------------- */
/* The inbox                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * One row per issue, showing the latest thing that happened to it. `rows` arrive
 * newest first. Anything that is not about an issue is a row of its own.
 */
export function groupByIssue<T extends { id: string; ticketId: string | null; unread: boolean }>(
  rows: readonly T[],
): Array<{ latest: T; unread: number }> {
  const groups = new Map<string, { latest: T; unread: number }>();
  for (const row of rows) {
    const key = row.ticketId ?? row.id;
    const group = groups.get(key) ?? { latest: row, unread: 0 };
    if (row.unread) group.unread += 1;
    groups.set(key, group);
  }
  return [...groups.values()];
}
