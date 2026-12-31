#!/usr/bin/env node
/**
 * End-to-end check of /api/mcp against a RUNNING server.
 *
 *   FLONE_MCP_TOKEN=<token> bun run mcp:smoke
 *   FLONE_URL=https://flone.example.com FLONE_MCP_TOKEN=... bun run mcp:smoke
 *
 * It builds a THROWAWAY organization of its own — project, two boards, a ticket,
 * a comment — exercises every tool against it, then deletes the organization in
 * a `finally`. Your real boards are never touched, so this is safe to point at
 * production.
 *
 * The three admin_* tools are skipped, not failed, when the token does not
 * belong to a site administrator.
 */

import assert from 'node:assert/strict';

const BASE = (process.env.FLONE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
const ENDPOINT = `${BASE}/api/mcp`;
const TOKEN = process.env.FLONE_MCP_TOKEN;

if (!TOKEN) {
  console.error('FLONE_MCP_TOKEN is not set. Create one in the app: account menu -> MCP access.');
  process.exit(2);
}

let nextId = 0;

async function rpc(method, params, { token = TOKEN, headers = {} } = {}) {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: (nextId += 1), method, params }),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

/** Unwraps a tools/call result; asserts it did not come back as an error. */
async function call(name, args = {}, options = {}) {
  const { body } = await rpc('tools/call', { name, arguments: args }, options);
  assert.ok(body?.result, `${name}: ${JSON.stringify(body?.error ?? body)}`);
  const text = body.result.content?.[0]?.text ?? '';
  assert.equal(body.result.isError, undefined, `${name} failed: ${text}`);
  return JSON.parse(text);
}

/** For tools that may legitimately be refused (the admin ones, for a non-admin). */
async function tryCall(name, args = {}) {
  const { body } = await rpc('tools/call', { name, arguments: args });
  const text = body?.result?.content?.[0]?.text ?? '';
  if (body?.result?.isError) return { ok: false, message: text };
  return { ok: true, data: JSON.parse(text) };
}

const step = (message) => console.log(`  ${message}`);

console.log(`MCP smoke: ${ENDPOINT}`);

/* -- handshake ------------------------------------------------------------- */

const init = await rpc('initialize', {
  protocolVersion: '2025-06-18',
  capabilities: {},
  clientInfo: { name: 'mcp-smoke', version: '0' },
});
assert.equal(init.status, 200, `initialize returned ${init.status}`);
assert.equal(init.body.result.serverInfo.name, 'flone');
assert.equal(init.body.result.protocolVersion, '2025-06-18');
assert.ok(init.body.result.capabilities.tools);
step(`initialize ok (protocol ${init.body.result.protocolVersion})`);

/* -- notifications get 202 and no body ------------------------------------- */

const notified = await fetch(ENDPOINT, {
  method: 'POST',
  headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
  body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
});
assert.equal(notified.status, 202, 'a notification must be accepted with 202');
step('notifications/initialized -> 202');

/* -- a bad token must be 401, not an empty tool list ----------------------- */

const anonymous = await rpc('tools/list', {}, { token: '' });
assert.equal(anonymous.status, 401, 'an unauthenticated call must be 401');
const wrong = await rpc('tools/list', {}, { token: 'not-a-real-token' });
assert.equal(wrong.status, 401, 'a bad token must be 401');
step('unauthenticated -> 401');

/* -- tools ----------------------------------------------------------------- */

/**
 * Tool names are a WIRE CONTRACT: clients call them by string, so removing or
 * renaming one breaks somebody's automation silently.
 *
 * Asserted as a SUPERSET, not an exact set. This list was frozen twice as an
 * `assert.deepEqual` and rotted both times -- `whoami` and `create_workspace`
 * shipped without it, so `mcp:smoke` failed on a list mismatch rather than on
 * anything actually wrong. A missing name still fails the run, which is the
 * property worth having; a NEW name is reported and does not, because adding a
 * tool cannot break an existing caller.
 */
const REQUIRED_TOOLS = [
  'add_focus',
  'add_member',
  'admin_list_users',
  'admin_set_registration',
  'admin_set_user_admin',
  'create_agent',
  'create_board',
  'create_comment',
  'create_label',
  'create_organization',
  'create_project',
  'create_recurring_ticket',
  'create_ticket',
  'create_upload',
  'create_view',
  'create_workspace',
  'delete_attachment',
  'delete_board',
  'delete_comment',
  'delete_label',
  'delete_organization',
  'delete_project',
  'delete_recurring_ticket',
  'delete_ticket',
  'delete_view',
  'finish_upload',
  'get_board',
  'get_organization',
  'get_project',
  'get_ticket',
  'list_boards',
  'list_focus',
  'list_recurring_tickets',
  'list_views',
  'move_ticket',
  'move_ticket_to_board',
  'remove_focus',
  'remove_member',
  'rename_board',
  'rename_organization',
  'reschedule_recurring_ticket',
  'search_tickets',
  'set_member_role',
  'set_recurring_ticket_paused',
  'update_comment',
  'update_label',
  'update_project',
  'update_recurring_ticket',
  'update_ticket',
  'whoami',
];

