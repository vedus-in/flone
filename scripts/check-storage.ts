/**
 * Asserts that nobody can store more than they may, and that a deleted file is
 * really deleted.
 *
 * Both fail silently. A limit that ten uploads started at once can walk past looks
 * right every time one person tries it, and a file left behind in the bucket is
 * seen by nobody but whoever pays for it.
 *
 * Needs a migrated database, because the lock and the trigger are the database's.
 * The bucket is a small server started here, so no credential is needed. ONLY AN
 * EMPTY DATABASE: this deletes every file waiting to be deleted, from its own
 * bucket, so in one that an application uses the real files would stay behind
 * forever. Skipped when there is anybody in it, and on CI a skip is a failure.
 *
 *   bun scripts/check-storage.ts
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { renderToStaticMarkup } from 'react-dom/server';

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
    const outside = () => assert.fail('no check here should touch a request');
    build.module('server-only', () => ({ exports: {}, loader: 'object' }));
    build.module('next/headers', () => ({
      exports: { headers: async () => new Headers(), cookies: outside },
      loader: 'object',
    }));
    build.module('next/cache', () => ({
      exports: { revalidatePath: () => undefined },
      loader: 'object',
    }));
  },
});

const MB = 1024 * 1024;
const GB = 1024 * MB;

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
/* The limit, as a setting                                                     */
/* -------------------------------------------------------------------------- */

const storage = await import('../src/lib/storage.ts');
const { StorageFullError, reserveUpload, storageLimit, storageUsed } = storage;

await check('the limit is 10 GB unless it is set, and a typo does not take it off', () => {
  const log = console.error;
  console.error = () => undefined;
  try {
    for (const [set, bytes] of [
      ['', 10 * GB],
      ['2.5', 2.5 * GB],
      ['0', null],
      ['ten', 10 * GB],
      ['-1', 10 * GB],
    ] as const) {
      process.env.STORAGE_LIMIT_GB = set;
      assert.equal(storageLimit(), bytes, `STORAGE_LIMIT_GB=${set}`);
    }
  } finally {
    delete process.env.STORAGE_LIMIT_GB;
    console.error = log;
  }
});

/* -------------------------------------------------------------------------- */
/* Against a database and a bucket -- skipped without the database             */
/* -------------------------------------------------------------------------- */

