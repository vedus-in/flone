'use server';

/**
 * Server Actions behind the organization's Issues page: the viewer's own Focus
 * list, and moving an issue between status columns that span projects.
 *
 * The universal rules from `issue-actions.ts` hold here unchanged: the literal
 * first statement is `await requireUser()`, input is re-parsed with zod, and
 * every resource resolves through a `require*` helper that walks UP to the
 * Organization inside one `where` clause.
 *
 * What this file deliberately does NOT contain is a second way to write a
 * status. `moveIssueToType` resolves a column to a state of the issue's own
 * project and then calls `setIssueState` -- the project board's own write path,
 * which stamps `startedAt` / `completedAt` and revalidates every surface the
 * issue appears on. Reimplementing that here is how this board and the project's
 * would start to disagree.
 */

import { WorkflowStateType } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import {
  orgIssuesPath,
  requireOrgBySlug,
  requireTicket,
  requireUser,
  runAction,
  ticketPath,
  visibleProject,
} from '@/lib/authz';
import { INVALID_INPUT, fieldErrorsOf } from '@/lib/action-input';
import { prisma } from '@/lib/db';
import { positionWrites } from '@/lib/focus';
import { isOpen } from '@/lib/model';
import { fail, ok, type ActionResult } from '@/lib/result';
import { STATE_ORDER, cuid, slugSchema } from '@/lib/validation';

import { setIssueState } from '../[workspaceSlug]/[projectKey]/issue-actions';

/**
 * A project can legally have no state of a given type -- the seed provides one
 * of each, but the states are the project's own and nothing stops them being
 * renamed or deleted down to a subset.
 */
const NO_STATE = "That issue's project has no status matching this column.";

const ticketOnly = z.object({ ticketId: cuid });

/** Issues in the order they now read. Bounded like any other client array. */
const order = z.array(cuid).max(500);

/**
 * Persist the arrangement of the caller's OWN Focus list.
 *
 * `ChallengePick.position` is dense across the whole list rather than per
 * column: the client sends every card it can see, read top-left to
 * bottom-right, so one renumbering settles both the order within a column and
 * where a card landed after changing column.
 *
 * Every write is scoped to the session user, so an id the caller does not own
 * matches no row and reorders nothing. That is the whole authorization here.
 */
async function writeOrder(userId: string, ticketIds: string[]): Promise<void> {
  if (ticketIds.length === 0) return;

  await prisma.$transaction(
    positionWrites(ticketIds).map(({ ticketId, position }) =>
      prisma.challengePick.updateMany({ where: { userId, ticketId }, data: { position } }),
    ),
  );
}

/* -------------------------------------------------------------------------- */
/* The Focus list                                                              */
/*                                                                             */
/* PRIVATE by construction. No input names a user: it is always the session's   */
/* own, so none of these can read or fill somebody else's list. And none of     */
/* them writes to the issue, so nobody else's view changes.                     */
/* -------------------------------------------------------------------------- */

export async function addFocus(input: { ticketId: string }): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireUser();

    const parsed = ticketOnly.safeParse(input);
    if (!parsed.success) return fail(INVALID_INPUT, fieldErrorsOf(parsed.error));

    const ctx = await requireTicket(parsed.data.ticketId);

    // `skipDuplicates` against the (userId, ticketId) unique: starring the same
    // issue twice is a no-op, not an error the user has to read.
    await prisma.challengePick.createMany({
      data: { userId: user.id, ticketId: ctx.ticket.id },
      skipDuplicates: true,
    });

    revalidatePath(orgIssuesPath(ctx.org));
    revalidatePath(ticketPath(ctx.org, ctx.project, ctx.ticket.number));
    return ok(`${ctx.project.key}-${ctx.ticket.number} is in your Focus.`);
  });
}

/**
 * `deleteMany` scoped to the session user rather than `delete` by row id: there
 * is then no id in play that could name somebody else's row, so the
 * authorization is structural rather than a check that could be forgotten.
 */
