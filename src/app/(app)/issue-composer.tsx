'use client';

/**
 * The compose dialog: one, mounted by the app shell, over every page.
 *
 * Title and description are the whole point, so they are borderless and large;
 * the metadata sits under them as pills. Escape and the backdrop close it --
 * react-aria's Modal owns the focus trap and the scroll lock.
 *
 * WHERE THE ISSUE GOES IS A FIELD LIKE ANY OTHER. The project is the first pill,
 * so an issue can be written from any page into any project. It opens on the
 * project the page belongs to, or else the last one used, and everything a
 * project owns -- its states, boards, cycles, labels, people -- is fetched when
 * it is picked. The title can be typed while that is on its way.
 *
 * The pills wear native `<select>`s deliberately. These are short enumerations,
 * and a real select brings its own keyboard handling, typeahead and -- the
 * reason that actually matters -- the OS picker on a phone. A custom listbox
 * would be more markup for less behaviour.
 *
 * Every id offered here is re-vetted server-side by `createIssue`; this list
 * decides only what to OFFER.
 */

import { useCallback, useEffect, useId, useRef, useState, useTransition, type ReactNode } from 'react';
import Link from 'next/link';
import { Priority } from '@prisma/client';
import { X as CloseIcon } from '@untitledui/icons';
import { Button as AriaButton } from 'react-aria-components';

import { Dialog, Modal, ModalOverlay } from '@/components/application/modals/modal';
import { AttachImageButton, useImageAttach } from '@/components/image-attach';
import { Assignee, PriorityIcon, StateIcon } from '@/components/issue-row';
import {
  IconBoard,
  IconCheck,
  IconChevronRight,
  IconClose,
  IconCycle,
  IconStar,
  IconStarFilled,
} from '@/components/icons';
import { ProjectGlyph } from '@/components/page-bar';
import { FormError } from '@/components/ui';
import { colorClass, PRIORITY_LABEL, PRIORITY_ORDER } from '@/lib/model';
import type { ActionResult } from '@/lib/result';
import { COMPOSE_EVENT, type ComposeDetail } from '@/lib/shell-events';
import { cx } from '@/lib/utils/cx';

import type { ShellOrg } from './app-shell';
import { loadComposerOptions, type ComposerOptions } from './composer-actions';
import { createIssue } from './orgs/[orgSlug]/[workspaceSlug]/[projectKey]/issue-actions';

/** Where the last issue was filed, per organization, for a page that has no project. */
const lastProjectKey = (orgId: string) => `flone:last-project:${orgId}`;

/** A file already uploaded into the description belongs to the project it went to. */
const UPLOADED = '/api/attachments/';

/** The state a preset asks for, or the project's usual starting state. */
function startingState(options: ComposerOptions, preset: ComposeDetail): string {
  const exact = options.states.find((state) => state.id === preset.stateId);
  const typed = options.states.find((state) => state.type === preset.stateType);
  return (exact ?? typed)?.id ?? options.defaultStateId;
}

const PILL =
  'inline-flex h-7 max-w-full min-w-0 items-center rounded-md border border-primary text-xs font-medium text-secondary transition-colors hover:bg-tertiary';

function Pill({
  label,
  value,
  onChange,
  children,
  glyph,
  disabled = false,
  title,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
  glyph?: ReactNode;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cx(
        PILL,
        'gap-1.5 ps-2 has-[select:disabled]:opacity-60 has-[select:focus-visible]:outline-2 has-[select:focus-visible]:outline-offset-1 has-[select:focus-visible]:outline-focus-ring',
      )}
    >
      {glyph}
      <select
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        // Sized to the chosen option rather than the longest one, and padded on
        // the inside so the whole pill opens the list.
        className="h-full min-w-0 cursor-pointer appearance-none truncate bg-transparent pe-2 text-xs font-medium text-secondary field-sizing-content outline-none disabled:cursor-default"
      >
        {children}
      </select>
    </span>
  );
}

