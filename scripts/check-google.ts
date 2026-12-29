/**
 * Asserts which Flone account a Google sign-in opens.
 *
 * Every mistake here is silent and looks like success: somebody is signed in,
 * just not to their own account. The account half needs a database with nobody in
 * it, because it opens and closes registration, so it is skipped without one and
 * never touches a real instance. On CI a skip is a failure.
 *
 *   bun scripts/check-google.ts
 */
import assert from 'node:assert/strict';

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
    // A new address per call, so the sign-up limit never decides a result.
    let calls = 0;
    const headers = async () => new Headers({ 'x-real-ip': `check-${(calls += 1)}` });
    const cookies = () => assert.fail('no check here should touch a cookie');
    build.module('next/headers', () => ({ exports: { headers, cookies }, loader: 'object' }));
  },
});

const { decodeAttempt, encodeAttempt, newAttempt, readIdToken } = await import(
  '../src/lib/google.ts'
);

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
/* The token                                                                   */
/* -------------------------------------------------------------------------- */

const EXPECTED = { clientId: 'client', nonce: 'nonce' };
const CLAIMS = {
  iss: 'https://accounts.google.com',
  aud: 'client',
  exp: Math.floor(Date.now() / 1000) + 3600,
  nonce: 'nonce',
  sub: '1',
  email: 'ada@gmail.com',
  email_verified: true,
  name: 'Ada',
};

function read(changes: Record<string, unknown>) {
  const payload = Buffer.from(JSON.stringify({ ...CLAIMS, ...changes })).toString('base64url');
  return readIdToken(`header.${payload}.signature`, EXPECTED);
}

await check('a token for this attempt is accepted', () => {
  assert.equal(read({})?.id, '1');
});

const FOREIGN: Record<string, Record<string, unknown>> = {
  'another app': { aud: 'other' },
  'another attempt': { nonce: 'other' },
  'another issuer': { iss: 'https://evil.example' },
  'an hour ago': { exp: Math.floor(Date.now() / 1000) - 3600 },
};
for (const [label, changes] of Object.entries(FOREIGN)) {
  await check(`a token from ${label} is refused`, () => assert.equal(read(changes), null));
}

await check('only mailboxes Google runs count as proof of ownership', () => {
  assert.equal(read({})?.isMailboxOwner, true);
  assert.equal(read({ email: 'ada@acme.test', hd: 'acme.test' })?.isMailboxOwner, true);
  assert.equal(read({ email: 'ada@acme.test' })?.isMailboxOwner, false);
  assert.equal(read({ email: 'ada@notgmail.com' })?.isMailboxOwner, false);
  assert.equal(read({ email_verified: false })?.isMailboxOwner, false);
});

await check('an attempt survives its cookie, and a damaged one is refused', () => {
  const attempt = newAttempt();
  assert.deepEqual(decodeAttempt(encodeAttempt(attempt)), attempt);
  assert.equal(decodeAttempt('..'), null);
  assert.equal(decodeAttempt(undefined), null);
});

/* -------------------------------------------------------------------------- */
/* The account -- skipped without a database                                   */
/* -------------------------------------------------------------------------- */

