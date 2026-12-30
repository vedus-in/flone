/**
 * Asserts who an agent is, what it may reach, and what its owner is told.
 *
 * Every mistake here is silent. An agent that sees too much leaks a private
 * project, one that resolves for the wrong person signs somebody else's name, and
 * a tool with no sentence leaves "used move_ticket" in the inbox. The half about
 * people needs a database, so it is skipped without one; on CI a skip is a failure.
 *
 *   bun scripts/check-agents.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/** Declared locally, for the reason given in `check-email.ts`. */
declare const Bun: {
  plugin(plugin: {
    name: string;
    setup(build: {
      module(
        specifier: string,
        callback: () => { exports: Record<string, unknown>; loader: 'object' },
      ): void;
    }): void;
  }): void;
};

Bun.plugin({
  name: 'stub-request-scope',
  setup(build) {
    build.module('server-only', () => ({ exports: {}, loader: 'object' }));
    const headers = async () => new Headers();
    const cookies = () => assert.fail('no check here should touch a cookie');
    build.module('next/headers', () => ({ exports: { headers, cookies }, loader: 'object' }));
  },
});

const { ACTIVITY, describeActivity, groupByIssue } = await import('../src/lib/agent-text.ts');

let passed = 0;
async function check(label: string, run: () => void | Promise<void>): Promise<void> {
  try {
    await run();
    passed += 1;
  } catch (error) {
    console.error(`FAIL  ${label}`);
    throw error;
  }
}

/* -------------------------------------------------------------------------- */
/* What the owner is told                                                      */
/* -------------------------------------------------------------------------- */

