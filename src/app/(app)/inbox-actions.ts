'use server';

import { z } from 'zod';

import { INVALID_INPUT } from '@/lib/action-input';
import { requireUser, runAction } from '@/lib/authz';
import { prisma } from '@/lib/db';
import { fail, ok, type ActionResult } from '@/lib/result';
import { cuid } from '@/lib/validation';

/** One row, everything about one issue, or (with neither) the whole inbox. */
const schema = z.object({ id: cuid.optional(), ticketId: cuid.optional() }).strict();

export async function markInboxRead(input: {
  id?: string;
  ticketId?: string;
}): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireUser();

    const parsed = schema.safeParse(input);
    if (!parsed.success) return fail(INVALID_INPUT);

    // Scoped to the caller, so another person's id matches nothing.
    await prisma.notification.updateMany({
      where: { userId: user.id, readAt: null, ...parsed.data },
      data: { readAt: new Date() },
    });
    return ok();
  });
}
