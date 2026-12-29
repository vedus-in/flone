import Link from 'next/link';
import { Role } from '@prisma/client';

import { atLeast, cyclePath, loadPage, projectSettingsPath, requireProjectByKey } from '@/lib/authz';
import { ensureCycles, listCycles } from '@/lib/cycles';
import { prisma } from '@/lib/db';
import { isDone } from '@/lib/model';
import { cx } from '@/lib/utils/cx';
import { projectCrumb } from '@/components/crumbs';
import { EmptyState } from '@/components/empty-state';
import { IconCycle } from '@/components/icons';
import { PageBar } from '@/components/page-bar';
import { ButtonLink } from '@/components/ui';

/**
 * Cycles: the current one and what is queued behind it.
 *
 * Rows are MATERIALIZED on this read -- see `ensureCycles`. There is no
 * scheduler; the cadence on the project is the source of truth and the rows are
 * caught up whenever somebody looks.
 *
 * Past cycles are reachable by number but deliberately not listed. A list that
 * grows by one every fortnight forever is not navigation.
 */

/** One template for the header and every row, so the columns line up. */
const ROW =
  'grid grid-cols-[minmax(0,1fr)_7.5rem] items-center gap-3 sm:grid-cols-[minmax(0,1fr)_8rem_3.5rem_4rem]';

type Params = { orgSlug: string; workspaceSlug: string; projectKey: string };

const RANGE = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

export default async function CyclesPage({ params }: { params: Promise<Params> }) {
  const { orgSlug, workspaceSlug, projectKey } = await params;
  const ctx = await loadPage(() => requireProjectByKey(orgSlug, workspaceSlug, projectKey.toUpperCase()));

  const canManage = atLeast(ctx.role, Role.ADMIN);

  const now = new Date();
  const state = await ensureCycles(ctx.project.id, now);

  if (!state) {
    return (
      <>
        <PageBar crumbs={[projectCrumb(ctx.org, ctx.project), { label: 'Cycles' }]} />
        <EmptyState
          icon={<IconCycle className="size-5" />}
          title="Cycles are off"
          description={
            canManage
              ? 'A cycle is a fixed stretch of one or more weeks that you plan issues into. Turn cycles on in the project settings.'
              : 'A cycle is a fixed stretch of one or more weeks that you plan issues into. Ask an owner or admin to turn them on.'
          }
        >
          {canManage ? (
            <ButtonLink href={projectSettingsPath(ctx.org, ctx.project)}>Project settings</ButtonLink>
          ) : null}
        </EmptyState>
      </>
    );
  }

  const cycles = await listCycles(ctx.project.id, state.current);
  const counts = await countByCycle(
    ctx.project.id,
    cycles.map((cycle) => cycle.id),
  );

  return (
    <>
      <PageBar
        crumbs={[projectCrumb(ctx.org, ctx.project), { label: 'Cycles' }]}
        actions={
          <span className="px-2 text-xs text-tertiary">{state.cadence.cycleWeeks}-week cycles</span>
        }
      />

      <section aria-label="Cycles">
        <div
          className={`${ROW} h-9 border-b border-tertiary px-4.5 text-xs text-tertiary`}
          aria-hidden="true"
        >
          <span>Name</span>
          <span className="max-sm:text-end">Dates</span>
          <span className="text-end max-sm:hidden">Done</span>
          <span className="text-end max-sm:hidden">Progress</span>
        </div>

        <ul className="flex flex-col">
          {cycles.map((cycle) => {
            // A new project's first cycle can still be ahead.
            const current = cycle.number === state.current && cycle.startsAt <= new Date();
            const tally = counts.get(cycle.id) ?? { total: 0, done: 0 };
            const percent = tally.total === 0 ? 0 : Math.round((tally.done / tally.total) * 100);
            return (
              <li key={cycle.id}>
                <Link
                  href={cyclePath(ctx.org, ctx.project, cycle.number)}
                  className={`${ROW} h-11 px-4.5 text-sm no-underline transition-colors outline-focus-ring hover:bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <IconCycle
                      className={cx('size-4 shrink-0', current ? 'text-brand-secondary' : 'text-tertiary')}
                    />
                    <span className="truncate font-medium text-primary">
                      {cycle.name ?? `Cycle ${cycle.number}`}
                    </span>
                    {current ? (
                      <span className="shrink-0 rounded-full bg-brand-primary px-2 py-px text-[0.6875rem] font-medium text-brand-secondary">
                        Current
                      </span>
                    ) : null}
                  </span>

                  <span className="text-xs whitespace-nowrap text-tertiary tabular-nums max-sm:text-end">
                    {RANGE.format(cycle.startsAt)} – {RANGE.format(cycle.endsAt)}
                  </span>

                  <span className="text-end text-xs text-tertiary tabular-nums max-sm:hidden">
                    {tally.done}/{tally.total}
                  </span>

                  <span className="text-end text-xs text-tertiary tabular-nums max-sm:hidden">
                    {tally.total === 0 ? 'Empty' : `${percent}%`}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}

/**
 * Issue tallies per cycle in two grouped counts, rather than one query per row.
 * A cadence of twelve upcoming cycles would otherwise be twenty-four queries to
 * render a list nobody scrolls.
 */
async function countByCycle(
  projectId: string,
  cycleIds: string[],
): Promise<Map<string, { total: number; done: number }>> {
  const out = new Map<string, { total: number; done: number }>();
  if (cycleIds.length === 0) return out;

  const states = await prisma.workflowState.findMany({
    where: { projectId },
    select: { id: true, type: true },
  });
  const doneIds = states.filter((state) => isDone(state.type)).map((state) => state.id);

  const [totals, dones] = await Promise.all([
    prisma.ticket.groupBy({
      by: ['cycleId'],
      where: { projectId, cycleId: { in: cycleIds } },
      _count: { _all: true },
    }),
    doneIds.length > 0
      ? prisma.ticket.groupBy({
          by: ['cycleId'],
          where: { projectId, cycleId: { in: cycleIds }, stateId: { in: doneIds } },
          _count: { _all: true },
        })
      : Promise.resolve([]),
  ]);

  for (const row of totals) {
    if (row.cycleId) out.set(row.cycleId, { total: row._count._all, done: 0 });
  }
  for (const row of dones) {
    if (!row.cycleId) continue;
    const entry = out.get(row.cycleId);
    if (entry) entry.done = row._count._all;
  }
  return out;
}
