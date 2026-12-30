'use server';

import { Role } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { INVALID_INPUT, field, fieldErrorsOf } from '@/lib/action-input';
import { insertAgent } from '@/lib/agents';
import { orgAgentsPath, requireOrgBySlug, requireRole, requireUser, runAction } from '@/lib/authz';
import { fail, ok, type ActionResult } from '@/lib/result';
import { assignableRoleSchema, safeText, slugSchema } from '@/lib/validation';

/**
 * Creating an agent. Changing its role and removing it are the membership actions
 * one level up: an agent is a member like any other.
 */

const NOT_AN_AGENT = 'An agent cannot create agents.';

const createSchema = z.object({
  orgSlug: slugSchema,
  /** 40, because that is as far as the @mention list matches. */
  name: safeText(1, 40),
  role: assignableRoleSchema,
});

export async function createAgent(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireUser();
    if (user.agentOwnerId) return fail(NOT_AN_AGENT);

    const parsed = createSchema.safeParse({
      orgSlug: field(formData, 'orgSlug'),
      name: field(formData, 'name'),
      role: field(formData, 'role'),
    });
    if (!parsed.success) return fail(INVALID_INPUT, fieldErrorsOf(parsed.error));

    const ctx = await requireOrgBySlug(parsed.data.orgSlug);
    requireRole(ctx, Role.ADMIN);

    const agentId = await insertAgent({
      ownerId: user.id,
      organizationId: ctx.org.id,
      name: parsed.data.name,
      role: parsed.data.role,
    });

    revalidatePath(orgAgentsPath(ctx.org));
    return ok(`Created. Its ID is ${agentId}.`, `${orgAgentsPath(ctx.org)}#${agentId}`);
  });
}
