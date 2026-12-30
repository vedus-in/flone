'use server';

/**
 * Server Actions behind the organization's Issues page: the viewer's own Focus
 * list, the order of the shared board, and moving an issue between status
 * columns that span projects.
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

import { Prisma, WorkflowStateType } from '@prisma/client';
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
import { placeDropped, positionWrites } from '@/lib/focus';
import { isOpen } from '@/lib/model';
import { FINISHED_LIMIT, FOCUS_ORDER, OPEN_LIMIT, loadColumn } from '@/lib/org-issues';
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

/**
 * The column a card was dropped in, as it now reads. Bounded like any other
 * client array, by the most cards a board can show.
 */
const column = z.array(cuid).max(OPEN_LIMIT + FINISHED_LIMIT);

/**
 * Persist a drop on the caller's OWN Focus list.
 *
 * `ChallengePick.position` is dense across the whole list rather than per
 * column, and the board may be filtered, so the drop is worked into the saved
 * list instead of renumbering from the cards that happened to be on screen.
 *
 * Every read and write is scoped to the session user, so an id the caller does
 * not own matches no row and reorders nothing.
 */
async function saveFocusDrop(
  userId: string,
  organizationId: string,
  drop: { ticketId: string; column: string[] },
): Promise<void> {
  const where: Prisma.ChallengePickWhereInput = {
    userId,
    ticket: { project: visibleProject(userId, { organizationId }) },
  };
  const saved = await prisma.challengePick.findMany({
    where,
    orderBy: FOCUS_ORDER,
    select: { ticketId: true, position: true },
  });
  const before = new Map(saved.map((pick) => [pick.ticketId, pick.position]));
  const after = placeDropped([...before.keys()], drop.column, drop.ticketId);

  await prisma.$transaction(
    positionWrites(after)
      .filter(({ ticketId, position }) => before.get(ticketId) !== position)
      .map(({ ticketId, position }) =>
        prisma.challengePick.updateMany({ where: { ...where, ticketId }, data: { position } }),
      ),
  );
}

/**
 * Persist a drop on the shared Issues board, for everyone in the organization.
 *
 * Worked into the whole column for the same reason as above. Written in SQL
 * because `updatedAt` must not move: an arrangement is not an edit, and Prisma
 * would mark every issue below the card as touched just now.
 */
async function saveColumnDrop(
  organizationId: string,
  type: WorkflowStateType,
  drop: { ticketId: string; column: string[] },
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    // One drop at a time per organization, so a second one is worked into the
    // first rather than into the list as it was before it.
    await tx.$executeRaw`SELECT id FROM "Organization" WHERE id = ${organizationId} FOR UPDATE`;

    const after = placeDropped(await loadColumn(tx, organizationId, type), drop.column, drop.ticketId);
    const writes = positionWrites(after);
    const ids = writes.map((write) => write.ticketId);
    const positions = writes.map((write) => write.position);

    // Locked in id order first, as `placeIssue` does, so the two cannot deadlock.
    await tx.$executeRaw`SELECT id FROM "Ticket" WHERE id = ANY(${ids}) ORDER BY id FOR UPDATE`;
    await tx.$executeRaw`
      UPDATE "Ticket" AS t
      SET "columnType" = ${type}::"WorkflowStateType", "columnPosition" = w.position
      FROM unnest(${ids}::text[], ${positions}::int[]) AS w(id, position)
      WHERE t.id = w.id
        AND (t."columnType", t."columnPosition") IS DISTINCT FROM (${type}::"WorkflowStateType", w.position)`;
  });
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

const reorderSchema = z.object({ ticketId: cuid, column });

/**
 * Rearrange the Focus board without touching a single issue.
 *
 * This is what a drop that stayed inside its column means, and it deliberately
 * does NOT go near `setIssueState`: a column holds every state of its type, so
 * writing the column's first one on a reorder would quietly collapse "In
 * Review" into "In Progress".
 */
export async function reorderFocus(input: {
  ticketId: string;
  column: string[];
}): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireUser();

    const parsed = reorderSchema.safeParse(input);
    if (!parsed.success) return fail(INVALID_INPUT, fieldErrorsOf(parsed.error));

    const ctx = await requireTicket(parsed.data.ticketId);

    await saveFocusDrop(user.id, ctx.org.id, parsed.data);

    revalidatePath(orgIssuesPath(ctx.org));
    return ok();
  });
}

/**
 * Rearrange a column of the shared board. Like `reorderFocus`, never a status:
 * the column is the one the issue is in now, read from its row.
 */
export async function reorderColumn(input: {
  ticketId: string;
  column: string[];
}): Promise<ActionResult> {
  return runAction(async () => {
    await requireUser();

    const parsed = reorderSchema.safeParse(input);
    if (!parsed.success) return fail(INVALID_INPUT, fieldErrorsOf(parsed.error));

    // Any role may arrange, as any role may on a project's own board.
    const ctx = await requireTicket(parsed.data.ticketId);
    const state = await prisma.workflowState.findUniqueOrThrow({
      where: { id: ctx.ticket.stateId },
      select: { type: true },
    });

    await saveColumnDrop(ctx.org.id, state.type, parsed.data);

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
  column,
  /** Whose order the drop belongs to: the viewer's Focus list, or the shared board. */
  focus: z.boolean(),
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
  column: string[];
  focus: boolean;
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

    const drop = { ticketId: ctx.ticket.id, column: parsed.data.column };
    if (parsed.data.focus) await saveFocusDrop(user.id, ctx.org.id, drop);
    else await saveColumnDrop(ctx.org.id, parsed.data.type, drop);
    return ok();
  });
}
