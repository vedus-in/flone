import { Fragment } from 'react';
import type { Metadata } from 'next';
import { Priority, Role, TicketRepeat } from '@prisma/client';

import { projectCrumb } from '@/components/crumbs';
import { IconPlus, IconRepeat } from '@/components/icons';
import { PAGE_BAR_ACTION, PageBar } from '@/components/page-bar';
import {
  DialogActions,
  DialogTriggerButton,
  DialogTriggerSolid,
  PageDialog,
} from '@/components/page-dialog';
import {
  MENU_DANGER_CLASS,
  MENU_ITEM_CLASS,
  RowMenu,
  SettingsSelect,
} from '@/components/settings-ui';
import { Badge, EmptyState, Field, Input, Label, SubmitButton } from '@/components/ui';
import { ImageAttachTextarea } from '@/components/image-attach';
import { atLeast, loadPage, requireProjectByKey } from '@/lib/authz';
import { prisma } from '@/lib/db';
import { PRIORITY_LABEL, PRIORITY_ORDER, colorClass } from '@/lib/model';
import {
  TICKET_REPEAT_LABEL,
  formatLocal,
  formatOffset,
  formatWhen,
  nextOccurrence,
} from '@/lib/reminder-math';
import { ActionForm } from '../../../../../action-form';
import { RunAtField } from '../../../reminders/run-at-field';
import { TzOffsetField } from '../../../reminders/tz-offset-field';
import {
  createRecurringTicket,
  deleteRecurringTicket,
  setRecurringTicketPaused,
  updateRecurringTicket,
} from './actions';

export const metadata: Metadata = {
  title: 'Recurring',
};

/**
 * Recurring ticket templates for one project.
 *
 * Design: docs/superpowers/specs/2026-08-16-recurring-tickets-design.md, §8.
 *
 * PROJECT-scoped, not organization-scoped like Reminders, because everything on
 * the form belongs to the project: its labels, and the first Todo-type state a
 * spawned ticket lands in. Every member sees every template here, the same rule
 * as the issues list; only Delete is conditional, and the action re-checks it.
 *
 * Times are rendered from each row's own stored offset, so the page reads
 * identically on the server, in the browser hydrating it, and in the mail the
 * cron sends hours later from another continent.
 *
 * NATIVE CONTROLS THROUGHOUT -- selects, checkboxes and the textarea.
 * `ActionForm` puts a rejected submit back through `form.elements`, which only
 * reaches real form controls, so anything listbox-backed would silently
 * disagree with what the form actually submits. `RunAtField` is the exception,
 * for the reasons it records itself.
 */

/** One grid for the header and every row, so the columns cannot drift apart. */
const ROW =
  'grid grid-cols-[minmax(0,1fr)_1.75rem] items-center gap-x-4 md:grid-cols-[minmax(0,1fr)_9rem_8rem_8rem_1.75rem]';

/**
 * Soonest first, and every cadence has one -- `ONCE` deliberately does not
 * exist here, because a one-time pre-filled issue is called creating an issue.
 */
const REPEAT_ORDER: TicketRepeat[] = [
  TicketRepeat.DAILY,
  TicketRepeat.WEEKDAYS,
  TicketRepeat.WEEKLY,
  TicketRepeat.MONTHLY,
];

/** The same cap `createIssue` and the actions enforce; stated here so it reads. */
const MAX_LABELS = 20;

type Params = { orgSlug: string; workspaceSlug: string; projectKey: string };

type Member = { id: string; name: string };
type LabelOption = { id: string; name: string; color: string };

/* -------------------------------------------------------------------------- */
/* Shared field groups                                                         */
/*                                                                             */
/* Rendered once in the create dialog and once per edit dialog. Each takes an    */
/* `idPrefix` because DOM ids must be unique across the page and there is one   */
/* of these per row -- duplicate ids would point every label at the first form. */
/* -------------------------------------------------------------------------- */

