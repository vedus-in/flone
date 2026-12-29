#!/usr/bin/env node
/**
 * Runs the agent sessions the landing page shows, and times them.
 *
 *   FLONE_URL=http://localhost:3000 FLONE_ADMIN_TOKEN=... FLONE_MEMBER_TOKEN=... \
 *     node scripts/landing-trace.mjs > src/app/_landing/sessions.json
 *
 * Every row on that page is a real call to /api/mcp, and every duration is what
 * the call took. Run it against a production build with a database made by
 * `bun run db:seed`: it writes to the `acme` organization and cleans nothing up.
 *
 * Calls run one after another. What the agent does between them is left out, so
 * a session's length is only the time it spent waiting for Flone.
 */
const ENDPOINT = `${(process.env.FLONE_URL ?? 'http://localhost:3000').replace(/\/+$/, '')}/api/mcp`;
const TOKENS = { ADMIN: process.env.FLONE_ADMIN_TOKEN, MEMBER: process.env.FLONE_MEMBER_TOKEN };
const ORG = { orgSlug: 'acme' };
const ENG = { ...ORG, projectKey: 'ENG' };

if (!TOKENS.ADMIN || !TOKENS.MEMBER) {
  console.error('Set FLONE_ADMIN_TOKEN and FLONE_MEMBER_TOKEN: an ADMIN and a MEMBER of the seeded organization.');
  process.exit(2);
}

/** A clock on a later day, as the tools take it. */
const at = (days, time) => `${new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)}T${time}`;

/* Each step reads what the ones before it returned. `seen` is what the page
   prints next to the tool's name. */
const SESSIONS = [
  {
    ask: 'Take the login bug, fix it and tell us when it is done.',
    steps: [
      () => ['whoami', {}, 'you'],
      () => ['search_tickets', { query: 'login' }, 'login'],
      ([, found]) => ['get_ticket', { ticketId: found.tickets[0].ticketId }, found.tickets[0].ref],
      ([me, found]) => ['update_ticket', { ticketId: found.tickets[0].ticketId, assignee: me.userId, priority: 'HIGH' }, 'Assigned to you'],
      ([, found]) => ['move_ticket', { ticketId: found.tickets[0].ticketId, status: 'In Progress' }, 'In Progress'],
      ([, found]) => ['create_comment', { ticketId: found.tickets[0].ticketId, body: 'The session cookie was dropped on the first redirect.' }, 'What was wrong'],
      () => ['create_ticket', { ...ENG, title: 'Test the login redirect', labels: ['chore'] }, 'Test the login redirect'],
      ([, found]) => ['move_ticket', { ticketId: found.tickets[0].ticketId, status: 'Done' }, 'Done'],
    ],
  },
  {
    ask: 'File the three things we just talked about.',
    steps: [
      () => ['get_project', ENG, 'ENG'],
      () => ['search_tickets', { query: 'csv' }, 'csv'],
      () => ['create_ticket', { ...ENG, title: 'Export a board as CSV', labels: ['ui'] }, 'Export a board as CSV'],
      () => ['create_ticket', { ...ENG, title: 'Rate limit the webhook', priority: 'HIGH' }, 'Rate limit the webhook'],
      () => ['create_ticket', { ...ENG, title: 'Flaky invite test', labels: ['bug'] }, 'Flaky invite test'],
      ([project, , made]) => ['move_ticket_to_board', { ticketId: made.ticketId, board: project.boards[0].name }, project.boards[0].name],
    ],
  },
  {
    ask: 'Clear out the old board.',
    role: 'MEMBER',
    steps: [
      () => ['get_organization', ORG, 'Acme'],
      () => ['get_project', ENG, 'ENG'],
      ([, project]) => ['get_board', { boardId: project.boards[0].boardId }, 'Main'],
      ([, project]) => ['delete_board', { boardId: project.boards[0].boardId }, 'Main'],
      () => ['create_ticket', { ...ENG, title: 'Ask an admin to delete Main' }, 'Ask an admin to delete Main'],
    ],
  },
  {
    ask: 'Write up the release checklist and share a link.',
    steps: [
      () => ['list_documents', ENG, 'ENG'],
      () => ['create_document', { ...ENG, title: 'Releases', body: 'How we ship.' }, 'Releases'],
      ([, parent]) => ['create_document', { ...ENG, title: 'Checklist', parent: parent.documentId, body: '- [ ] Tag the release' }, 'Checklist'],
      ([, , made]) => ['get_document', { documentId: made.documentId }, 'Checklist'],
      ([, , made]) => ['set_document_shared', { documentId: made.documentId, shared: true }, 'Public link'],
    ],
  },
  {
    ask: 'Plan my day and remind me about the release.',
    steps: [
      () => ['list_challenges', ORG, 'Acme'],
      () => ['search_tickets', { query: 'invite' }, 'invite'],
      ([, found]) => ['add_challenge', { ticketId: found.tickets[0].ticketId }, found.tickets[0].ref],
      () => ['search_tickets', { query: 'webhook' }, 'webhook'],
      ([, , , found]) => ['add_challenge', { ticketId: found.tickets[0].ticketId }, found.tickets[0].ref],
      () => ['create_reminder', { ...ORG, title: 'Cut the release', runAt: at(1, '09:00') }, 'Tomorrow, 09:00'],
    ],
  },
  {
    ask: 'Have me check the backups every Monday.',
    steps: [
      () => ['whoami', {}, 'you'],
      () => ['list_recurring_tickets', ENG, 'ENG'],
      ([me]) => ['create_recurring_ticket', { ...ENG, title: 'Check the backups', repeat: 'WEEKLY', runAt: at((8 - new Date().getUTCDay()) % 7 || 7, '08:00'), assignee: me.userId }, 'Weekly, Monday 08:00'],
      () => ['list_recurring_tickets', ENG, 'ENG'],
    ],
  },
];

let id = 0;

async function call(role, name, args) {
  const body = JSON.stringify({ jsonrpc: '2.0', id: (id += 1), method: 'tools/call', params: { name, arguments: args } });
  const started = performance.now();
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${TOKENS[role]}`,
    },
    body,
  });
  const { result, error } = await response.json();
  const ms = performance.now() - started;
  if (!result) throw new Error(`${name}: ${error?.message ?? response.status}`);
  const text = result.content[0].text;
  return { ms, refused: result.isError === true, text, data: result.isError ? null : JSON.parse(text) };
}

// The first requests to a fresh server pay for its start, not for the work.
for (let i = 0; i < 20; i += 1) await call('ADMIN', 'get_project', ENG);
await call('ADMIN', 'create_ticket', { ...ENG, title: 'Login drops the session on redirect', labels: ['bug'] });

const round = (ms) => Math.round(ms * 10) / 10;
const sessions = [];
for (const { ask, role = 'ADMIN', steps } of SESSIONS) {
  const results = [];
  const spans = [];
  let clock = 0;
  for (const step of steps) {
    const [tool, args, seen] = step(results);
    const { ms, refused, text, data } = await call(role, tool, args);
    results.push(data);
    spans.push({ tool, seen, start: round(clock), ms: round(ms), ...(refused && { refused: text }) });
    clock += ms;
  }
  sessions.push({ ask, role, ms: round(clock), spans });
}

console.log(JSON.stringify(sessions, null, 2));
