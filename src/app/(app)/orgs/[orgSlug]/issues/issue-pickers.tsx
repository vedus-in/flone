'use client';

/**
 * Changing a status or a priority in place, from a list or a board that spans
 * projects.
 *
 * A page can hold hundreds of issues, and a mounted picker is not free, so what
 * renders at first is a plain button. The picker itself mounts on the first
 * click, already open.
 *
 * Both write through the project's own Server Actions. Nothing here is
 * optimistic: revalidation delivers the new value back down as props, and a
 * refusal lands in the page's one error line.
 */

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useTransition,
  type ReactNode,
} from 'react';
import type { Priority } from '@prisma/client';

import { PriorityIcon, StateIcon } from '@/components/issue-row';
import {
  PropertyPicker,
  priorityOptions,
  stateOptions,
  type PickerOption,
} from '@/components/property-picker';
import { FormError } from '@/components/ui';
import type { OrgIssueRow, OrgState } from '@/lib/org-issues';
import type { ActionResult } from '@/lib/result';
import { cx } from '@/lib/utils/cx';

import { setIssuePriority, setIssueState } from '../[workspaceSlug]/[projectKey]/issue-actions';

type Editing = {
  statesByProject: Record<string, OrgState[]>;
  run: (action: () => Promise<ActionResult>, onFail?: () => void) => void;
};

const EditingContext = createContext<Editing | null>(null);

export function useEditing(): Editing {
  const editing = useContext(EditingContext);
  if (!editing) throw new Error('useEditing outside IssueEditing');
  return editing;
}

/** Holds what the pickers offer, and the one place a failed change is reported. */
export function IssueEditing({
  statesByProject,
  children,
}: {
  statesByProject: Record<string, OrgState[]>;
  children: ReactNode;
}) {
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const run = useCallback<Editing['run']>((action, onFail) => {
    startTransition(async () => {
      const result = await action();
      setError(result.ok ? null : result.error);
      if (!result.ok) onFail?.();
    });
  }, []);
  const value = useMemo(() => ({ statesByProject, run }), [statesByProject, run]);

  return (
    <EditingContext.Provider value={value}>
      {error ? <FormError className="mx-2.5 mb-2">{error}</FormError> : null}
      {children}
    </EditingContext.Provider>
  );
}

function LazyPicker({
  options,
  currentId,
  placeholder,
  onSelect,
  ariaLabel,
  title,
  className,
  children,
}: {
  options: () => PickerOption[];
  currentId: string;
  placeholder: string;
  onSelect: (id: string) => void;
  ariaLabel: string;
  title?: string;
  className?: string;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  const trigger = cx(
    "relative z-10 shrink-0 pointer-coarse:before:absolute pointer-coarse:before:-inset-2 pointer-coarse:before:content-['']",
    className,
  );

  if (!mounted) {
    return (
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        title={title}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() => setMounted(true)}
        className={cx(trigger, 'no-native-drag outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2')}
      >
        {children}
      </button>
    );
  }
  return (
    <PropertyPicker
      defaultOpen
      options={options()}
      currentId={currentId}
      placeholder={placeholder}
      onSelect={onSelect}
      ariaLabel={ariaLabel}
      triggerClassName={trigger}
    >
      {children}
    </PropertyPicker>
  );
}

/** The issue's status, offering the states of ITS project and no other's. */
export function StatusPicker({ issue, className }: { issue: OrgIssueRow; className?: string }) {
  const { statesByProject, run } = useEditing();
  return (
    <LazyPicker
      options={() => stateOptions(statesByProject[issue.project.id] ?? [])}
      currentId={issue.state.id}
      placeholder="Change status..."
      onSelect={(stateId) => run(() => setIssueState({ ticketId: issue.id, stateId }))}
      ariaLabel={`Status of ${issue.label}: ${issue.state.name}`}
      title={issue.state.name}
      className={cx('rounded-full', className)}
    >
      <StateIcon type={issue.state.type} color={issue.state.color} />
    </LazyPicker>
  );
}

export function PriorityPicker({ issue, className }: { issue: OrgIssueRow; className?: string }) {
  const { run } = useEditing();
  return (
    <LazyPicker
      options={priorityOptions}
      currentId={issue.priority}
      placeholder="Change priority to..."
      onSelect={(id) => run(() => setIssuePriority({ ticketId: issue.id, priority: id as Priority }))}
      ariaLabel={`Priority of ${issue.label}`}
      className={cx('rounded-sm', className)}
    >
      <PriorityIcon priority={issue.priority} />
    </LazyPicker>
  );
}
