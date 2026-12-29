import Link from 'next/link';
import { BoardStatus, Role } from '@prisma/client';

import { boardPath, issuesPath, loadPage, requireProjectByKey, visibleProject, atLeast } from '@/lib/authz';
import { prisma } from '@/lib/db';
import { colorClass, isDone } from '@/lib/model';
import { cx } from '@/lib/utils/cx';
import { projectCrumb } from '@/components/crumbs';
import { EmptyState } from '@/components/empty-state';
import { IconBoard, IconPlus } from '@/components/icons';
import { PAGE_BAR_ACTION, PageBar } from '@/components/page-bar';
import {
  DialogActions,
  DialogTriggerButton,
  DialogTriggerSolid,
  PageDialog,
} from '@/components/page-dialog';
import { Field, Input, SubmitButton } from '@/components/ui';

import { ActionForm } from '../../../../../action-form';
import { createBoard } from '../actions';

/**
 * Boards -- what Linear calls projects: a named grouping of issues inside the
 * team, rendered as the chip on an issue row.
 *
 * Optional by design. An issue need not be on one, so this page is a place to
 * organize work rather than a gate every issue has to pass through.
 */

/** One template for the header and every row, so the columns line up. */
const ROW =
  'grid grid-cols-[minmax(0,1fr)_3.5rem] items-center gap-3 sm:grid-cols-[minmax(0,1fr)_6rem_3.5rem] md:grid-cols-[minmax(0,1fr)_6rem_8rem_5rem_3.5rem]';

type Params = { orgSlug: string; workspaceSlug: string; projectKey: string };

const STATUS_LABEL: Record<BoardStatus, string> = {
  [BoardStatus.BACKLOG]: 'Backlog',
  [BoardStatus.PLANNED]: 'Planned',
  [BoardStatus.STARTED]: 'In progress',
  [BoardStatus.PAUSED]: 'Paused',
  [BoardStatus.COMPLETED]: 'Completed',
  [BoardStatus.CANCELED]: 'Canceled',
};

const STATUS_TONE: Record<BoardStatus, string> = {
  [BoardStatus.BACKLOG]: 'text-tertiary',
  [BoardStatus.PLANNED]: 'text-tertiary',
  [BoardStatus.STARTED]: 'text-warning-primary',
  [BoardStatus.PAUSED]: 'text-tertiary',
  [BoardStatus.COMPLETED]: 'text-success-primary',
  [BoardStatus.CANCELED]: 'text-tertiary',
};