function RepeatSelect({ idPrefix, value }: { idPrefix: string; value: TicketRepeat }) {
  const id = `${idPrefix}-repeat`;
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>Repeats</Label>
      <SettingsSelect id={id} name="repeat" defaultValue={value} className="w-full">
        {REPEAT_ORDER.map((repeat) => (
          <option key={repeat} value={repeat}>
            {TICKET_REPEAT_LABEL[repeat]}
          </option>
        ))}
      </SettingsSelect>
      <span className="text-xs text-pretty text-tertiary">
        Every month keeps the date you picked, or the last day of a shorter month.
      </span>
    </div>
  );
}

function AssigneeSelect({
  idPrefix,
  members,
  viewerId,
  value,
}: {
  idPrefix: string;
  members: Member[];
  viewerId: string;
  value: string;
}) {
  const id = `${idPrefix}-assignee`;
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>Assign to</Label>
      <SettingsSelect id={id} name="assigneeId" defaultValue={value} className="w-full">
        <option value="">Nobody</option>
        {members.map((member) => (
          <option key={member.id} value={member.id}>
            {member.id === viewerId ? `${member.name} (you)` : member.name}
          </option>
        ))}
      </SettingsSelect>
      <span className="text-xs text-pretty text-tertiary">
        They get an email each time one is created.
      </span>
    </div>
  );
}

function PrioritySelect({ idPrefix, value }: { idPrefix: string; value: Priority }) {
  const id = `${idPrefix}-priority`;
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>Priority</Label>
      <SettingsSelect id={id} name="priority" defaultValue={value} className="w-full">
        {PRIORITY_ORDER.map((priority) => (
          <option key={priority} value={priority}>
            {PRIORITY_LABEL[priority]}
          </option>
        ))}
      </SettingsSelect>
    </div>
  );
}

/**
 * Checkboxes rather than a `<select multiple>`, the reminders page's reasoning:
 * the native multi-select needs ctrl-click to pick a second entry, which is
 * exactly the interaction nobody discovers.
 */
function LabelPicker({
  labels,
  checked,
}: {
  labels: LabelOption[];
  checked: ReadonlySet<string>;
}) {
  if (labels.length === 0) {
    return (
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-secondary">Labels</span>
        <span className="text-xs text-pretty text-tertiary">
          This project has no labels yet. Add some in the project settings to tag these issues.
        </span>
      </div>
    );
  }

  return (
    <fieldset className="flex flex-col">
      <legend className="mb-1.5 text-sm font-medium text-secondary">Labels</legend>
      <div className="flex max-h-36 flex-col overflow-y-auto rounded-md border border-primary bg-secondary_subtle p-1">
        {labels.map((label) => (
          <label
            key={label.id}
            className="flex min-h-8 cursor-pointer items-center gap-2.5 rounded px-2 text-sm text-primary transition-colors hover:bg-tertiary"
          >
            <input
              name="labelIds"
              type="checkbox"
              value={label.id}
              defaultChecked={checked.has(label.id)}
              className="size-4 shrink-0 outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2"
            />
            <span
              aria-hidden="true"
              className={`size-2 shrink-0 rounded-full ${colorClass(label.color).dot}`}
            />
            <span className="truncate">{label.name}</span>
          </label>
        ))}
      </div>
      <span className="mt-1.5 text-xs text-pretty text-tertiary">
        Added to every issue this creates. Up to {MAX_LABELS}.
      </span>
    </fieldset>
  );
}

/* -------------------------------------------------------------------------- */

