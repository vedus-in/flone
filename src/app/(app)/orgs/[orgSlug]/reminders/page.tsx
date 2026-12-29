import type { Metadata } from 'next';
import { ReminderChannel, ReminderRepeat, Role } from '@prisma/client';

import { IconBell, IconPlus } from '@/components/icons';
import { PAGE_BAR_ACTION, PageBar } from '@/components/page-bar';
import {
  DialogActions,
  DialogTriggerButton,
  DialogTriggerSolid,
  PageDialog,
} from '@/components/page-dialog';
import { MENU_DANGER_CLASS, MenuNote, RowMenu, SettingsSelect } from '@/components/settings-ui';
import { EmptyState, Field, Input, Label, SubmitButton } from '@/components/ui';
import { atLeast, loadPage, requireOrgBySlug, visibleProject } from '@/lib/authz';
import { prisma } from '@/lib/db';
import {
  CHANNEL_CALLS,
  CHANNEL_EMAILS,
  CHANNEL_LABEL,
  REPEAT_LABEL,
  formatLocal,
  formatOffset,
  formatWhen,
} from '@/lib/reminder-math';
import { ActionForm } from '../../../action-form';
import { createReminder, deleteReminder } from './actions';
import { RunAtField } from './run-at-field';
import { TzOffsetField } from './tz-offset-field';

export const metadata: Metadata = {
  title: 'Reminders',
};

/**
 * Scheduled email reminders for one organization.
 *
 * ONE PAGE, NOT TWO. Scope is a field on the form rather than a second route
 * under each project, so "what have we got scheduled?" has a single answer and
 * the project-scoped and organization-scoped cases share every line of UI. The
 * page sits at organization level for the same reason the challenges board does:
 * a reminder may name any project in the organization, or none.
 *
 * Every member sees every reminder in the organization -- the same rule as the
 * member roster (SPEC 3: read everything in the org). Only the delete button is
 * conditional, and the action re-checks it.
 *
 * Times are rendered from each row's own stored offset, so the page reads
 * identically on the server, in the browser hydrating it, and in the email the
 * cron sends hours later from another continent.
 */

/** One grid for the header and every row, so the columns cannot drift apart. */
const ROW =
  'grid grid-cols-[minmax(0,1fr)_1.75rem] items-center gap-x-4 md:grid-cols-[minmax(0,1fr)_9rem_6rem_7.5rem_8rem_1.75rem]';

/**
 * The scope selector's organization-wide option. Spelled out here rather than
 * imported: every export of a `'use server'` module has to be an async function,
 * so `actions.ts` cannot share a constant. A mismatch is not silent -- the value
 * would fail the action's `ORG | cuid` union and the form would say so.
 */
const ORG_SCOPE = 'ORG';

const REPEAT_ORDER: ReminderRepeat[] = [
  ReminderRepeat.ONCE,
  ReminderRepeat.DAILY,
  ReminderRepeat.WEEKLY,
];

const CHANNEL_ORDER: ReminderChannel[] = [
  ReminderChannel.EMAIL,
  ReminderChannel.CALL,
  ReminderChannel.BOTH,
];

