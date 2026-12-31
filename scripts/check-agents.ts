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

const { ACTIVITY, describeActivity } = await import('../src/lib/agent-text.ts');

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
    describeActivity('update_ticket', args, { updated })?.text;
  assert.equal(say({ assignee: 'me' }, ['assignee']), 'took it');
  assert.equal(say({ assignee: '' }, ['assignee']), 'unassigned it');
  assert.equal(
    say({ assignee: 'ada@example.com' }, ['priority', 'dueDate', 'assignee']),
    'reassigned it and changed the priority and due date',
  );
});

await check('a comment carries its opening, and only a path here is a link', () => {
  const long = describeActivity('create_comment', { body: 'x'.repeat(999) }, { ticketId: 't' });
  assert.ok(long);
  assert.equal(long.text, 'commented');
  assert.equal(long.ticketId, 't');
  assert.ok(long.body && long.body.length < 300);
  const markdown = '## Done\n\n- **4 s** to `move_ticket` in [the log](/x)\n- 2 * 3';
  const read = describeActivity('create_comment', { body: markdown }, {});
  assert.equal(read?.body, 'Done 4 s to move_ticket in the log 2 * 3');
  for (const url of ['https://example.com', '//example.com', 'javascript:alert(1)']) {
    assert.equal(describeActivity('create_board', {}, { url })?.url, null);
  }
  assert.equal(describeActivity('create_board', {}, { url: '/orgs/a' })?.url, '/orgs/a');
});