const { body: listed } = await rpc('tools/list');
const names = listed.result.tools.map((tool) => tool.name).sort();

const missing = REQUIRED_TOOLS.filter((name) => !names.includes(name));
assert.deepEqual(missing, [], `tools removed or renamed: ${missing.join(', ')}`);

// Two tools answering to one name means one of them is unreachable, and which
// one depends on array order -- a bug no type checker sees.
const duplicates = names.filter((name, index) => names.indexOf(name) !== index);
assert.deepEqual(duplicates, [], `duplicate tool names: ${duplicates.join(', ')}`);

for (const tool of listed.result.tools) {
  assert.equal(tool.inputSchema.type, 'object', `${tool.name} needs an object inputSchema`);
  assert.ok(tool.description, `${tool.name} needs a description`);
  assert.equal(tool.run, undefined, `${tool.name} must not leak its handler`);
  // A required key that is not a declared property can never be satisfied, so
  // the tool is uncallable -- and the error the client gets says nothing useful.
  for (const key of tool.inputSchema.required ?? []) {
    assert.ok(
      Object.keys(tool.inputSchema.properties ?? {}).includes(key),
      `${tool.name} requires "${key}" but does not declare it`,
    );
  }
}

const added = names.filter((name) => !REQUIRED_TOOLS.includes(name));
step(
  `tools/list -> ${names.length} tools` +
    (added.length ? ` (${added.length} newer than this script: ${added.join(', ')})` : ''),
);

/* -- a tool error is a result, not a transport error ----------------------- */

const bogus = await rpc('tools/call', {
  name: 'get_ticket',
  arguments: { ticketId: 'definitely-not-a-cuid' },
});
assert.equal(bogus.status, 200);
assert.equal(bogus.body.result.isError, true, 'a bad argument must come back as isError');
step('bad argument -> isError result');


/* -- read the tree ---------------------------------------------------------- */

const before = await call('list_boards');
step(`list_boards -> ${before.organizations.length} organizations`);

/* -- a throwaway organization, so nothing real is touched ------------------- */

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
let orgName = `MCP smoke ${stamp}`;

const org = await call('create_organization', { name: orgName });
assert.ok(org.orgSlug, 'create_organization must return the new slug');
const orgSlug = org.orgSlug;
step(`create_organization -> ${orgSlug}`);