export function IssueComposer({
  org,
  activeProjectId,
}: {
  org: ShellOrg;
  /** The project the page on screen is inside, if it is inside one. */
  activeProjectId: string | null;
}) {
  const projects = org.workspaces.flatMap((workspace) => workspace.projects);

  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ message: string; href: string } | null>(null);
  const [, startTransition] = useTransition();
  // From pressing Create until the answer: what was sent stays as it was, so the
  // reset that follows cannot take newer words with it. Not the transition's own
  // pending flag, which lasts until the page has refreshed and would swallow the
  // start of the next title.
  const [saving, setSaving] = useState(false);

  const [projectId, setProjectId] = useState('');
  // Kept across openings, so a project's pills are there at once the second time
  // while a fresh copy is on its way.
  const [optionsByProject, setOptionsByProject] = useState<Record<string, ComposerOptions>>({});
  const options = optionsByProject[projectId] ?? null;
  const project = projects.find((candidate) => candidate.id === projectId) ?? null;

  // Controlled: React 19 resets a form bound to an action once it settles,
  // regardless of the result, which would discard a rejected title.
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  // Everything else is what was asked for until something else is picked, which
  // is what lets a preset name a state before the project's states have arrived.
  const [fields, setFields] = useState<ComposeDetail>({});
  const [labelIds, setLabelIds] = useState<string[]>([]);
  // Off by default: the common case is one issue, and a dialog that refuses to
  // close is worse than one extra click.
  const [createMore, setCreateMore] = useState(false);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const headingId = useId();

  const set = (patch: ComposeDetail) => setFields((current) => ({ ...current, ...patch }));

  // Read through the options rather than from `fields` alone, so an id the
  // project does not have -- a filter's person who cannot see it, a board since
  // deleted -- is shown and sent as "none" instead of refused by the server.
  const stateId = options ? startingState(options, fields) : '';
  const state = options?.states.find((candidate) => candidate.id === stateId) ?? null;
  const assignee = options?.members.find((member) => member.id === fields.assigneeId) ?? null;
  const board = options?.boards.find((candidate) => candidate.id === fields.boardId) ?? null;
  const cycle = options?.cycles.find((candidate) => candidate.id === fields.cycleId) ?? null;
  const priority = fields.priority ?? Priority.NONE;
  const focus = fields.focus ?? false;

  // Targeted at the PROJECT: there is no issue yet, which is the whole reason
  // `Attachment.ticketId` is nullable. Creating the issue hands them over to it. An
  // abandoned dialog leaves its files in storage, where the Account page lists them.
  const attach = useImageAttach({
    target: { projectId },
    value: description,
    onValueChange: setDescription,
    textareaRef: descriptionRef,
    locked: saving,
  });
  const projectLocked = attach.uploading || description.includes(UPLOADED);
  // A draft closed halfway reopens as it was left, whatever the page asks for.
  const draftProject = useRef<string | null>(null);
  draftProject.current =
    title.trim() || description.trim() || attach.uploading ? projectId : null;

  const latestLoad = useRef(0);
  const loadOptions = useCallback((id: string) => {
    const load = (latestLoad.current += 1);
    // Only the last project asked for is on screen to be complained about.
    const refuse = (message: string | null) => {
      if (load === latestLoad.current) setError(message);
    };
    void loadComposerOptions(id).then(
      (loaded) => {
        if (loaded.options) {
          const fresh = loaded.options;
          setOptionsByProject((current) => ({ ...current, [id]: fresh }));
        } else refuse(loaded.error);
      },
      () => refuse('Could not load this project. Check your connection and try again.'),
    );
  }, []);

  const openComposer = useCallback(
    (preset: ComposeDetail) => {
      const known = org.workspaces.flatMap((workspace) => workspace.projects);
      if (known.length === 0) return;
      const draft = known.find((candidate) => candidate.id === draftProject.current);
      const target = [preset.projectId, activeProjectId, readLastProject(org.id)]
        .map((id) => known.find((candidate) => candidate.id === id))
        .find((candidate) => candidate !== undefined);

      const id = (draft ?? target ?? known[0]).id;
      setProjectId(id);
      if (!draft) {
        setFields(preset);
        setLabelIds([]);
      }
      setError(null);
      setCreated(null);
      setOpen(true);
      loadOptions(id);
    },
    [activeProjectId, loadOptions, org],
  );

  useEffect(() => {
    const onCompose = (event: Event) => openComposer((event as CustomEvent<ComposeDetail>).detail);
    window.addEventListener(COMPOSE_EVENT, onCompose);
    return () => window.removeEventListener(COMPOSE_EVENT, onCompose);
  }, [openComposer]);

  // The confirmation is a courtesy, not a message to be dismissed.
  useEffect(() => {
    if (!created) return;
    const timer = window.setTimeout(() => setCreated(null), 6000);
    return () => window.clearTimeout(timer);
  }, [created]);

  function changeProject(id: string) {
    // The kind of status carries over; everything the old project owned cannot.
    set({ stateId: undefined, stateType: state?.type ?? fields.stateType, boardId: undefined, cycleId: undefined });
    setLabelIds([]);
    setError(null);
    setProjectId(id);
    loadOptions(id);
  }

  function submit() {
    const value = title.trim();
    if (!value || !options || saving || attach.uploading) return;

    const data = new FormData();
    data.set('projectId', projectId);
    data.set('stateId', stateId);
    data.set('title', value);
    data.set('description', description.trim());
    data.set('priority', priority);
    data.set('assigneeId', assignee?.id ?? '');
    data.set('boardId', board?.id ?? '');
    data.set('cycleId', cycle?.id ?? '');
    data.set('focus', focus ? '1' : '');
    for (const id of labelIds) data.append('labelIds', id);
    for (const id of attach.uploadedIds.current) {
      if (description.includes(id)) data.append('attachmentIds', id);
    }

    setSaving(true);
    startTransition(async () => {
      let result: ActionResult;
      try {
        result = await createIssue(null, data);
      } finally {
        setSaving(false);
      }
      if (!result.ok) {
        setError(result.error);
        // Closed in the meantime, it would look like the issue was filed.
        setOpen(true);
        return;
      }
      rememberProject(org.id, projectId);
      setTitle('');
      setDescription('');
      attach.uploadedIds.current = [];
      setError(null);
      if (result.message && result.href) setCreated({ message: result.message, href: result.href });
      // Creating several keeps the pills as they are: a run of issues usually
      // shares them, and re-picking each time is the slow part.
      if (createMore) titleRef.current?.focus();
      else setOpen(false);
    });
  }

  return (
    <>
      <ModalOverlay isOpen={open} onOpenChange={setOpen}>
        <Modal className="w-full sm:max-w-[45rem]">
          <Dialog aria-labelledby={headingId} className="gap-0 p-0">
            <div className="flex items-center gap-1.5 px-4 pt-3.5 pb-1 pe-12">
              <Pill
                label="Project"
                value={projectId}
                onChange={changeProject}
                disabled={projectLocked || saving}
                title={projectLocked ? 'The attached file already belongs to this project' : undefined}
                glyph={project ? <ProjectGlyph projectKey={project.key} className="size-3" /> : null}
              >
                {org.workspaces.map((workspace) =>
                  workspace.projects.length === 0 ? null : (
                    <optgroup key={workspace.id} label={workspace.name}>
                      {workspace.projects.map((candidate) => (
                        <option key={candidate.id} value={candidate.id}>
                          {candidate.name}
                        </option>
                      ))}
                    </optgroup>
                  ),
                )}
              </Pill>
              <IconChevronRight className="size-3 shrink-0 text-quaternary" />
              <span id={headingId} className="shrink-0 text-sm text-secondary">
                New issue
              </span>
            </div>
            <AriaButton
              aria-label="Close"
              onPress={() => setOpen(false)}
              className="absolute top-3 right-3 grid size-7 cursor-pointer place-items-center rounded-md text-tertiary outline-focus-ring transition-colors hover:bg-tertiary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <CloseIcon className="size-4" />
            </AriaButton>

            <div className="flex flex-col gap-2 px-4 pt-3">
              {/* `field-sizing-content` grows both fields with their text, so a
                  long title never hides behind a scrollbar. */}
              <textarea
                ref={titleRef}
                autoFocus
                rows={1}
                maxLength={200}
                readOnly={saving}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    submit();
                  }
                }}
                aria-label="Issue title"
                placeholder="Issue title"
                className="w-full resize-none border-0 bg-transparent p-0 text-lg font-semibold text-primary field-sizing-content placeholder:text-quaternary focus:outline-none"
              />
              <textarea
                ref={descriptionRef}
                rows={3}
                maxLength={2000}
                readOnly={saving}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                    event.preventDefault();
                    submit();
                  }
                }}
                {...attach.textareaProps}
                aria-label="Description"
                placeholder="Add description…"
                className="min-h-16 w-full resize-none border-0 bg-transparent p-0 text-md text-secondary field-sizing-content placeholder:text-quaternary focus:outline-none"
              />
            </div>

            <fieldset disabled={saving} className="contents">
              <div className="flex flex-wrap items-center gap-1.5 px-4 pt-4 pb-3">
                <Pill
                  label="Status"
                  value={stateId}
                  onChange={(id) => set({ stateId: id })}
                  disabled={!options}
                  glyph={state ? <StateIcon type={state.type} color={state.color} /> : null}
                >
                  {options ? null : <option value="">Status</option>}
                  {options?.states.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.name}
                    </option>
                  ))}
                </Pill>

                <Pill
                  label="Priority"
                  value={priority}
                  onChange={(value) => set({ priority: value as Priority })}
                  glyph={<PriorityIcon priority={priority} />}
                >
                  {PRIORITY_ORDER.map((value) => (
                    <option key={value} value={value}>
                      {PRIORITY_LABEL[value]}
                    </option>
                  ))}
                </Pill>

                <Pill
                  label="Assignee"
                  value={assignee?.id ?? ''}
                  onChange={(id) => set({ assigneeId: id })}
                  disabled={!options}
                  glyph={
                    <span aria-hidden="true" className="flex">
                      <Assignee name={assignee?.name ?? null} />
                    </span>
                  }
                >
                  <option value="">Unassigned</option>
                  {options?.members.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </Pill>

                {options && options.boards.length > 0 ? (
                  <Pill
                    label="Board"
                    value={board?.id ?? ''}
                    onChange={(id) => set({ boardId: id })}
                    glyph={
                      <IconBoard
                        className={cx('size-3.5', board ? colorClass(board.color).text : 'text-tertiary')}
                      />
                    }
                  >
                    <option value="">No board</option>
                    {options.boards.map((candidate) => (
                      <option key={candidate.id} value={candidate.id}>
                        {candidate.name}
                      </option>
                    ))}
                  </Pill>
                ) : null}

                {options && options.cycles.length > 0 ? (
                  <Pill
                    label="Cycle"
                    value={cycle?.id ?? ''}
                    onChange={(id) => set({ cycleId: id })}
                    glyph={<IconCycle className="size-3.5 text-tertiary" />}
                  >
                    <option value="">No cycle</option>
                    {options.cycles.map((candidate) => (
                      <option key={candidate.id} value={candidate.id}>
                        {candidate.name
                          ? `Cycle ${candidate.number}: ${candidate.name}`
                          : `Cycle ${candidate.number}`}
                      </option>
                    ))}
                  </Pill>
                ) : null}

                <button
                  type="button"
                  aria-pressed={focus}
                  onClick={() => set({ focus: !focus })}
                  title="Also add it to your Focus"
                  className={cx(PILL, 'gap-1.5 px-2 outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-1')}
                >
                  {focus ? (
                    <IconStarFilled className="size-3.5 text-status-warning" />
                  ) : (
                    <IconStar className="size-3.5 text-tertiary" />
                  )}
                  Focus
                </button>
              </div>

              {options && options.labels.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5 px-4 pb-3">
                  {options.labels.map((label) => {
                    const on = labelIds.includes(label.id);
                    return (
                      <button
                        key={label.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() =>
                          setLabelIds((current) =>
                            on ? current.filter((id) => id !== label.id) : [...current, label.id],
                          )
                        }
                        className={cx(
                          'flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-1',
                          on
                            ? 'border-brand bg-brand-secondary text-primary'
                            : 'border-primary text-tertiary hover:bg-tertiary hover:text-secondary',
                        )}
                      >
                        {/* One slot for both, so selecting a label never moves its neighbours. */}
                        <span aria-hidden="true" className="grid size-3 shrink-0 place-items-center">
                          {on ? (
                            <IconCheck className={cx('size-3', colorClass(label.color).text)} />
                          ) : (
                            <span className={cx('size-2 rounded-full', colorClass(label.color).dot)} />
                          )}
                        </span>
                        {label.name}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </fieldset>

            {error ?? attach.error ? (
              <div className="px-4 pb-3">
                <FormError>{error ?? attach.error}</FormError>
              </div>
            ) : null}

            <div className="flex items-center justify-between gap-3 border-t border-secondary_alt px-4 py-3">
              <AttachImageButton attach={attach} />
              <div className="flex items-center gap-3">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-tertiary">
                  <input
                    type="checkbox"
                    checked={createMore}
                    onChange={(event) => setCreateMore(event.target.checked)}
                    className="size-3.5"
                  />
                  Create more
                </label>
                <button
                  type="button"
                  onClick={submit}
                  // Creating mid-upload would store the `![uploading ...]`
                  // placeholder as the description.
                  disabled={saving || !options || attach.uploading || title.trim().length === 0}
                  className="h-8 rounded-md bg-brand-solid px-3 text-sm font-medium text-white shadow-xs ring-1 ring-white/10 ring-inset transition-colors outline-focus-ring hover:bg-brand-solid_hover focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50"
                >
                  {saving ? 'Creating…' : 'Create issue'}
                </button>
              </div>
            </div>
          </Dialog>
        </Modal>
      </ModalOverlay>

      {/* Always in the page, so a screen reader hears what lands in it. */}
      <div role="status" className="pointer-events-none fixed end-4 bottom-4 z-50 max-w-[calc(100vw-2rem)]">
        {created ? (
          <div className="pointer-events-auto flex h-10 items-center gap-3 rounded-lg border border-secondary_alt bg-elevated ps-3.5 pe-1.5 text-sm text-primary shadow-lg duration-150 ease-out animate-in fade-in slide-in-from-bottom-2">
            <span className="truncate">{created.message}</span>
            <Link
              href={created.href}
              onClick={() => setCreated(null)}
              className="font-medium text-brand-secondary no-underline outline-focus-ring hover:underline focus-visible:outline-2"
            >
              Open
            </Link>
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => setCreated(null)}
              className="grid size-7 place-items-center rounded-md text-tertiary transition-colors outline-focus-ring hover:bg-elevated_hover hover:text-primary focus-visible:outline-2"
            >
              <IconClose className="size-3.5" />
            </button>
          </div>
        ) : null}
      </div>
    </>
  );
}

/* Storage can be switched off entirely, and then touching it throws. Forgetting
   the last project costs one extra pick, so neither of these is worth a message. */

function readLastProject(orgId: string): string | null {
  try {
    return window.localStorage.getItem(lastProjectKey(orgId));
  } catch {
    return null;
  }
}

function rememberProject(orgId: string, projectId: string): void {
  try {
    window.localStorage.setItem(lastProjectKey(orgId), projectId);
  } catch {
    // Nothing to recover: see above.
  }
}