await check('an attached video is told once, when it is there to watch', () => {
  assert.equal(describeActivity('create_upload', { filename: 'reel.mp4' }, {}), null);
  const attached = describeActivity('finish_upload', { body: 'Version 3' }, { filename: 'reel.mp4' });
  assert.equal(attached?.text, 'attached “reel.mp4”');
  assert.equal(attached?.body, 'Version 3');
  const again = { filename: 'reel.mp4', alreadyFinished: true };
  assert.equal(describeActivity('finish_upload', { body: 'Version 3' }, again), null);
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
  const { countUnread, loadInbox, markRead, pruneInbox } = await import('../src/lib/inbox.ts');
  const { noteProject, readSession, runAs } = await import('../src/lib/session.ts');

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
      // Both calls are open at once, and each asks only after the other started.
      let release = () => {};
      const bothStarted = new Promise<void>((resolve) => (release = resolve));
      const call = (agent: typeof adaAgent, projectId: string) =>
        runAs(agent.session, async () => {
          await bothStarted;
          noteProject(projectId);
          return (await readSession())?.user;
        });
      const calls = Promise.all([call(bossAgent, 'one'), call(adaAgent, 'two')]);
      release();
      const [first, second] = await calls;
      assert.deepEqual([first.output?.id, first.projectId], [bossAgent.id, 'one']);
      assert.deepEqual([second.output?.id, second.projectId], [adaAgent.id, 'two']);
      assert.equal(second.output?.agentOwnerId, ada.id);
    });

    await check('nobody gets an agent with a higher role than their own', async () => {
      const admin = { organizationId: org.id, name: 'Admin', role: 'ADMIN' } as const;
      await assert.rejects(insertAgent({ ...admin, ownerId: ada.id }), { kind: 'FORBIDDEN' });
      await insertAgent({ ...admin, ownerId: boss.id });

      // Demoted while one is being created: it waits, then finds the new role.
      const setRole = (role: 'OWNER' | 'MEMBER') => ({ where: { userId: boss.id }, data: { role } });
      const { late } = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT id FROM "Organization" WHERE id = ${org.id} FOR UPDATE`;
        const late = insertAgent({ ...admin, ownerId: boss.id }).catch((error: unknown) => error);
        await new Promise((resolve) => setTimeout(resolve, 300));
        await tx.membership.updateMany(setRole('MEMBER'));
        return { late };
      });
      assert.equal(((await late) as { kind?: string }).kind, 'FORBIDDEN');
      await prisma.membership.updateMany(setRole('OWNER'));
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
      const issue = (number: number) =>
        prisma.ticket.create({
          data: {
            projectId: project.id,
            stateId: state.id,
            number,
            title: `Issue ${number}`,
            position: number,
            createdById: boss.id,
          },
        });
      const [quiet, busy] = [await issue(1), await issue(2)];
      const comment = (agent: typeof adaAgent, ticket: typeof quiet) =>
        recordActivity(agent, 'create_comment', { body: 'hello' }, { ticketId: ticket.id }, project.id);

      await comment(adaAgent, quiet);
      await recordActivity(adaAgent, 'create_document', { title: 'Plan' }, {}, project.id);
      assert.equal(await prisma.notification.count({ where: { userId: ada.id } }), 2);
      assert.equal(await countUnread(ada.id), 0);
      assert.deepEqual(await loadInbox(ada.id), []);

      await comment(bossAgent, quiet);
      for (let n = 0; n < 3; n += 1) await comment(bossAgent, busy);
      const rows = (await loadInbox(boss.id)).map((row) => [row.agent, row.issueKey, row.unread]);
      assert.deepEqual(rows, [['Builder', 'SEC-2', 3], ['Builder', 'SEC-1', 1]]);

      // What arrives after the reader was shown a row is not read along with it.
      const [shown] = await loadInbox(boss.id);
      await comment(bossAgent, busy);
      await markRead(ada.id, shown.id);
      assert.equal(await countUnread(boss.id), 5);
      await markRead(boss.id, shown.id);
      assert.equal(await countUnread(boss.id), 2);
      await markRead(boss.id);
      assert.equal(await countUnread(boss.id), 0);

      // Three in the same millisecond, and the reader was shown the middle one.
      const createdAt = new Date();
      const tied = await prisma.notification.findMany({
        where: { userId: boss.id, ticketId: busy.id },
        orderBy: { id: 'asc' },
        take: 3,
      });
      await prisma.notification.updateMany({
        where: { id: { in: tied.map((row) => row.id) } },
        data: { createdAt, readAt: null },
      });
      assert.equal((await loadInbox(boss.id))[0].id, tied[2].id);
      assert.equal((await loadInbox(boss.id)).length, 2);
      await markRead(boss.id, tied[1].id);
      assert.equal(await countUnread(boss.id), 1);

      await prisma.notification.updateMany({
        where: { userId: boss.id },
        data: { readAt: null, createdAt: new Date(Date.now() - 91 * 86_400_000) },
      });
      assert.equal(await countUnread(boss.id), 0);
      assert.deepEqual(await loadInbox(boss.id), []);
      await pruneInbox();
      assert.equal(await prisma.notification.count({ where: { userId: boss.id } }), 0);
    });

    await check('only the row about deleting a project outlives it', async () => {
      const gone = await prisma.project.create({
        data: { name: 'Gone', key: 'GONE', organizationId: org.id, workspaceId: org.workspaces[0].id },
      });
      const before = await prisma.notification.count({ where: { userId: boss.id } });
      await recordActivity(bossAgent, 'create_document', { title: 'Plan' }, {}, gone.id);
      await prisma.project.delete({ where: { id: gone.id } });

      const logged: unknown[] = [];
      const { error } = console;
      console.error = (line: unknown) => logged.push(line);
      try {
        await recordActivity(bossAgent, 'create_document', { title: 'Plan' }, {}, gone.id);
      } finally {
        console.error = error;
      }
      assert.deepEqual(logged, ['[agents] activity_not_recorded tool=create_document']);
      assert.equal(await prisma.notification.count({ where: { userId: boss.id } }), before);

      await recordActivity(bossAgent, 'delete_project', { projectKey: 'GONE' }, {}, gone.id);
      assert.equal((await loadInbox(boss.id))[0].text, 'deleted the project “GONE”');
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