export async function removeFocus(input: { ticketId: string }): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireUser();

    const parsed = ticketOnly.safeParse(input);
    if (!parsed.success) return fail(INVALID_INPUT, fieldErrorsOf(parsed.error));

    const ctx = await requireTicket(parsed.data.ticketId);

    await prisma.challengePick.deleteMany({
      where: { userId: user.id, ticketId: ctx.ticket.id },
    });

    revalidatePath(orgIssuesPath(ctx.org));
    revalidatePath(ticketPath(ctx.org, ctx.project, ctx.ticket.number));
    return ok();
  });
}

const orgOnly = z.object({ orgSlug: slugSchema });

/** Take everything finished or canceled off the caller's Focus list at once. */
export async function clearFinishedFocus(input: { orgSlug: string }): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireUser();

    const parsed = orgOnly.safeParse(input);
    if (!parsed.success) return fail(INVALID_INPUT, fieldErrorsOf(parsed.error));

    const ctx = await requireOrgBySlug(parsed.data.orgSlug);

    await prisma.challengePick.deleteMany({
      where: {
        userId: user.id,
        ticket: {
          project: visibleProject(user.id, { organizationId: ctx.org.id }),
          state: { type: { in: Object.values(WorkflowStateType).filter((type) => !isOpen(type)) } },
        },
      },
    });

    revalidatePath(orgIssuesPath(ctx.org));
    return ok();
  });
}

const reorderSchema = z.object({ ticketIds: order.min(1) });

/**
 * Rearrange the Focus board without touching a single issue.
 *
 * This is what a drop that stayed inside its column means, and it deliberately
 * does NOT go near `setIssueState`: a column holds every state of its type, so
 * writing the column's first one on a reorder would quietly collapse "In
 * Review" into "In Progress".
 */
export async function reorderFocus(input: { ticketIds: string[] }): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireUser();

    const parsed = reorderSchema.safeParse(input);
    if (!parsed.success) return fail(INVALID_INPUT, fieldErrorsOf(parsed.error));

    // Solely to name the organization to revalidate. The reorder itself is
    // scoped to the session user, so this cannot reach another person's list.
    const ctx = await requireTicket(parsed.data.ticketIds[0]);

    await writeOrder(user.id, parsed.data.ticketIds);

    revalidatePath(orgIssuesPath(ctx.org));
    return ok();
  });
}

/* -------------------------------------------------------------------------- */
/* moveIssueToType -- the drop handler                                         */
/* -------------------------------------------------------------------------- */

const moveSchema = z.object({
  ticketId: cuid,
  type: z.nativeEnum(WorkflowStateType),
  /** Only the Focus board sends one: it is the only one with an order to keep. */
  order: order.optional(),
});

/**
 * Give an issue the first status of this type its OWN project has.
 *
 * The change is real: the project board, the issues list, the cycle burndown and
 * everything else read the same single field.
 */
export async function moveIssueToType(input: {
  ticketId: string;
  type: WorkflowStateType;
  order?: string[];
}): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireUser();

    const parsed = moveSchema.safeParse(input);
    if (!parsed.success) return fail(INVALID_INPUT, fieldErrorsOf(parsed.error));

    const ctx = await requireTicket(parsed.data.ticketId);

    // Lowest position wins, so a project carrying both "In Progress" and
    // "In Review" -- both STARTED -- lands on the one it lists first. The
    // project id is `ctx.ticket.projectId`, from the authorized row and never
    // from the client, so this cannot reach a state of another project.
    const state = await prisma.workflowState.findFirst({
      where: { projectId: ctx.ticket.projectId, type: parsed.data.type },
      orderBy: STATE_ORDER,
      select: { id: true },
    });
    if (!state) return fail(NO_STATE);

    // Re-entered whole: it re-derives the session, re-resolves the ticket, proves
    // the state belongs to the project, stamps the lifecycle dates and
    // revalidates every surface the issue is on, this page included.
    const result = await setIssueState({ ticketId: ctx.ticket.id, stateId: state.id });
    if (!result.ok) return result;

    await writeOrder(user.id, parsed.data.order ?? []);
    return ok();
  });
}