const DATE = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export default async function BoardsPage({ params }: { params: Promise<Params> }) {
  const { orgSlug, workspaceSlug, projectKey } = await params;
  const ctx = await loadPage(() => requireProjectByKey(orgSlug, workspaceSlug, projectKey.toUpperCase()));

  const [boards, doneStates, unfiled] = await Promise.all([
    prisma.board.findMany({
      where: {
        projectId: ctx.project.id,
        project: visibleProject(ctx.user.id),
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        name: true,
        description: true,
        status: true,
        color: true,
        targetDate: true,
        lead: { select: { name: true } },
        _count: { select: { tickets: true } },
      },
    }),
    prisma.workflowState.findMany({
      where: { projectId: ctx.project.id },
      select: { id: true, type: true },
    }),
    prisma.ticket.count({ where: { projectId: ctx.project.id, boardId: null } }),
  ]);

  const doneIds = doneStates.filter((state) => isDone(state.type)).map((state) => state.id);
  const completed =
    doneIds.length > 0 && boards.length > 0
      ? await prisma.ticket.groupBy({
          by: ['boardId'],
          where: {
            projectId: ctx.project.id,
            boardId: { in: boards.map((board) => board.id) },
            stateId: { in: doneIds },
          },
          _count: { _all: true },
        })
      : [];
  const doneByBoard = new Map(
    completed.map((row) => [row.boardId ?? '', row._count._all] as const),
  );

  const canManage = atLeast(ctx.role, Role.ADMIN);

  return (
    <>
      <PageBar
        crumbs={[projectCrumb(ctx.org, ctx.project), { label: 'Boards' }]}
        actions={
          canManage ? (
            <DialogTriggerButton name="new-board" className={PAGE_BAR_ACTION}>
              <IconPlus className="size-3.5" />
              New board
            </DialogTriggerButton>
          ) : null
        }
      />

      {boards.length === 0 ? (
        <EmptyState
          icon={<IconBoard className="size-5" />}
          title="No boards yet"
          description={
            canManage
              ? 'A board groups related issues and shows them in columns. You can work without one.'
              : 'A board groups related issues. Ask an owner or admin to create one.'
          }
        >
          {canManage ? <DialogTriggerSolid name="new-board">New board</DialogTriggerSolid> : null}
        </EmptyState>
      ) : (
        <section aria-label="Boards">
          <div
            className={`${ROW} h-9 border-b border-tertiary px-4.5 text-xs text-tertiary`}
            aria-hidden="true"
          >
            <span>Name</span>
            <span className="max-sm:hidden">Status</span>
            <span className="max-md:hidden">Lead</span>
            <span className="max-md:hidden">Target</span>
            <span className="text-end">Done</span>
          </div>

          <ul className="flex flex-col">
            {boards.map((board) => {
              const total = board._count.tickets;
              const done = doneByBoard.get(board.id) ?? 0;
              return (
                <li key={board.id}>
                  <Link
                    href={boardPath(ctx.org, ctx.project, board)}
                    className={`${ROW} h-11 px-4.5 text-sm no-underline transition-colors outline-focus-ring hover:bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <IconBoard className={cx('size-4 shrink-0', colorClass(board.color).text)} />
                      <span className="min-w-0 truncate font-medium text-primary">
                        {board.name}
                      </span>
                      {board.description ? (
                        <span className="min-w-0 shrink-[999] truncate text-xs text-tertiary max-sm:hidden">
                          {board.description}
                        </span>
                      ) : null}
                    </span>

                    <span className={cx('truncate text-xs max-sm:hidden', STATUS_TONE[board.status])}>
                      {STATUS_LABEL[board.status]}
                    </span>

                    <span className="truncate text-xs text-tertiary max-md:hidden">
                      {board.lead?.name ?? ''}
                    </span>

                    <span className="text-xs text-tertiary tabular-nums max-md:hidden">
                      {board.targetDate ? DATE.format(board.targetDate) : ''}
                    </span>

                    <span className="text-end text-xs text-tertiary tabular-nums">
                      {done}/{total}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>

          {unfiled > 0 ? (
            <p className="px-4.5 py-3 text-xs text-tertiary">
              {unfiled} {unfiled === 1 ? 'issue is' : 'issues are'} on no board.{' '}
              <Link
                href={`${issuesPath(ctx.org, ctx.project)}?tab=all`}
                className="text-secondary underline underline-offset-2 hover:text-primary"
              >
                See all issues
              </Link>
            </p>
          ) : null}
        </section>
      )}

      {canManage ? (
        <PageDialog
          name="new-board"
          title="New board"
          description="Its columns are the project's statuses."
        >
          <ActionForm action={createBoard} className="flex flex-col gap-5" aria-label="New board">
            <input type="hidden" name="orgSlug" value={ctx.org.slug} />
            <input type="hidden" name="projectKey" value={ctx.project.key} />
            <Field htmlFor="board-name" label="Name">
              <Input
                id="board-name"
                name="name"
                required
                maxLength={80}
                autoComplete="off"
                autoFocus
                placeholder="Website launch"
              />
            </Field>
            <DialogActions>
              <SubmitButton pendingLabel="Creating...">
                Create board
              </SubmitButton>
            </DialogActions>
          </ActionForm>
        </PageDialog>
      ) : null}
    </>
  );
}