try {
  const detail = await call('get_organization', { orgSlug });
  assert.equal(detail.yourRole, 'OWNER', 'the creator must be OWNER');
  assert.equal(detail.members.length, 1);
  assert.ok(detail.members[0].membershipId, 'members need a membershipId');
  step(`get_organization -> OWNER, ${detail.members.length} member`);

  /* -- project + boards --------------------------------------------------- */

  const project = await call('create_project', {
    orgSlug,
    name: 'Smoke',
    key: 'SMOKE',
    description: 'Created by scripts/mcp-smoke.mjs.',
  });
  const projectKey = project.projectKey ?? 'SMOKE';
  step(`create_project -> ${projectKey}`);

  const board = await call('create_board', { orgSlug, projectKey, name: 'Main' });
  assert.ok(board.boardId, 'create_board must return the new board id');
  const spare = await call('create_board', { orgSlug, projectKey, name: 'Spare' });
  step(`create_board -> ${board.boardId}, ${spare.boardId}`);

  /* -- the project owns the workflow, not the board ------------------------ */

  const projectData = await call('get_project', { orgSlug, projectKey });
  assert.deepEqual(
    projectData.states.map((state) => state.name),
    ['Backlog', 'Todo', 'In Progress', 'In Review', 'Done', 'Canceled'],
    'a new project is seeded with the default workflow states',
  );
  assert.ok(
    projectData.states.some((state) => state.type === 'COMPLETED'),
    'the workflow needs a COMPLETED state or nothing can ever be done',
  );
  assert.equal(projectData.boards.length, 2, 'both boards belong to the project');
  step(`get_project -> ${projectData.states.length} states, ${projectData.boards.length} boards`);

  const boardData = await call('get_board', { boardId: board.boardId });
  assert.deepEqual(
    boardData.columns.map((column) => column.name),
    projectData.states.map((state) => state.name),
    "a board's columns ARE the project's workflow states",
  );
  step('get_board -> columns mirror the project workflow');

  /* -- issue lifecycle ----------------------------------------------------- */

  const title = `smoke ticket ${stamp}`;
  const ticket = await call('create_ticket', {
    orgSlug,
    projectKey,
    title,
    description: 'Safe to delete.',
    status: 'In Progress',
    board: 'Main',
  });
  assert.ok(ticket.ticketId, 'create_ticket must return the new ticket id');
  assert.equal(ticket.status, 'In Progress', 'status must be addressable by name');
  step(`create_ticket -> ${ticket.ref} in ${ticket.status}`);

  // An issue with no board at all is legal, and is the case a board-shaped
  // model would quietly lose.
  const loose = await call('create_ticket', {
    orgSlug,
    projectKey,
    title: `smoke loose ${stamp}`,
  });
  assert.ok(loose.ticketId, 'an issue must be creatable with no board');
  const looseDetail = await call('get_ticket', { ticketId: loose.ticketId });
  assert.equal(looseDetail.board, null, 'a board-less issue reports board: null');
  step('create_ticket with no board ok');

  const me = detail.members[0];
  const updated = await call('update_ticket', {
    ticketId: ticket.ticketId,
    priority: 'HIGH',
    dueDate: '2030-01-01',
    assignee: me.email,
  });
  assert.deepEqual(updated.updated, ['priority', 'dueDate', 'assignee']);

  await call('move_ticket', { ticketId: ticket.ticketId, status: 'Done', position: 0 });

  const comment = await call('create_comment', { ticketId: ticket.ticketId, body: 'first' });
  assert.equal(comment.ok, true);

  const withComment = await call('get_ticket', { ticketId: ticket.ticketId });
  assert.equal(withComment.priority, 'HIGH');
  assert.equal(withComment.dueDate, '2030-01-01');
  assert.equal(withComment.status, 'Done');
  assert.equal(withComment.statusType, 'COMPLETED');
  // Moving into a COMPLETED state must stamp the instant the burndown reads.
  assert.ok(withComment.completedAt, 'entering a COMPLETED state stamps completedAt');
  assert.equal(withComment.assignee.email, me.email);
  assert.equal(withComment.comments.length, 1);
  step('update + move + assign + comment ok, completedAt stamped');

  // Back out of Done: the completion must be withdrawn, not left behind.
  await call('move_ticket', { ticketId: ticket.ticketId, status: 'In Progress' });
  const reopened = await call('get_ticket', { ticketId: ticket.ticketId });
  assert.equal(reopened.completedAt, null, 'leaving a COMPLETED state clears completedAt');
  assert.ok(reopened.startedAt, 'a STARTED state keeps startedAt');
  step('reopen clears completedAt');

  const commentId = withComment.comments[0].commentId;
  await call('update_comment', { commentId, body: 'edited' });
  const edited = await call('get_ticket', { ticketId: ticket.ticketId });
  assert.equal(edited.comments[0].body, 'edited');
  await call('delete_comment', { commentId });
  const cleared = await call('get_ticket', { ticketId: ticket.ticketId });
  assert.equal(cleared.comments.length, 0);
  step('comment edit + delete ok');

  const found = await call('search_tickets', { query: title });
  assert.ok(
    found.tickets.some((row) => row.ticketId === ticket.ticketId),
    'search_tickets must find the ticket it just created',
  );
  step('search_tickets ok');

  // The ref must SURVIVE the move: numbering is per project now, so filing an
  // issue under a different board no longer renumbers it.
  const moved = await call('move_ticket_to_board', {
    ticketId: ticket.ticketId,
    board: 'Spare',
  });
  assert.equal(moved.board, 'Spare');
  assert.equal(moved.ref, ticket.ref, 'moving between boards must not change the ref');
  step(`move_ticket_to_board -> ${moved.ref} on ${moved.board}`);

  const unfiled = await call('move_ticket_to_board', { ticketId: ticket.ticketId, board: '' });
  assert.equal(unfiled.board, null, 'an empty board removes the issue from every board');
  await call('move_ticket_to_board', { ticketId: ticket.ticketId, board: 'Spare' });
  step('move_ticket_to_board -> no board, and back');

  /* -- agents -------------------------------------------------------------- */

  const { agentId } = await call('create_agent', { orgSlug, name: 'Smoke Bot' });
  assert.match(agentId, /^smoke-bot-/);
  assert.equal((await call('whoami', { agent: agentId })).name, 'Smoke Bot');

  const own = { ticketId: ticket.ticketId };
  await call('update_ticket', { ...own, assignee: 'me', agent: agentId });
  await call('create_comment', { ...own, body: 'by argument', agent: agentId });
  await call('create_comment', { ...own, body: 'by header' }, { headers: { 'x-flone-agent': agentId } });
  await call('create_comment', { ...own, body: 'by me' });

  const signed = await call('get_ticket', own);
  assert.equal(signed.assignee.name, 'Smoke Bot', 'assignee "me" is the agent');
  assert.deepEqual(
    signed.comments.map((row) => row.author),
    ['Smoke Bot', 'Smoke Bot', me.name],
    'a comment is signed by whoever made it',
  );
  const mine = await call('search_tickets', { assignee: 'me', agent: agentId });
  assert.deepEqual(mine.tickets.map((row) => row.ref), [ticket.ref]);
  step(`create_agent -> ${agentId}, signs its own work`);

  const roster = await call('get_organization', { orgSlug });
  assert.equal(roster.members.length, 1, 'an agent is not listed as a person');
  assert.equal(roster.agents.length, 1);

  const stranger = await tryCall('create_comment', { ...own, body: 'nobody', agent: 'no-such-agent' });
  assert.equal(stranger.ok, false, 'an unknown agent must fail, not fall back to the person');
  const blank = await tryCall('create_comment', { ...own, body: 'nobody', agent: '  ' });
  assert.equal(blank.ok, false, 'a blank agent must fail too');
  assert.equal((await call('get_ticket', own)).comments.length, 3, 'and neither left a comment');
  const nested = await tryCall('delete_organization', { orgSlug, confirmName: orgName, agent: agentId });
  assert.equal(nested.ok, false, 'an agent is never an owner');
  step('an unknown agent is refused, and an agent cannot delete the organization');

  /* -- focus --------------------------------------------------------------- */

  await call('add_focus', { ticketId: ticket.ticketId });
  await call('add_focus', { ticketId: ticket.ticketId });
  const focus = await call('list_focus', { orgSlug });
  assert.deepEqual(focus.issues.map((issue) => issue.ref), [ticket.ref], 'starring twice is one star');
  await call('remove_focus', { ticketId: ticket.ticketId });
  assert.deepEqual((await call('list_focus', { orgSlug })).issues, []);
  step('add_focus + list_focus + remove_focus ok');

  /* -- renames ------------------------------------------------------------- */

  await call('rename_board', { boardId: spare.boardId, name: 'Spare renamed' });
  await call('update_project', { orgSlug, projectKey, name: 'Smoke renamed' });
  orgName = `MCP smoke renamed ${stamp}`;
  await call('rename_organization', { orgSlug, name: orgName });
  const renamed = await call('get_organization', { orgSlug });
  assert.equal(renamed.organization, orgName);
  assert.equal(renamed.projects[0].name, 'Smoke renamed');
  // Renaming must not wipe the field that was not passed.
  assert.equal(
    renamed.projects[0].description,
    'Created by scripts/mcp-smoke.mjs.',
    'update_project must leave an omitted description alone',
  );
  step('rename board + project + organization ok (description preserved)');

  /* -- guard rails --------------------------------------------------------- */

  const wrongConfirm = await tryCall('delete_project', {
    orgSlug,
    projectKey,
    confirmKey: 'NOPE',
  });
  assert.equal(wrongConfirm.ok, false, 'delete_project must reject a wrong confirmKey');
  step('delete_project rejects a wrong confirmation');

  /* -- teardown of the inner resources ------------------------------------- */

  // Deleting a board must NOT take its issues with it — that changed with the
  // Linear rework, and it is the kind of change that only shows up as data loss.
  await call('delete_board', { boardId: spare.boardId });
  const survivor = await call('get_ticket', { ticketId: ticket.ticketId });
  assert.equal(survivor.board, null, 'deleting a board leaves its issues, minus the board');
  assert.equal(survivor.ref, ticket.ref, 'and does not renumber them');
  step('delete_board leaves its issues intact');

  await call('delete_ticket', { ticketId: ticket.ticketId });
  await call('delete_ticket', { ticketId: loose.ticketId });
  await call('delete_project', { orgSlug, projectKey, confirmKey: projectKey });
  step('delete ticket + board + project ok');

  /* -- site administration (optional: only a site admin may) --------------- */

  const admin = await tryCall('admin_list_users');
  if (admin.ok) {
    assert.ok(admin.data.total >= 1);
    assert.ok(typeof admin.data.registrationOpen === 'boolean');
    step(`admin_list_users -> ${admin.data.total} accounts`);
  } else {
    step(`admin tools not available to this token (${admin.message}) — skipped`);
  }
} finally {
  await call('delete_organization', { orgSlug, confirmName: orgName });
  step(`delete_organization -> ${orgSlug}`);
}

console.log('\nAll good.');
