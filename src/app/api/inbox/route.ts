import { AuthzError, requireUser } from '@/lib/authz';
import { countUnread, loadInbox } from '@/lib/inbox';
import { ERRORS } from '@/lib/result';

/**
 * The signed-in person's own inbox: `GET /api/inbox` for the unread count, with
 * `?items` for the list as well.
 *
 * A route handler and not a Server Action because the shell asks again every
 * minute, and actions run one at a time: a poll would hold up whatever the person
 * clicked next. It takes no id, so there is nobody else's inbox to ask for.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

export async function GET(request: Request): Promise<Response> {
  try {
    const user = await requireUser();
    const wantsItems = new URL(request.url).searchParams.has('items');
    const [unread, items] = await Promise.all([
      countUnread(user.id),
      wantsItems ? loadInbox(user.id) : undefined,
    ]);
    return Response.json({ unread, items }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof AuthzError) {
      return Response.json({ error: ERRORS.UNAUTHENTICATED }, { status: 401, headers: NO_STORE });
    }
    console.error('[inbox] failed', error);
    return Response.json({ error: ERRORS.UNEXPECTED }, { status: 500, headers: NO_STORE });
  }
}
