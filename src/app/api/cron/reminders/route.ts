import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';

import { pruneInbox } from '@/lib/inbox';
import { runDueRecurringTickets, type RecurringTickResult } from '@/lib/recurring';
import { sweepStorage } from '@/lib/storage';

/**
 * The scheduler's trigger: recurring tickets, clearing out old inbox rows, and
 * deleting files nothing uses any more. Point any cron at it, once a minute:
 *
 *   curl -fsS -X POST -H "authorization: Bearer $CRON_SECRET" \
 *     https://your-app/api/cron/reminders
 *
 * A route rather than a worker process, because the mail layer is Next's: the
 * templates are TSX, `src/lib/email.ts` is `server-only`, and running any of it
 * outside the app would mean a second copy of the render path. One HTTP call
 * also means the schedule can come from anywhere -- a Railway cron service, a
 * GitHub Actions workflow, an uptime pinger -- with no code change.
 *
 * THE PATH IS A MISNOMER AND STAYS ONE. Reminders are gone, but every deployed
 * scheduler has this exact URL baked into its start command, so renaming the
 * route is a silent outage: the cron keeps firing, keeps getting a 404, and
 * nothing anyone looks at goes red. A better name is worth less than a schedule
 * that keeps running.
 *
 * SAFE TO CALL AT ANY RATE, INCLUDING CONCURRENTLY. Every spawn is
 * claimed by a compare-and-swap inside the tick, so an extra tick finds nothing
 * to do and two overlapping ticks cannot both act on the same
 * occurrence. Calling it more often than once a minute only wastes a query;
 * calling it less often makes tickets late, never wrong.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

/**
 * Constant-time bearer comparison.
 *
 * Both sides are hashed first so `timingSafeEqual` always sees two 32-byte
 * buffers -- it throws on a length mismatch, and that throw would itself leak
 * the secret's length. There is no user and no session here: the header IS the
 * whole credential, which is why it never reaches a log or a response body.
 *
 * With `CRON_SECRET` unset the endpoint is CLOSED, in every environment. An
 * unauthenticated trigger is a way for anyone to make the instance send mail,
 * and "it is only development" is exactly how that reaches production.
 */
function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;

  const header = request.headers.get('authorization') ?? '';
  const presented = header.startsWith('Bearer ') ? header.slice(7).trim() : '';

  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(presented), digest(secret));
}

export async function POST(request: Request): Promise<Response> {
  if (!process.env.CRON_SECRET?.trim()) {
    console.error('[cron] not_configured');
    return Response.json({ error: 'not_configured' }, { status: 503, headers: NO_STORE });
  }

  if (!authorized(request)) {
    return new Response(null, {
      status: 401,
      headers: { ...NO_STORE, 'WWW-Authenticate': 'Bearer realm="flone"' },
    });
  }

  let recurring: RecurringTickResult;
  try {
    recurring = await runDueRecurringTickets(new Date());
  } catch {
    // A short code plus a correlation id, never the error (SPEC 4.7). Nothing is
    // rewound: the next tick picks up whatever this one did not claim.
    const ref = randomUUID().slice(0, 8);
    console.error(`[cron] recurring failed ref=${ref}`);
    return Response.json({ error: 'failed' }, { status: 500, headers: NO_STORE });
  }

  if (recurring.claimed > 0) {
    // Counts only -- never a title, a project or an organization. A claimed
    // template is spawned or skipped and never both, so the skipped count is
    // `claimed - spawned` and a line where that is not zero is a project with no
    // workflow states left. `mailed` is a subset of `spawned`, not a third
    // bucket: an unassigned or unconfirmed assignee mails nobody.
    console.info(
      `[cron] recurring claimed=${recurring.claimed} spawned=${recurring.spawned} mailed=${recurring.mailed}`,
    );
  }

  // Housekeeping, and last, so the tickets are made whatever happens here. Each has
  // an error of its own, sent with the ticket counts: they are not what failed.
  // Neither waits on the other, or a broken one would stop both for good.
  const [inbox, storage] = await Promise.allSettled([pruneInbox(), sweepStorage()]);
  const error =
    inbox.status === 'rejected'
      ? 'inbox_not_pruned'
      : storage.status === 'rejected'
        ? 'storage_not_swept'
        : null;
  if (error) {
    console.error(`[cron] ${error}`);
    return Response.json({ error, recurring }, { status: 500, headers: NO_STORE });
  }

  return Response.json({ ok: true, recurring }, { headers: NO_STORE });
}

/**
 * Same handler on GET, because half the schedulers in the world only send one.
 * It mutates, which GET should not -- but the credential is required either way
 * and the work is idempotent, so the alternative is an operator discovering at
 * 3am that their pinger has been getting 405s all week.
 */
export const GET = POST;