export default async function RemindersPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const ctx = await loadPage(() => requireOrgBySlug(orgSlug));

  const [reminders, projects, members] = await Promise.all([
    prisma.reminder.findMany({
      // A reminder scoped to a project renders that project's name and key, so
      // the list is filtered by the same predicate the rest of the app uses.
      // Org-wide reminders carry no project and are simply not narrowed.
      where: {
        organizationId: ctx.org.id,
        OR: [{ projectId: null }, { project: visibleProject(ctx.user.id) }],
      },
      // Soonest first; the ones that have finished sending sink to the bottom
      // rather than disappearing, so a one-time reminder can be seen to have run.
      orderBy: [{ nextRunAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }],
      select: {
        id: true,
        title: true,
        repeat: true,
        channel: true,
        nextRunAt: true,
        lastSentAt: true,
        tzOffsetMinutes: true,
        createdById: true,
        project: { select: { name: true, key: true } },
        // `phoneVerified` only -- never the number itself. Every member can
        // read this page, and a roster of colleagues' phone numbers is not
        // something scheduling a reminder should hand out.
        recipient: {
          select: { id: true, name: true, emailVerified: true, phoneVerified: true },
        },
        createdBy: { select: { name: true } },
      },
    }),
    prisma.project.findMany({
      where: visibleProject(ctx.user.id, { organizationId: ctx.org.id }),
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true, key: true },
    }),
    prisma.membership.findMany({
      where: { organizationId: ctx.org.id },
      orderBy: [{ user: { name: 'asc' } }, { id: 'asc' }],
      select: { user: { select: { id: true, name: true } } },
    }),
  ]);

  const canManageAny = atLeast(ctx.role, Role.ADMIN);

  return (
    <>
      <PageBar
        crumbs={[{ label: 'Reminders', icon: <IconBell className="size-3.5 text-tertiary" /> }]}
        actions={
          <DialogTriggerButton name="new-reminder" className={PAGE_BAR_ACTION}>
            <IconPlus className="size-3.5" />
            New reminder
          </DialogTriggerButton>
        }
      />

      {reminders.length === 0 ? (
        <EmptyState
          icon={<IconBell className="size-5" />}
          title="No reminders yet"
          description="Schedule an email or a phone call for yourself or a teammate, once or on repeat."
        >
          <DialogTriggerSolid name="new-reminder">New reminder</DialogTriggerSolid>
        </EmptyState>
      ) : (
        <section aria-label="Reminders">
          <div
            className={`${ROW} h-9 border-b border-tertiary px-4.5 text-xs text-tertiary max-md:hidden`}
            aria-hidden="true"
          >
            <span>Reminder</span>
            <span>Next</span>
            <span>Repeats</span>
            <span>How</span>
            <span>To</span>
          </div>

          <ul className="flex flex-col">
            {reminders.map((reminder) => {
              // Presentation only. `deleteReminder` re-derives every part of
              // this from the session and the stored row.
              const canDelete =
                canManageAny ||
                reminder.createdById === ctx.user.id ||
                reminder.recipient.id === ctx.user.id;
              const isSelf = reminder.recipient.id === ctx.user.id;
              const recipient = isSelf ? 'You' : reminder.recipient.name;
              const zone = formatOffset(reminder.tzOffsetMinutes);
              const next = reminder.nextRunAt
                ? formatLocal(reminder.nextRunAt, reminder.tzOffsetMinutes)
                : 'Sent';

              // What this row will ACTUALLY do, which is not the same as what
              // it was set to. A channel whose destination has never been
              // confirmed is claimed, advanced and delivered nowhere -- the
              // feature's one silent failure, and the reason each of these gets
              // a sentence rather than being left to look fine.
              const needsEmail = CHANNEL_EMAILS[reminder.channel];
              const needsCall = CHANNEL_CALLS[reminder.channel];
              const noEmail = needsEmail && !reminder.recipient.emailVerified;
              const noPhone = needsCall && !reminder.recipient.phoneVerified;
              const who = isSelf ? 'Your' : 'Their';
              // Both missing is one sentence, not two stacked warnings that say
              // the same thing about the same person.
              const undeliverable =
                noEmail && noPhone
                  ? `${who} email address and phone number are both unconfirmed, so nothing will be delivered.`
                  : noEmail
                    ? `${who} email address is not confirmed yet, so ${reminder.channel === ReminderChannel.BOTH ? 'no email will be sent' : 'nothing will be delivered'}.`
                    : noPhone
                      ? `${who} phone number is not confirmed yet, so ${reminder.channel === ReminderChannel.BOTH ? 'no call will be placed' : 'nothing will be delivered'}.`
                      : null;

              return (
                <li
                  key={reminder.id}
                  className={`${ROW} min-h-14 border-b border-tertiary px-4.5 py-2 text-sm transition-colors hover:bg-secondary`}
                >
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate font-medium text-primary" title={reminder.title}>
                      {reminder.title}
                    </span>
                    {/* The columns below `md`, folded into one line. */}
                    <span className="text-xs text-secondary md:hidden">
                      {next}
                      {reminder.nextRunAt ? ` (${zone})` : null} &middot; {REPEAT_LABEL[reminder.repeat]} &middot;{' '}
                      {CHANNEL_LABEL[reminder.channel]} &middot; {recipient}
                    </span>
                    <span className="truncate text-xs text-tertiary">
                      {reminder.project ? reminder.project.name : ctx.org.name} &middot; set by{' '}
                      {reminder.createdById === ctx.user.id ? 'you' : reminder.createdBy.name}
                      {reminder.lastSentAt ? (
                        <>
                          {' '}
                          &middot; last sent{' '}
                          {formatWhen(reminder.lastSentAt, reminder.tzOffsetMinutes)}
                        </>
                      ) : null}
                    </span>
                    {undeliverable ? (
                      <span className="text-xs text-pretty text-error-primary">{undeliverable}</span>
                    ) : null}
                  </div>

                  <span className="flex flex-col max-md:hidden">
                    <span className="truncate text-secondary tabular-nums">{next}</span>
                    {reminder.nextRunAt ? (
                      <span className="text-xs text-tertiary tabular-nums">{zone}</span>
                    ) : null}
                  </span>
                  <span className="truncate text-tertiary max-md:hidden">
                    {REPEAT_LABEL[reminder.repeat]}
                  </span>
                  <span className="truncate text-tertiary max-md:hidden">
                    {CHANNEL_LABEL[reminder.channel]}
                  </span>
                  <span className="truncate text-tertiary max-md:hidden">{recipient}</span>

                  {canDelete ? (
                    <RowMenu label={`More actions for "${reminder.title}"`}>
                      <MenuNote>
                        {reminder.nextRunAt
                          ? 'It will not be sent again. This cannot be undone.'
                          : 'Removes it from this list.'}
                      </MenuNote>
                      <ActionForm
                        action={deleteReminder}
                        className="flex flex-col gap-2"
                        aria-label={`Delete the reminder "${reminder.title}"`}
                      >
                        <input type="hidden" name="orgSlug" value={ctx.org.slug} />
                        <input type="hidden" name="reminderId" value={reminder.id} />
                        <button type="submit" className={MENU_DANGER_CLASS}>
                          Delete reminder
                        </button>
                      </ActionForm>
                    </RowMenu>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* "Within a few minutes" is not hedging: the scheduler ticks on an
          interval, so the tick interval is a reminder's worst-case lateness.
          Promising the exact minute here would be a promise the deployment
          cannot keep. */}
      <PageDialog
        name="new-reminder"
        title="New reminder"
        description="Arrives within a few minutes of the time you pick."
        className="sm:max-w-xl"
      >
        <ActionForm
          action={createReminder}
          className="flex flex-col gap-5"
          dismissOnSuccess
          aria-label="New reminder"
        >
          <input type="hidden" name="orgSlug" value={ctx.org.slug} />
          <TzOffsetField />

          <Field
            htmlFor="reminder-title"
            label="Remind about"
            hint="This is the subject line of the email."
          >
            <Input
              id="reminder-title"
              name="title"
              required
              autoFocus
              maxLength={200}
              autoComplete="off"
              placeholder="Post the release notes"
            />
          </Field>

          <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
            {/* Owns its own label and its own hidden `runAt` input, so it is
                not wrapped in `Field` -- see the note in that module for why
                this one control is allowed to keep React state where every
                other input on the page is native. */}
            <RunAtField />

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="reminder-repeat">Repeats</Label>
              <SettingsSelect
                id="reminder-repeat"
                name="repeat"
                defaultValue={ReminderRepeat.ONCE}
                className="w-full"
              >
                {REPEAT_ORDER.map((repeat) => (
                  <option key={repeat} value={repeat}>
                    {REPEAT_LABEL[repeat]}
                  </option>
                ))}
              </SettingsSelect>
              <span className="text-xs text-tertiary">Anything but Once repeats until you delete it.</span>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="reminder-channel">How</Label>
              <SettingsSelect
                id="reminder-channel"
                name="channel"
                defaultValue={ReminderChannel.EMAIL}
                className="w-full"
              >
                {CHANNEL_ORDER.map((channel) => (
                  <option key={channel} value={channel}>
                    {CHANNEL_LABEL[channel]}
                  </option>
                ))}
              </SettingsSelect>
              <span className="text-xs text-pretty text-tertiary">
                A call needs a confirmed phone number on their account.
              </span>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="reminder-scope">About</Label>
              <SettingsSelect
                id="reminder-scope"
                name="scope"
                defaultValue={ORG_SCOPE}
                className="w-full"
              >
                <option value={ORG_SCOPE}>{ctx.org.name} (everything)</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name} ({project.key})
                  </option>
                ))}
              </SettingsSelect>
              <span className="text-xs text-tertiary">Named in the email.</span>
            </div>
          </div>

          {/*
           * Checkboxes rather than a `<select multiple>`: the native
           * multi-select needs ctrl-click to pick a second name, which is
           * exactly the interaction nobody discovers. Native inputs
           * regardless -- `ActionForm` restores a rejected submit through
           * `form.elements`, which only reaches real form controls.
           */}
          <fieldset className="flex min-w-0 flex-col">
            <legend className="mb-1.5 text-sm font-medium text-secondary">Send to</legend>
            <div className="flex max-h-36 flex-col overflow-y-auto rounded-md border border-primary bg-secondary_subtle p-1">
              {members.map((member) => (
                <label
                  key={member.user.id}
                  className="flex min-h-8 cursor-pointer items-center gap-2.5 rounded px-2 text-sm text-primary transition-colors hover:bg-tertiary"
                >
                  <input
                    name="recipientIds"
                    type="checkbox"
                    value={member.user.id}
                    defaultChecked={member.user.id === ctx.user.id}
                    className="size-4 shrink-0 outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2"
                  />
                  <span className="truncate">
                    {member.user.id === ctx.user.id
                      ? `${member.user.name} (you)`
                      : member.user.name}
                  </span>
                </label>
              ))}
            </div>
            <span className="mt-1.5 text-xs text-tertiary">
              Each person gets their own copy and can delete it.
            </span>
          </fieldset>

          <DialogActions>
            <SubmitButton pendingLabel="Scheduling...">
              Schedule reminder
            </SubmitButton>
          </DialogActions>
        </ActionForm>
      </PageDialog>
    </>
  );
}
