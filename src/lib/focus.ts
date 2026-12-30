/**
 * The arithmetic of a drop, for the two orders people arrange by hand: a
 * person's Focus list (one row per star, in `ChallengePick`) and the columns of
 * the shared Issues board (`Ticket.columnPosition`).
 *
 * Import-free, because `scripts/check-model.ts` runs it straight from Node.
 */

/**
 * The whole saved list with one card moved to where it was dropped.
 *
 * `column` is what the board shows of the column it landed in, which a filter
 * can make a small part of what is there. So the drop is read as "right after
 * this card" (or right before the next one, at the top), and every other card,
 * shown or hidden, keeps its place.
 */
export function placeDropped(
  saved: readonly string[],
  column: readonly string[],
  moved: string,
): string[] {
  const at = column.indexOf(moved);
  const rest = saved.filter((ticketId) => ticketId !== moved);
  if (at < 0 || rest.length === saved.length) return [...saved];

  const above = rest.indexOf(column[at - 1]);
  const below = rest.indexOf(column[at + 1]);
  // Alone in its column, there is nothing for it to be before or after.
  if (above < 0 && below < 0) return [...saved];
  return rest.toSpliced(above < 0 ? below : above + 1, 0, moved);
}

/**
 * The position writes that number a list from the top.
 *
 * Each pair is numbered from its index BEFORE the sort, so writing the rows in
 * id order changes only which order they are LOCKED in -- never the number each
 * one gets. That ordering is what stops two boards open at once from taking the
 * same locks in opposite directions and deadlocking.
 */
export function positionWrites(
  ticketIds: readonly string[],
): Array<{ ticketId: string; position: number }> {
  return ticketIds
    .map((ticketId, position) => ({ ticketId, position }))
    .sort((a, b) => (a.ticketId < b.ticketId ? -1 : 1));
}
