'use server';

import { INVALID_INPUT } from '@/lib/action-input';
import { requireUser, runAction } from '@/lib/authz';
import { markRead } from '@/lib/inbox';
import { fail, ok, type ActionResult } from '@/lib/result';
import { cuid } from '@/lib/validation';

/**
 * With an id, that row and everything before it on the same issue. Without one,
 * the whole inbox.
 */
export async function markInboxRead(id?: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireUser();

    const parsed = cuid.optional().safeParse(id);
    if (!parsed.success) return fail(INVALID_INPUT);

    // Scoped to the caller, so another person's id matches nothing.
    await markRead(user.id, parsed.data);
    return ok();
  });
}