async function databaseChecks(): Promise<boolean> {
  if (!process.env.DATABASE_URL) return false;
  const { prisma } = await import('../src/lib/db.ts');
  const rows = await Promise.all([prisma.user.count(), prisma.deletedFile.count()]).catch(() => null);
  if (!rows || rows.some((count) => count > 0)) {
    await prisma.$disconnect();
    return false;
  }

  const { deleteAttachment, discardDraftFile, finishUpload, startUpload } = await import(
    '../src/app/(app)/attachment-actions.ts'
  );
  const { createIssue } = await import(
    '../src/app/(app)/orgs/[orgSlug]/[workspaceSlug]/[projectKey]/issue-actions.ts'
  );
  const { runAs } = await import('../src/lib/session.ts');
  const { insertTicket } = await import('../src/lib/ticket-insert.ts');
  const { Storage } = await import('../src/app/(app)/account/storage.tsx');

  /* The bucket: what is in it, and whether it is answering. */
  const objects = new Map<string, { size: number; type: string }>();
  let down = false;
  /** Answer nobody until this many are asking. */
  let crowd = 0;
  const waiting: (() => void)[] = [];
  const bucket = createServer(async (request, response) => {
    if (crowd > 0) {
      const turn = new Promise<void>((resolve) => waiting.push(resolve));
      if (waiting.length === crowd) {
        crowd = 0;
        for (const go of waiting.splice(0)) go();
      }
      await turn;
    }
    const key = decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname).slice('/files/'.length);
    const object = objects.get(key);
    if (down) response.writeHead(503);
    else if (request.method === 'DELETE') {
      objects.delete(key);
      response.writeHead(204);
    } else if (object) {
      response.writeHead(200, { 'content-length': object.size, 'content-type': object.type });
    } else response.writeHead(404);
    response.end();
  });
  await new Promise<void>((resolve) => bucket.listen(0, '127.0.0.1', resolve));
  Object.assign(process.env, {
    S3_ENDPOINT: `http://127.0.0.1:${(bucket.address() as AddressInfo).port}`,
    S3_BUCKET: 'files',
    S3_ACCESS_KEY_ID: 'check',
    S3_SECRET_ACCESS_KEY: 'check',
  });

  const run = `check-storage-${Date.now()}`;
  const person = (name: string, agentOwnerId?: string) =>
    prisma.user.create({
      data: { name, email: `${run}-${name}@example.com`, emailVerified: new Date(), agentOwnerId },
    });
  type Account = { id: string; email: string; name: string; agentOwnerId: string | null };
  const as = async <T>({ id, email, name, agentOwnerId }: Account, call: () => Promise<T>) => {
    const user = { id, email, name, agentOwnerId };
    const session = { sessionId: 'check', expiresAt: new Date(Date.now() + 60_000), user };
    return (await runAs(session, call)).output;
  };

  try {
    const [ada, bob] = await Promise.all([person('ada'), person('bob')]);
    const robot = await person('robot', ada.id);
    const org = await prisma.organization.create({
      data: {
        name: run,
        slug: run,
        memberships: {
          create: [
            { userId: ada.id, role: 'OWNER' },
            { userId: bob.id, role: 'MEMBER' },
            { userId: robot.id, role: 'MEMBER' },
          ],
        },
        workspaces: { create: { name: 'Main', slug: 'main' } },
      },
      include: { workspaces: true },
    });
    const project = (key: string) =>
      prisma.project.create({
        data: { name: key, key, organizationId: org.id, workspaceId: org.workspaces[0].id },
      });
    const main = await project('MAIN');
    const state = await prisma.workflowState.create({
      data: { projectId: main.id, name: 'Todo', type: 'UNSTARTED', color: 'neutral', position: 1 },
    });
    let number = 0;
    const issue = () =>
      prisma.ticket.create({
        data: {
          projectId: main.id,
          stateId: state.id,
          number: (number += 1),
          title: 'Issue',
          position: number,
          createdById: ada.id,
        },
      });

    /** A file that is already there, and counted. */
    const store = async (
      size: number,
      options: { by?: string; ticketId?: string; projectId?: string } = {},
    ) => {
      const accountId = options.by === bob.id ? bob.id : ada.id;
      const reserved = await reserveUpload({
        accountId,
        uploadedById: options.by ?? ada.id,
        projectId: options.projectId ?? main.id,
        ticketId: options.ticketId ?? null,
        filename: 'clip.mp4',
        mimeType: 'video/mp4',
        size,
      });
      assert.ok(await storage.completeUpload(reserved.id, accountId));
      objects.set(reserved.key, { size, type: 'video/mp4' });
      return reserved;
    };
    const empty = async () => {
      await prisma.attachment.deleteMany({ where: { projectId: main.id } });
      await prisma.deletedFile.deleteMany();
      objects.clear();
    };

    /* -- the limit ---------------------------------------------------------- */

    await check('uploads started at once cannot pass the limit together', async () => {
      process.env.STORAGE_LIMIT_GB = '1';
      const tries = await Promise.allSettled(
        Array.from({ length: 12 }, () =>
          reserveUpload({
            accountId: ada.id,
            uploadedById: ada.id,
            projectId: main.id,
            ticketId: null,
            filename: 'clip.mp4',
            mimeType: 'video/mp4',
            size: 300 * MB,
          }),
        ),
      );
      const refused = tries.flatMap((one) => (one.status === 'rejected' ? [one.reason] : []));
      assert.equal(tries.length - refused.length, 3);
      for (const reason of refused) assert.ok(reason instanceof StorageFullError, String(reason));
      assert.match(refused[0].message, /300\.0 MB.*900\.0 MB of your 1\.0 GB/);
      assert.equal(await storageUsed(ada.id), 900 * MB);
      delete process.env.STORAGE_LIMIT_GB;
      await empty();
    });

    await check('ten full gigabytes add up, and the byte after them does not fit', async () => {
      for (let i = 0; i < 10; i += 1) await store(GB);
      assert.equal(await storageUsed(ada.id), 10 * GB);
      await assert.rejects(store(1), StorageFullError);
      // Somebody else's storage is their own.
      await store(1, { by: bob.id });
      await empty();
    });

    await check('what an agent uploads counts against its owner', async () => {
      const { upload, error } = await as(robot, () =>
        startUpload({ projectId: main.id, name: 'reel v3.mp4', type: '', size: 5 * MB }),
      );
      assert.equal(error, null);
      assert.equal(upload?.mimeType, 'video/mp4');
      assert.equal(upload?.filename, 'reel-v3.mp4');
      assert.equal(await storageUsed(ada.id), 5 * MB);
      assert.equal(await storageUsed(robot.id), 5 * MB);
      assert.equal(await storageUsed(bob.id), 0);
      await empty();
    });

    await check('an upload nobody finished stops counting, and is forgotten', async () => {
      const file = await store(MB);
      await prisma.attachment.update({
        where: { id: file.id },
        data: { uploadExpiresAt: new Date(Date.now() - 1000) },
      });
      assert.equal(await storageUsed(ada.id), 0);
      assert.equal(await storage.completeUpload(file.id, ada.id), false);
      await storage.sweepStorage();
      assert.equal(await prisma.attachment.count({ where: { id: file.id } }), 0);
      assert.equal(objects.size, 0);
      await empty();
    });

    await check('an upload that expires while it waits its turn is not finished', async () => {
      const file = await store(MB);
      let finishing: Promise<boolean> | undefined;
      await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT id FROM "User" WHERE id = ${ada.id} FOR NO KEY UPDATE`;
        await prisma.attachment.update({
          where: { id: file.id },
          data: { uploadExpiresAt: new Date(Date.now() + 400) },
        });
        finishing = storage.completeUpload(file.id, ada.id);
        await new Promise((resolve) => setTimeout(resolve, 800));
      });
      assert.equal(await finishing, false);
      await empty();
    });

    /* -- finishing ---------------------------------------------------------- */

    const begin = async (size: number) => {
      const { upload } = await as(robot, () =>
        startUpload({ projectId: main.id, name: 'clip.mp4', type: 'video/mp4', size }),
      );
      assert.ok(upload);
      const { key } = await prisma.attachment.findUniqueOrThrow({ where: { id: upload.id } });
      return { id: upload.id, key };
    };
    const finish = (id: string, who = robot) => as(who, () => finishUpload(id));

    await check('only what was announced can be finished, by whoever announced it', async () => {
      const { id, key } = await begin(50);
      assert.match((await finish(id)).error ?? '', /has not arrived/);
      objects.set(key, { size: 50, type: 'video/mp4' });
      assert.match((await finish(id, ada)).error ?? '', /only they can finish/);

      down = true;
      assert.match((await finish(id)).error ?? '', /did not answer/);
      down = false;

      const done = await finish(id);
      assert.deepEqual(done.file, {
        id,
        filename: 'clip.mp4',
        markdown: `![clip.mp4](/api/attachments/${id}#video)`,
        first: true,
      });
      assert.equal((await finish(id)).file?.first, false);
      await empty();
    });

    await check('finishing twice at once works for both, and one of them is first', async () => {
      const { id, key } = await begin(50);
      objects.set(key, { size: 50, type: 'video/mp4' });
      crowd = 2;
      const both = await Promise.all([finish(id), finish(id)]);
      assert.deepEqual(both.map(({ error }) => error), [null, null]);
      assert.deepEqual(both.map(({ file }) => file?.first).sort(), [false, true]);
      await empty();
    });

    await check('a bigger file than was announced is thrown away', async () => {
      const { id, key } = await begin(50);
      objects.set(key, { size: 5000, type: 'video/mp4' });
      assert.match((await finish(id)).error ?? '', /not the one that was announced/);
      assert.equal(objects.size, 0);
      assert.equal(await storageUsed(ada.id), 0);
      await empty();
    });

    /* -- whose it is -------------------------------------------------------- */

    await check('a new issue takes along what its author uploaded for it, and nothing else', async () => {
      const elsewhere = await project('ELSE');
      const taken = await issue();
      const mine = await store(1);
      const files = [
        mine,
        await store(1, { by: bob.id }),
        await store(1, { projectId: elsewhere.id }),
        await store(1, { ticketId: taken.id }),
      ];
      const { number: filed } = await insertTicket({
        projectId: main.id,
        state,
        title: 'With a video',
        description: null,
        priority: 'NONE',
        assigneeId: null,
        createdById: ada.id,
        attachmentIds: files.map((file) => file.id),
      });
      const { attachments } = await prisma.ticket.findUniqueOrThrow({
        where: { projectId_number: { projectId: main.id, number: filed } },
        select: { attachments: { select: { id: true } } },
      });
      assert.deepEqual(attachments, [{ id: mine.id }]);
      number = filed;
      await prisma.project.delete({ where: { id: elsewhere.id } });
      await empty();
    });

    await check('a file in a project its owner cannot open is counted but not named', async () => {
      const closed = await project('SHUT');
      await store(3 * MB, { by: bob.id, projectId: closed.id });
      const open = await store(MB, { by: bob.id });
      await prisma.project.update({ where: { id: closed.id }, data: { access: 'PRIVATE' } });

      const page = renderToStaticMarkup(await Storage({ userId: bob.id })).replace(/<!-- -->/g, '');
      assert.match(page, /4\.0 MB<\/span> of 10\.0 GB used/);
      assert.match(page, /1 more file \(3\.0 MB\) in projects you can no longer open/);
      assert.equal(page.match(/<li/g)?.length, 1);
      assert.ok(!page.includes('SHUT'));
      assert.ok(open.id);
      await prisma.project.delete({ where: { id: closed.id } });
      await empty();
    });

    /* -- deleting ----------------------------------------------------------- */

    await check('deleting one file takes it out of the bucket and gives the space back', async () => {
      const file = await store(MB, { by: robot.id });
      const refused = await as(bob, () => deleteAttachment(file.id));
      assert.equal(refused.ok, false);
      assert.equal(objects.size, 1);

      const deleted = await as(ada, () => deleteAttachment(file.id));
      assert.equal(deleted.ok, true);
      assert.equal(objects.size, 0);
      assert.equal(await storageUsed(ada.id), 0);
      await empty();
    });

    await check('a file taken off a draft goes, unless an issue has it by now', async () => {
      const ticket = await issue();
      const loose = await store(MB);
      const filed = await store(MB, { ticketId: ticket.id });
      const theirs = await store(MB, { by: bob.id });
      for (const file of [loose, filed, theirs]) await as(ada, () => discardDraftFile(file.id));
      assert.deepEqual([...objects.keys()].sort(), [filed.key, theirs.key].sort());
      assert.equal(await prisma.attachment.count({ where: { projectId: main.id } }), 2);
      await empty();
    });

    await check('an issue sent again after its answer was lost is not filed twice', async () => {
      const draft = (id: string, title: string, video: string) => {
        const data = new FormData();
        data.set('id', id);
        data.set('projectId', main.id);
        data.set('stateId', state.id);
        data.set('title', title);
        data.append('attachmentIds', video);
        return data;
      };
      const files = [await store(1), await store(1)];
      const later = draft(`c${'1'.repeat(24)}`, 'One after the other', files[0].id);
      const first = await as(ada, () => createIssue(null, later));
      const again = await as(ada, () => createIssue(null, later));
      assert.equal(first.ok, true);
      assert.deepEqual(again, first);

      const together = draft(`c${'2'.repeat(24)}`, 'Both at once', files[1].id);
      const both = await Promise.all([1, 2].map(() => as(ada, () => createIssue(null, together))));
      assert.equal(both[0].ok, true);
      assert.deepEqual(both[1], both[0]);

      // Somebody else's issue is neither shown nor replaced.
      const log = console.error;
      console.error = () => undefined;
      const stolen = await as(bob, () => createIssue(null, later));
      console.error = log;
      assert.equal(stolen.ok, false);

      const filed = await prisma.ticket.findMany({
        where: { title: { in: ['One after the other', 'Both at once'] } },
        select: { number: true, attachments: { select: { id: true } } },
        orderBy: { number: 'asc' },
      });
      assert.deepEqual(filed.map((ticket) => ticket.attachments), [[{ id: files[0].id }], [{ id: files[1].id }]]);
      number = filed[1].number;
      await empty();
    });

    await check('deleting an issue or a project takes its files along', async () => {
      const ticket = await issue();
      const other = await project('OTHER');
      await store(MB, { ticketId: ticket.id });
      await store(MB, { projectId: other.id });
      const kept = await store(MB);

      const deleted = new Date();
      await prisma.ticket.delete({ where: { id: ticket.id } });
      await prisma.project.delete({ where: { id: other.id } });
      // Due already, however the database's clock compares with this one.
      const due = await prisma.deletedFile.count({ where: { dueAt: { lt: deleted } } });
      assert.equal(due, 2);
      await storage.emptyTrash();
      assert.deepEqual([...objects.keys()], [kept.key]);
      await empty();
    });

    await check('a bucket that is down gets the file deleted later', async () => {
      const file = await store(MB);
      const log = console.error;
      console.error = () => undefined;
      down = true;
      await storage.discardAttachment(file.id);
      down = false;
      console.error = log;
      assert.equal(objects.size, 1);
      const waiting = await prisma.deletedFile.findUniqueOrThrow({ where: { key: file.key } });
      assert.ok(waiting.dueAt > new Date());

      await prisma.deletedFile.update({ where: { key: file.key }, data: { dueAt: new Date() } });
      await storage.sweepStorage();
      assert.equal(objects.size, 0);
      await empty();
    });

    await check('a file put back through an old upload link is deleted again', async () => {
      const file = await store(MB);
      await storage.discardAttachment(file.id);
      const waiting = await prisma.deletedFile.findUniqueOrThrow({ where: { key: file.key } });
      assert.equal(waiting.dueAt.getTime(), waiting.settlesAt.getTime());
      assert.ok(waiting.settlesAt.getTime() > Date.now() + storage.UPLOAD_LINK_SECONDS * 1000);

      objects.set(file.key, { size: MB, type: 'video/mp4' });
      const past = new Date(Date.now() - 1000);
      await prisma.deletedFile.update({ where: { key: file.key }, data: { dueAt: past, settlesAt: past } });
      await storage.sweepStorage();
      assert.equal(objects.size, 0);
      assert.equal(await prisma.deletedFile.count({ where: { key: file.key } }), 0);
    });
  } finally {
    await prisma.organization.deleteMany({ where: { slug: run } });
    await prisma.user.deleteMany({ where: { email: { startsWith: `${run}-robot` } } });
    await prisma.user.deleteMany({ where: { email: { startsWith: run } } });
    // Whatever is on the list came from here: nobody else uses this database.
    await prisma.deletedFile.deleteMany();
    await prisma.$disconnect();
    bucket.close();
  }
  return true;
}

if (await databaseChecks()) {
  console.log(`check-storage: ${passed} checks passed`);
} else {
  console.log(`check-storage: ${passed} checks passed, the rest SKIPPED (no empty, migrated database)`);
  if (process.env.CI) process.exit(1);
}
