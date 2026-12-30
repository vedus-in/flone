'use client';

/**
 * Every issue as a board, built on the same ReUI `Kanban` primitives as a
 * project's own, with two deliberate differences that follow from spanning
 * projects:
 *
 *   - Columns are state TYPES, not workflow-state ids. Every project owns its own
 *     states, so there is no id that means the same thing on two cards here.
 *     `moveIssueToType` resolves the column back to a state of each issue's own
 *     project. A card whose project calls that state something else says so.
 *
 *   - Order inside a column is a priority sort, except on the Focus tab, where it
 *     is the owner's own arrangement and a drop saves it. `Ticket.position` is
 *     dense within a (projectId, stateId) pair and has no meaning across
 *     projects, so there is nothing else a reorder could be written to.
 */

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { WorkflowStateType } from '@prisma/client';

import { ComposeInGroup } from '@/components/compose';
import { FocusStar } from '@/components/focus-star';
import { IconCalendar, IconComment } from '@/components/icons';
import { Assignee, CHIP, Chip, PriorityIcon, StateIcon } from '@/components/issue-row';
import { ProjectGlyph } from '@/components/page-bar';
import {
  Kanban,
  KanbanBoard,
  KanbanColumn,
  KanbanColumnContent,
  KanbanItem,
  KanbanItemHandle,
  KanbanOverlay,
} from '@/components/reui/kanban';
import { STATE_TYPE_GROUPS, isStockStateName } from '@/lib/model';
import type { OrgIssueRow } from '@/lib/org-issues';
import { cx } from '@/lib/utils/cx';

import { moveIssueToType, reorderFocus } from './actions';
import { PriorityPicker, StatusPicker, useEditing } from './issue-pickers';

const PRIORITY_CHIP =
  'flex h-[22px] w-[26px] items-center justify-center rounded-md border border-secondary text-tertiary';