async function accountChecks(): Promise<boolean> {
  if (!process.env.DATABASE_URL) return false;

  const { prisma } = await import('../src/lib/db.ts');
  const accounts = await prisma.user.count().catch(() => null);
  if (accounts !== 0) {
    await prisma.$disconnect();
    return false;
  }

  const { accountForGoogle } = await import('../src/lib/google-sign-in.ts');
  const { getAppSettings, setRegistrationEnabled } = await import('../src/lib/settings.ts');
  const { createSession } = await import('../src/lib/session.ts');

  const run = `check-google-${Date.now()}`;
  const identity = (who: string, changes = {}) => ({
    id: `${run}-${who}`,
    email: `${run}-${who}@gmail.com`,
    name: 'From Google',
    isMailboxOwner: true,
    ...changes,
  });
  const existing = (who: string, emailVerified: Date | null) =>
    prisma.user.create({
      data: { email: `${run}-${who}@gmail.com`, name: 'Before', passwordHash: 'x', emailVerified },
    });
  const reload = (id: string) => prisma.user.findUniqueOrThrow({ where: { id } });

  await getAppSettings(); // Creates the row on a fresh database.
  const before = await prisma.appSetting.findFirstOrThrow({
    select: { registrationEnabled: true, updatedById: true },
  });
  // Without an account the instance counts as new, which opens registration.
  const admin = await existing('admin', new Date());

  try {
    await setRegistrationEnabled(true, admin.id);

    await check('a new person gets a confirmed account, and the same one next time', async () => {
      const first = await accountForGoogle(identity('new'));
      assert.ok(first.ok);
      const user = await reload(first.userId);
      assert.equal(user.passwordHash, null);
      assert.ok(user.emailVerified);
      assert.equal(user.isAdmin, false);

      const renamed = identity('new', { email: `${run}-renamed@gmail.com` });
      assert.deepEqual(await accountForGoogle(renamed), first);
    });

    await check('a confirmed account is linked and keeps its password', async () => {
      const user = await existing('confirmed', new Date());
      assert.deepEqual(await accountForGoogle(identity('confirmed')), {
        ok: true,
        userId: user.id,
      });
      const after = await reload(user.id);
      assert.equal(after.passwordHash, 'x');
      assert.equal(after.name, 'Before');
      assert.equal(after.googleId, `${run}-confirmed`);
    });

    await check('an unconfirmed account loses the password and sessions it had', async () => {
      const user = await existing('trap', null);
      await createSession(user.id);
      assert.ok((await accountForGoogle(identity('trap'))).ok);
      const after = await reload(user.id);
      assert.equal(after.passwordHash, null);
      assert.equal(after.name, 'From Google');
      assert.ok(after.emailVerified);
      assert.equal(await prisma.session.count({ where: { userId: user.id } }), 0);
    });

    await check('two devices linking one account at once leave a working session', async () => {
      const user = await existing('race', null);
      const attempt = async () => {
        const outcome = await accountForGoogle(identity('race'));
        if (outcome.ok) await createSession(outcome.userId);
        return outcome.ok;
      };
      const signedIn = (await Promise.all([attempt(), attempt()])).filter(Boolean).length;
      assert.ok(signedIn >= 1);
      assert.equal(await prisma.session.count({ where: { userId: user.id } }), signedIn);
    });

    await check('an address Google does not run opens nothing, old or new', async () => {
      const user = await existing('elsewhere', new Date());
      for (const who of ['elsewhere', 'nobody']) {
        const outcome = await accountForGoogle(identity(who, { isMailboxOwner: false }));
        assert.deepEqual(outcome, { ok: false, error: 'google-address' });
      }
      assert.equal((await reload(user.id)).googleId, null);
      assert.equal(await prisma.user.count({ where: { email: identity('nobody').email } }), 0);
    });

    await check('an account linked to one Google account refuses a second', async () => {
      const second = identity('confirmed', { id: `${run}-second` });
      assert.deepEqual(await accountForGoogle(second), { ok: false, error: 'google-password' });
    });

    await check('closed registration stops new people but not existing ones', async () => {
      await setRegistrationEnabled(false, admin.id);
      const outcome = await accountForGoogle(identity('late'));
      assert.deepEqual(outcome, { ok: false, error: 'google-closed' });
      assert.ok((await accountForGoogle(identity('new'))).ok);
    });
  } finally {
    await prisma.appSetting.updateMany({ data: before });
    await prisma.user.deleteMany({ where: { email: { startsWith: run } } });
    await prisma.$disconnect();
  }

  return true;
}

const ranAccountChecks = await accountChecks();

console.log(`check-google: ${passed} assertions passed`);
if (!ranAccountChecks) {
  console.log('check-google: account checks SKIPPED (needs a migrated database with no accounts)');
  if (!['', 'false', '0'].includes((process.env.CI ?? '').toLowerCase())) {
    console.error('check-google: CI is set, so a skipped check is a failed one.');
    process.exit(1);
  }
}
