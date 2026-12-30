'use client';

import type { ReactNode } from 'react';

import { ComposeInGroup } from '@/components/compose';
import { FocusStar } from '@/components/focus-star';
import { IssueListKeys } from '@/components/issue-list-keys';
import {
  CHIP,
  IssueGroupFrame,
  IssueRowView,
  PriorityIcon,
  StateIcon,
} from '@/components/issue-row';
import { ProjectGlyph } from '@/components/page-bar';
import type { ViewGrouping } from '@/lib/issue-view';
import {
  PRIORITY_LABEL,
  PRIORITY_ORDER,
  STATE_GROUP_RANK,
  STATE_TYPE_GROUPS,
  isStockStateName,
} from '@/lib/model';
import type { OrgIssueRow } from '@/lib/org-issues';
import type { ComposeDetail } from '@/lib/shell-events';

import { PriorityPicker, StatusPicker } from './issue-pickers';

type Group = {
  id: string;
  title: string;
  icon: ReactNode;
  color?: string;
  /** What a new issue started from this group's `+` is given. */
  compose: ComposeDetail;
  rows: OrgIssueRow[];
};

/** Splits rows into groups, keeping their order inside each and dropping empties. */
function groupRows(rows: OrgIssueRow[], grouping: ViewGrouping): Group[] {
  let groups: Group[];
  if (grouping === 'status') {
    groups = STATE_TYPE_GROUPS.toSorted((a, b) => STATE_GROUP_RANK[a.type] - STATE_GROUP_RANK[b.type]).map(
      ({ type, name, color }) => ({
        id: type,
        title: name,
        icon: <StateIcon type={type} color={color} />,
        color,
        compose: { stateType: type },
        rows: rows.filter((row) => row.state.type === type),
      }),
    );
  } else if (grouping === 'priority') {
    groups = PRIORITY_ORDER.map((priority) => ({
      id: priority,
      title: PRIORITY_LABEL[priority],
      icon: <PriorityIcon priority={priority} />,
      compose: { priority },
      rows: rows.filter((row) => row.priority === priority),
    }));
  } else {
    const projects = new Map(rows.map((row) => [row.project.id, row.project]));
    groups = [...projects.values()]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((project) => ({
        id: project.id,
        title: project.name,
        icon: <ProjectGlyph projectKey={project.key} />,
        compose: { projectId: project.id },
        rows: rows.filter((row) => row.project.id === project.id),
      }));
  }
  return groups.filter((group) => group.rows.length > 0);
}

/** Every issue as Linear-style rows, editable where they stand. */
export function IssuesList({
  rows,
  grouping,
  hideProject,
}: {
  rows: OrgIssueRow[];
  grouping: ViewGrouping;
  /** When the view is already one project's, naming it on every row says nothing. */
  hideProject: boolean;
}) {
  return (
    <IssueListKeys className="flex flex-col gap-px">
      {groupRows(rows, grouping).map((group) => (
        <IssueGroupFrame
          key={group.id}
          icon={group.icon}
          title={group.title}
          count={group.rows.length}
          color={group.color}
          action={<ComposeInGroup name={group.title} detail={group.compose} />}
        >
          {group.rows.map((row) => (
            <IssueRowView
              key={row.id}
              row={row}
              lead={<FocusStar ticketId={row.id} issueKey={row.label} focused={row.focused} quiet />}
              priority={<PriorityPicker issue={row} />}
              status={<StatusPicker issue={row} />}
              chips={
                <>
                  {/* "In Review" under an "In Progress" heading: the icon alone
                      does not say which of the project's own states it is. */}
                  {isStockStateName(row.state) ? null : (
                    <span className={CHIP}>
                      <span className="truncate">{row.state.name}</span>
                    </span>
                  )}
                  {hideProject || grouping === 'project' ? null : (
                    <span title={row.project.name} className={CHIP}>
                      <ProjectGlyph projectKey={row.project.key} />
                      <span className="truncate">{row.project.name}</span>
                    </span>
                  )}
                </>
              }
            />
          ))}
        </IssueGroupFrame>
      ))}
    </IssueListKeys>
  );
}