await check('every tool that changes something has a sentence', () => {
  const source = readFileSync(new URL('../src/lib/mcp.ts', import.meta.url), 'utf8');
  const tools = source
    .split(/\n  \{\n(?=    name: ')/)
    .slice(1)
    .map((block) => ({
      name: /^    name: '([a-z_]+)'/.exec(block)?.[1] ?? assert.fail('a tool with no name'),
      readOnly: /^    annotations: \{[^}]*readOnlyHint: true/m.test(block),
    }));
  // Or the split above stopped matching and this passes on nothing.
  assert.ok(tools.length > 50, `found only ${tools.length} tools`);

  const writes = tools.filter((tool) => !tool.readOnly).map((tool) => tool.name);
  assert.deepEqual(writes.filter((name) => !(name in ACTIVITY)), []);
  assert.deepEqual(Object.keys(ACTIVITY).filter((name) => !writes.includes(name)), []);
});

await check('an update says what changed', () => {
  const say = (args: Record<string, unknown>, updated: string[]) =>
    describeActivity('update_ticket', args, { updated }).text;
  assert.equal(say({ assignee: 'me' }, ['assignee']), 'took it');
  assert.equal(say({ assignee: '' }, ['assignee']), 'unassigned it');
  assert.equal(
    say({ assignee: 'ada@example.com' }, ['priority', 'dueDate', 'assignee']),
    'reassigned it and changed the priority and due date',
  );
});

await check('a comment carries its opening, and only a path here is a link', () => {
  const long = describeActivity('create_comment', { body: 'x'.repeat(999) }, { ticketId: 't' });
  assert.equal(long.text, 'commented');
  assert.equal(long.ticketId, 't');
  assert.ok(long.body && long.body.length < 300);
  const markdown = '## Done\n\n- **4 s** to `move_ticket` in [the log](/x)\n- 2 * 3';
  const read = describeActivity('create_comment', { body: markdown }, {});
  assert.equal(read.body, 'Done 4 s to move_ticket in the log 2 * 3');
  for (const url of ['https://example.com', '//example.com', 'javascript:alert(1)']) {
    assert.equal(describeActivity('create_board', {}, { url }).url, null);
  }
  assert.equal(describeActivity('create_board', {}, { url: '/orgs/a' }).url, '/orgs/a');
});

await check('one row per issue, latest first, counting what is unread', () => {
  const row = (id: string, ticketId: string | null, unread: boolean) => ({ id, ticketId, unread });
  const rows = [
    row('5', 'a', true),
    row('4', null, true),
    row('3', 'b', false),
    row('2', 'a', true),
    row('1', 'a', false),
  ];
  assert.deepEqual(
    groupByIssue(rows).map(({ latest, unread }) => [latest.id, unread]),
    [['5', 2], ['4', 1], ['3', 0]],
  );
});

/* -------------------------------------------------------------------------- */
/* Who it is and what it reaches -- skipped without a database                 */
/* -------------------------------------------------------------------------- */

async function databaseChecks(): Promise<boolean> {
  if (!process.env.DATABASE_URL) return false;
  const { prisma } = await import('../src/lib/db.ts');
  try {
    await prisma.notification.count();
  } catch {
    return false;
  }

  const { insertAgent, recordActivity, sessionForAgent } = await import('../src/lib/agents.ts');
  const { canSeeProject } = await import('../src/lib/authz.ts');
  const { countUnread, loadInbox } = await import('../src/lib/inbox.ts');
  const { readSession, runAs } = await import('../src/lib/session.ts');

  const run = `check-agents-${Date.now()}`;
  const person = (name: string) =>
    prisma.user.create({
      data: { name, email: `${run}-${name}@example.com`, emailVerified: new Date() },
    });
  const signedIn = (user: { id: string; email: string; name: string }) => ({
    sessionId: 'check',
    expiresAt: new Date(Date.now() + 60_000),
    user: { id: user.id, email: user.email, name: user.name, agentOwnerId: null },
  });

  try {
    const [boss, ada, bob] = await Promise.all([person('boss'), person('ada'), person('bob')]);
    const org = await prisma.organization.create({
      data: {
        name: run,
        slug: run,
        memberships: {
          create: [
            { userId: boss.id, role: 'OWNER' },
            { userId: ada.id, role: 'MEMBER' },
            { userId: bob.id, role: 'MEMBER' },
          ],
        },
        workspaces: { create: { name: 'Main', slug: 'main' } },
      },
      include: { workspaces: true },
    });

    const project = await prisma.project.create({
      data: {
        name: 'Secret',
        key: 'SEC',
        access: 'PRIVATE',
        organizationId: org.id,
        workspaceId: org.workspaces[0].id,
      },
    });
    const agentOf = async (owner: typeof ada) => {
      const agentId = await insertAgent({
        ownerId: owner.id,
        organizationId: org.id,
        name: 'Builder',
        role: 'MEMBER',
      });
      const agent = await sessionForAgent(signedIn(owner), agentId);
      assert.ok(agent, 'an owner must be able to act as their agent');
      return { ...agent, agentId, id: agent.session.user.id };
    };
    const [bossAgent, adaAgent] = await Promise.all([agentOf(boss), agentOf(ada)]);

    await check('an agent answers to its owner and nobody else', async () => {
      assert.equal(await sessionForAgent(signedIn(bob), adaAgent.agentId), null);
      assert.equal(await sessionForAgent(signedIn(boss), adaAgent.agentId), null);
      assert.equal(await sessionForAgent(signedIn(ada), 'no-such-agent'), null);
    });

    await check('acting as an agent changes who is asking, for that call only', async () => {
      const other = runAs(bossAgent.session, readSession);
      const inside = await runAs(adaAgent.session, readSession);
      assert.equal(inside?.user.id, adaAgent.id);
      assert.equal(inside?.user.agentOwnerId, ada.id);
      assert.equal((await other)?.user.id, bossAgent.id);
    });

    await check('an agent sees a private project exactly when its owner does', async () => {
      const sees = () =>
        Promise.all([boss.id, bossAgent.id, ada.id, adaAgent.id].map((id) => canSeeProject(project.id, id)));
      assert.deepEqual(await sees(), [true, true, false, false]);

      const grant = { projectId: project.id, userId: ada.id };
      await prisma.projectMember.create({ data: grant });
      assert.deepEqual(await sees(), [true, true, true, true]);

      await prisma.projectMember.deleteMany({ where: grant });
      assert.deepEqual(await sees(), [true, true, false, false]);
    });

    await check('its owner hears about it, and only while they can see the project', async () => {
      const state = await prisma.workflowState.create({
        data: { projectId: project.id, name: 'Todo', type: 'UNSTARTED', position: 1, color: 'neutral' },
      });
      const ticket = await prisma.ticket.create({
        data: {
          projectId: project.id,
          stateId: state.id,
          number: 1,
          title: 'Quiet',
          position: 1,
          createdById: boss.id,
        },
      });
      const comment = (agent: typeof adaAgent) =>
        recordActivity(agent, 'create_comment', { body: 'hello' }, { ticketId: ticket.id });
      await comment(bossAgent);
      await comment(bossAgent);
      await comment(adaAgent);

      const [item] = await loadInbox(boss.id);
      assert.equal(item.agent, 'Builder');
      assert.equal(item.issueKey, 'SEC-1');
      assert.equal(item.body, 'hello');
      assert.equal(item.unread, 2);
      assert.equal(await countUnread(boss.id), 2);

      assert.equal(await prisma.notification.count({ where: { userId: ada.id } }), 1);
      assert.equal(await countUnread(ada.id), 0);
      assert.deepEqual(await loadInbox(ada.id), []);
    });

    await check('an agent stops working once it, or its owner, is removed', async () => {
      await prisma.membership.deleteMany({ where: { userId: { in: [adaAgent.id, boss.id] } } });
      assert.equal(await sessionForAgent(signedIn(ada), adaAgent.agentId), null);
      assert.equal(await sessionForAgent(signedIn(boss), bossAgent.agentId), null);
    });
  } finally {
    const ours = { email: { startsWith: run } };
    await prisma.organization.deleteMany({ where: { slug: run } });
    await prisma.user.deleteMany({ where: { OR: [ours, { agentOwner: ours }] } });
    await prisma.$disconnect();
  }
  return true;
}

const ranDatabaseChecks = await databaseChecks();

console.log(`check-agents: ${passed} assertions passed`);
if (!ranDatabaseChecks) {
  console.log('check-agents: database checks SKIPPED (needs a migrated database)');
  if (!['', 'false', '0'].includes((process.env.CI ?? '').toLowerCase())) {
    console.error('check-agents: CI is set, so a skipped check is a failed one.');
    process.exit(1);
  }
}