export default async function RecurringPage({ params }: { params: Promise<Params> }) {
  const { orgSlug, workspaceSlug, projectKey } = await params;
  const ctx = await loadPage(() =>
    requireProjectByKey(orgSlug, workspaceSlug, projectKey.toUpperCase()),
  );

  const [templates, labels, memberships] = await Promise.all([
    prisma.recurringTicket.findMany({
      where: { projectId: ctx.project.id },
      // Soonest first, and PAUSED rows sink to the bottom rather than
      // disappearing: `nextRunAt` is null when paused, and a template that
      // cannot be seen to be paused is one somebody will re-create by hand.
      orderBy: [{ nextRunAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }],
      select: {
        id: true,
        title: true,
        description: true,
        priority: true,
        repeat: true,
        anchorAt: true,
        nextRunAt: true,
        lastSpawnedAt: true,
        tzOffsetMinutes: true,
        createdById: true,
        assigneeId: true,
        assignee: { select: { id: true, name: true } },
        createdBy: { select: { name: true } },
        labels: { select: { id: true, name: true, color: true } },
      },
    }),
    prisma.label.findMany({
      where: { projectId: ctx.project.id },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true, color: true },
    }),
    prisma.membership.findMany({
      where: { organizationId: ctx.org.id },
      orderBy: [{ user: { name: 'asc' } }, { id: 'asc' }],
      select: { user: { select: { id: true, name: true } } },
    }),
  ]);

  const members: Member[] = memberships.map((membership) => membership.user);
  const canManageAny = atLeast(ctx.role, Role.ADMIN);
  const noLabels: ReadonlySet<string> = new Set<string>();

  /** Carried on every form so the actions can re-walk to this exact project. */
  const scope = (
    <>
      <input type="hidden" name="orgSlug" value={ctx.org.slug} />
      <input type="hidden" name="projectKey" value={ctx.project.key} />
    </>
  );

  return (
    <>
      <PageBar
        crumbs={[projectCrumb(ctx.org, ctx.project), { label: 'Recurring' }]}
        actions={
          <DialogTriggerButton name="new-recurring" className={PAGE_BAR_ACTION}>
            <IconPlus className="size-3.5" />
            <span>
              New<span className="max-sm:sr-only"> recurring issue</span>
            </span>
          </DialogTriggerButton>
        }
      />

      {templates.length === 0 ? (
        <EmptyState
          icon={<IconRepeat className="size-5" />}
          title="No recurring issues yet"
          description="For work that comes round again. Flone creates the issue on schedule, filled in and assigned."
        >
          <DialogTriggerSolid name="new-recurring">New recurring issue</DialogTriggerSolid>
        </EmptyState>
      ) : (
        <section aria-label="Recurring issues">
          <div
            className={`${ROW} h-9 border-b border-tertiary px-4.5 text-xs text-tertiary max-md:hidden`}
            aria-hidden="true"
          >
            <span>Name</span>
            <span>Next issue</span>
            <span>Repeats</span>
            <span>Assignee</span>
          </div>

          <ul className="flex flex-col">
            {templates.map((template) => {
              // Presentation only. `deleteRecurringTicket` re-derives all of
              // this from the session and the stored row.
              const canDelete = canManageAny || template.createdById === ctx.user.id;
              const paused = template.nextRunAt === null;
              const zone = formatOffset(template.tzOffsetMinutes);
              const next = template.nextRunAt
                ? formatLocal(template.nextRunAt, template.tzOffsetMinutes)
                : null;
              const assignee = template.assignee
                ? template.assignee.id === ctx.user.id
                  ? 'You'
                  : template.assignee.name
                : 'Nobody';

              return (
                <li
                  key={template.id}
                  className={`${ROW} relative min-h-14 border-b border-tertiary px-4.5 py-2 text-sm transition-colors hover:bg-secondary has-[button[aria-haspopup]:focus-visible]:outline-2 has-[button[aria-haspopup]:focus-visible]:-outline-offset-2 has-[button[aria-haspopup]:focus-visible]:outline-focus-ring`}
                >
                  <div className="flex min-w-0 flex-col items-start gap-0.5">
                    {/* The name's `::after` covers the row, so pressing it
                        anywhere opens the editor. */}
                    <DialogTriggerButton
                      name={`edit-${template.id}`}
                      className="max-w-full truncate text-start font-medium text-primary outline-none after:absolute after:inset-0 after:content-['']"
                    >
                      {template.title}
                    </DialogTriggerButton>
                    {/* The columns below `md`, folded into one line. */}
                    <span className="text-xs text-secondary md:hidden">
                      {next ? `${next} (${zone})` : 'Paused'} &middot;{' '}
                      {TICKET_REPEAT_LABEL[template.repeat]} &middot; {assignee}
                    </span>
                    <span className="max-w-full truncate text-xs text-tertiary">
                      {template.labels.length > 0
                        ? `${template.labels.map((label) => label.name).join(', ')} · set by `
                        : 'Set by '}
                      {template.createdById === ctx.user.id ? 'you' : template.createdBy.name}
                      {template.lastSpawnedAt ? (
                        <>
                          {' '}
                          &middot; last created{' '}
                          {formatWhen(template.lastSpawnedAt, template.tzOffsetMinutes)}
                        </>
                      ) : null}
                    </span>
                  </div>

                  {next ? (
                    <span className="flex flex-col max-md:hidden">
                      <span className="truncate text-secondary tabular-nums">{next}</span>
                      <span className="text-xs text-tertiary tabular-nums">{zone}</span>
                    </span>
                  ) : (
                    <span className="flex max-md:hidden">
                      <Badge>Paused</Badge>
                    </span>
                  )}
                  <span className="truncate text-tertiary max-md:hidden">
                    {TICKET_REPEAT_LABEL[template.repeat]}
                  </span>
                  <span className="truncate text-tertiary max-md:hidden">{assignee}</span>

                  {/* Above the name's overlay, or a press here would open the
                      editor instead. */}
                  <div className="relative z-10 has-[details[open]]:z-20">
                    <RowMenu label={`More actions for "${template.title}"`}>
                      <DialogTriggerButton name={`edit-${template.id}`} className={MENU_ITEM_CLASS}>
                        Edit
                      </DialogTriggerButton>
                      <DialogTriggerButton
                        name={`schedule-${template.id}`}
                        className={MENU_ITEM_CLASS}
                      >
                        Change schedule
                      </DialogTriggerButton>
                      {/* Any member may pause or resume: it is the assignee's
                          escape hatch when a template is filling their board,
                          and nothing is lost by it. */}
                      <ActionForm
                        action={setRecurringTicketPaused}
                        className="flex flex-col gap-2"
                        dismissOnSuccess
                        aria-label={`${paused ? 'Resume' : 'Pause'} "${template.title}"`}
                      >
                        {scope}
                        <input type="hidden" name="recurringTicketId" value={template.id} />
                        <input type="hidden" name="paused" value={paused ? 'false' : 'true'} />
                        <button type="submit" className={MENU_ITEM_CLASS}>
                          {paused ? 'Resume' : 'Pause'}
                        </button>
                      </ActionForm>
                      {canDelete ? (
                        <ActionForm
                          action={deleteRecurringTicket}
                          className="flex flex-col gap-2"
                          aria-label={`Delete "${template.title}"`}
                        >
                          {scope}
                          <input type="hidden" name="recurringTicketId" value={template.id} />
                          <button type="submit" className={MENU_DANGER_CLASS}>
                            Delete
                          </button>
                          <p className="text-xs text-pretty text-tertiary">
                            Deleting cannot be undone. Issues it already created stay.
                          </p>
                        </ActionForm>
                      ) : null}
                    </RowMenu>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* "Within a few minutes" is not hedging: the scheduler ticks on an
          interval, so the tick interval is an issue's worst-case lateness.
          Promising the exact minute would be a promise the deployment cannot
          keep. */}
      <PageDialog
        name="new-recurring"
        title="New recurring issue"
        description={`Appears in ${ctx.project.name} within a few minutes of the time you pick, due that day.`}
        className="sm:max-w-xl"
      >
        <ActionForm
          action={createRecurringTicket}
          className="flex flex-col gap-5"
          dismissOnSuccess
          aria-label="New recurring issue"
        >
          {scope}
          <TzOffsetField />

          <Field
            htmlFor="new-recurring-title"
            label="Title"
            hint="The date is added to the end of each issue it creates."
          >
            <Input
              id="new-recurring-title"
              name="title"
              required
              autoFocus
              maxLength={160}
              autoComplete="off"
              placeholder="Weekly release review"
            />
          </Field>

          <Field
            htmlFor="new-recurring-description"
            label={
              <>
                Description <span className="font-normal text-tertiary">(optional)</span>
              </>
            }
          >
            {/* Images paste, drop and attach here too, targeted at the PROJECT:
                a template has no issue, and neither do the issues it has not
                spawned yet. Still an uncontrolled control with a `name`, so
                `ActionForm`'s rehydration is unaffected. */}
            <ImageAttachTextarea
              target={{ projectId: ctx.project.id }}
              id="new-recurring-description"
              name="description"
              rows={5}
              maxLength={10000}
              placeholder={'## Checklist\n- [ ] First step\n- [ ] Second step'}
            />
          </Field>

          <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
            <RunAtField label="First issue" />
            <RepeatSelect idPrefix="new-recurring" value={TicketRepeat.DAILY} />
            <AssigneeSelect
              idPrefix="new-recurring"
              members={members}
              viewerId={ctx.user.id}
              value={ctx.user.id}
            />
            <PrioritySelect idPrefix="new-recurring" value={Priority.NONE} />
          </div>

          <LabelPicker labels={labels} checked={noLabels} />

          <DialogActions>
            <SubmitButton pendingLabel="Creating...">
              Create recurring issue
            </SubmitButton>
          </DialogActions>
        </ActionForm>
      </PageDialog>

      {/* TWO DIALOGS EACH, NOT ONE. Content and schedule are separate submits so
          neither can half-write the other's columns -- see the header comment in
          `actions.ts`. Sharing a dialog, saving one dropped whatever had been
          typed into the other. */}
      {templates.map((template) => (
        <Fragment key={template.id}>
          <PageDialog
            name={`edit-${template.id}`}
            title="Edit recurring issue"
            description="Changes every issue it creates from now on. The ones already created stay as they are."
            className="sm:max-w-xl"
          >
            <ActionForm
              action={updateRecurringTicket}
              className="flex flex-col gap-5"
              dismissOnSuccess
              aria-label={`Edit "${template.title}"`}
            >
              {scope}
              <input type="hidden" name="part" value="CONTENT" />
              <input type="hidden" name="recurringTicketId" value={template.id} />

              <Field htmlFor={`${template.id}-title`} label="Title">
                <Input
                  id={`${template.id}-title`}
                  name="title"
                  required
                  maxLength={160}
                  autoComplete="off"
                  defaultValue={template.title}
                />
              </Field>

              <Field htmlFor={`${template.id}-description`} label="Description">
                <ImageAttachTextarea
                  target={{ projectId: ctx.project.id }}
                  id={`${template.id}-description`}
                  name="description"
                  rows={6}
                  maxLength={10000}
                  defaultValue={template.description ?? ''}
                />
              </Field>

              <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
                <AssigneeSelect
                  idPrefix={template.id}
                  members={members}
                  viewerId={ctx.user.id}
                  value={template.assigneeId ?? ''}
                />
                <PrioritySelect idPrefix={template.id} value={template.priority} />
              </div>

              <LabelPicker
                labels={labels}
                checked={new Set(template.labels.map((label) => label.id))}
              />

              <DialogActions>
                <SubmitButton pendingLabel="Saving...">Save</SubmitButton>
              </DialogActions>
            </ActionForm>
          </PageDialog>

          <PageDialog
            name={`schedule-${template.id}`}
            title="Change schedule"
            description={
              template.nextRunAt
                ? template.title
                : `${template.title}. It stays paused until you resume it.`
            }
            className="sm:max-w-xl"
          >
            <ActionForm
              action={updateRecurringTicket}
              className="flex flex-col gap-5"
              dismissOnSuccess
              aria-label={`Reschedule "${template.title}"`}
            >
              {scope}
              <input type="hidden" name="part" value="SCHEDULE" />
              <input type="hidden" name="recurringTicketId" value={template.id} />
              <TzOffsetField />

              <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
                <RunAtField
                  label="Next issue"
                  initial={(
                    template.nextRunAt ??
                    nextOccurrence(
                      template.anchorAt,
                      template.repeat,
                      new Date(),
                      template.tzOffsetMinutes,
                    )
                  ).toISOString()}
                />
                <RepeatSelect idPrefix={template.id} value={template.repeat} />
              </div>

              <DialogActions>
                <SubmitButton pendingLabel="Saving...">Save schedule</SubmitButton>
              </DialogActions>
            </ActionForm>
          </PageDialog>
        </Fragment>
      ))}
    </>
  );
}