function Card({ issue, overlay = false }: { issue: OrgIssueRow; overlay?: boolean }) {
  return (
    <div
      className={cx(
        'group/card no-native-drag flex flex-col gap-2 rounded-lg border bg-raised px-3 pt-2.5 pb-3 transition-colors',
        overlay
          ? 'rotate-[1.5deg] border-primary shadow-xl'
          : 'border-secondary shadow-xs hover:border-primary',
      )}
    >
      <div className="flex h-5 items-center gap-1.5">
        <ProjectGlyph projectKey={issue.project.key} />
        <span className="shrink-0 text-xs text-tertiary tabular-nums">{issue.label}</span>
        <span className="min-w-0 truncate text-xs text-quaternary">{issue.project.name}</span>
        <span className="ms-auto flex shrink-0 items-center gap-0.5">
          {/* The overlay is a picture of the card mid-flight, not a control
              surface, so it gets the glyphs without the buttons around them. */}
          {overlay ? null : (
            <FocusStar ticketId={issue.id} issueKey={issue.label} focused={issue.focused} quiet />
          )}
          <Assignee name={issue.assigneeName} />
        </span>
      </div>

      <div className="flex items-start gap-2">
        {overlay ? (
          <span className="mt-[3px] shrink-0">
            <StateIcon type={issue.state.type} color={issue.state.color} />
          </span>
        ) : (
          <StatusPicker issue={issue} className="mt-[3px]" />
        )}
        <Link
          href={issue.href}
          // Keep the title clickable by holding the press off the drag sensor and
          // cancelling the browser's own link-drag, which would otherwise ghost
          // the text instead of the card.
          onPointerDown={(event) => event.stopPropagation()}
          draggable={false}
          onDragStart={(event) => event.preventDefault()}
          className="line-clamp-2 min-w-0 flex-1 text-sm font-medium text-primary no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        >
          {issue.title}
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-1">
        {overlay ? (
          <span className={PRIORITY_CHIP}>
            <PriorityIcon priority={issue.priority} className="size-3.5" />
          </span>
        ) : (
          <PriorityPicker
            issue={issue}
            className={cx(PRIORITY_CHIP, 'transition-colors hover:bg-quaternary')}
          />
        )}
        {isStockStateName(issue.state) ? null : (
          <span className={CHIP}>
            <span className="truncate">{issue.state.name}</span>
          </span>
        )}
        {issue.labels.slice(0, 3).map((label) => (
          <Chip key={label.id} color={label.color}>
            {label.name}
          </Chip>
        ))}
        {issue.dueDateLabel ? (
          <span
            title={issue.overdue ? 'Overdue' : 'Due date'}
            className={cx(
              CHIP,
              'whitespace-nowrap tabular-nums',
              issue.overdue && 'border-error_subtle text-error-primary',
            )}
          >
            <IconCalendar className="size-3.5" />
            {issue.dueDateLabel}
          </span>
        ) : null}
        {issue.commentCount > 0 ? (
          <span className={cx(CHIP, 'tabular-nums')}>
            <IconComment className="size-3.5" />
            {issue.commentCount}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function toRecords(rows: OrgIssueRow[], types: readonly WorkflowStateType[]) {
  return Object.fromEntries(
    types.map((type) => [type, rows.filter((row) => row.state.type === type)]),
  );
}

export function IssuesBoard({
  rows,
  types,
  arrangeable,
}: {
  rows: OrgIssueRow[];
  /** The state types this tab shows, one column each. */
  types: readonly WorkflowStateType[];
  /** True on the Focus tab, the one view whose order is the viewer's to set. */
  arrangeable: boolean;
}) {
  const [records, setRecords] = useState(() => toRecords(rows, types));
  const { run } = useEditing();

  // The server is the source of truth; new props drop the optimistic copy, which
  // is also what makes a rejected move snap back rather than linger.
  useEffect(() => setRecords(toRecords(rows, types)), [rows, types]);

  const byId = useMemo(() => new Map(rows.map((row) => [row.id, row])), [rows]);
  const columns = STATE_TYPE_GROUPS.filter(({ type }) => types.includes(type));

  return (
    <Kanban
      value={records}
      onValueChange={setRecords}
      getItemValue={(issue) => issue.id}
      restoreOnCancel
      onValueCommit={(next, meta) => {
        if (meta.kind !== 'item') return;
        const restore = () => setRecords(meta.previousValue);
        const stayed = meta.overContainer === meta.activeContainer;
        // The whole board, read top-left to bottom-right. One list settles both
        // the order within a column and where a card landed in a new one.
        const order = arrangeable
          ? columns.flatMap(({ type }) => (next[type] ?? []).map((issue) => issue.id))
          : undefined;

        if (stayed) {
          // An ARRANGEMENT, never a status: the column holds every state of its
          // type, and asking for the type again would pull a card out of "In
          // Review". Where the order is a sort, there is nothing to save.
          if (order) run(() => reorderFocus({ ticketIds: order }), restore);
          else restore();
          return;
        }
        const ticketId = String(meta.event.active.id);
        const type = meta.overContainer as WorkflowStateType;
        run(() => moveIssueToType({ ticketId, type, order }), restore);
      }}
    >
      <KanbanBoard className="flex flex-col gap-2 px-2 pb-2 md:min-h-[calc(100dvh-106px)] md:flex-row md:overflow-x-auto">
        {columns.map((column) => {
          const issues = records[column.type] ?? [];
          return (
            <KanbanColumn
              key={column.type}
              value={column.type}
              className="flex w-full flex-col rounded-lg bg-sunken md:max-w-[420px] md:min-w-[280px] md:flex-1"
            >
              <header className="flex h-11 shrink-0 items-center gap-2 ps-3.5 pe-2">
                <StateIcon type={column.type} color={column.color} />
                <h2 className="text-sm font-medium text-primary">{column.name}</h2>
                <span className="text-sm text-tertiary tabular-nums">{issues.length}</span>
                <span className="ms-auto flex">
                  <ComposeInGroup name={column.name} detail={{ stateType: column.type }} />
                </span>
              </header>

              <KanbanColumnContent
                value={column.type}
                className="flex min-h-24 flex-1 flex-col gap-2 px-2 pb-2"
              >
                {issues.map((issue) => (
                  <KanbanItem key={issue.id} value={issue.id}>
                    <KanbanItemHandle className="no-native-drag cursor-grab active:cursor-grabbing">
                      <Card issue={issue} />
                    </KanbanItemHandle>
                  </KanbanItem>
                ))}
              </KanbanColumnContent>
            </KanbanColumn>
          );
        })}
      </KanbanBoard>

      {/* The overlay's wrapper already has the dragged card's exact size. A width
          of its own is what made a card shrink the moment it was picked up. */}
      <KanbanOverlay>
        {({ value }) => {
          const issue = byId.get(String(value));
          return issue ? <Card issue={issue} overlay /> : null;
        }}
      </KanbanOverlay>
    </Kanban>
  );
}
