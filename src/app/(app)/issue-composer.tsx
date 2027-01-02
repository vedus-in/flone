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
 *
 * AN ISSUE CAN BE SENT OFF BEFORE ITS VIDEOS HAVE ARRIVED. Create then closes the
 * dialog, and the draft carries on by itself in the corner of the screen: it waits
 * for its files and files itself, while the next issue is already being written. So
 * there can be several `IssueDraft`s at once, each with its own state, and they
 * outlive the page and the organization they were started in.
 */

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import Link from 'next/link';
import { unstable_rethrow } from 'next/navigation';
import { Priority } from '@prisma/client';
import { X as CloseIcon } from '@untitledui/icons';
import { Button as AriaButton } from 'react-aria-components';

import { Dialog, Modal, ModalOverlay } from '@/components/application/modals/modal';
import { AttachFilesButton, Bar, FileDrop, FileTiles, useFiles } from '@/components/files';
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
import { joinFiles } from '@/lib/attachments';
import { colorClass, PRIORITY_LABEL, PRIORITY_ORDER } from '@/lib/model';
import { COMPOSE_EVENT, type ComposeDetail } from '@/lib/shell-events';
import { cx } from '@/lib/utils/cx';

import type { ShellOrg } from './app-shell';
import { loadComposerOptions, type ComposerOptions } from './composer-actions';
import { createIssue } from './orgs/[orgSlug]/[workspaceSlug]/[projectKey]/issue-actions';

/** Where the last issue was filed, per organization, for a page that has no project. */
const lastProjectKey = (orgId: string) => `flone:last-project:${orgId}`;

const NO_ANSWER =
  'No answer came back, so this issue may already be created. Check your connection and try again: it will not be created twice.';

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

type OptionsByProject = Record<string, ComposerOptions>;

/** What carries over from an issue to the next one when creating several. */
type Seed = { orgId: string; projectId: string; fields: ComposeDetail; labelIds: string[] };

export function IssueComposer({
  org,
  activeProjectId,
}: {
  /** Null on a page that belongs to none, where nothing new can be started. */
  org: ShellOrg | null;
  /** The project the page on screen is inside, if it is inside one. */
  activeProjectId: string | null;
}) {
  // Kept across openings, so a project's pills are there at once the second time
  // while a fresh copy is on its way.
  const [optionsByProject, setOptionsByProject] = useState<OptionsByProject>({});

  // The issue being written is the last one. Those before it were sent off. It is
  // keyed by organization, since another one has other projects: it starts clean.
  const [sentOff, setSentOff] = useState<Array<{ key: string; org: ShellOrg }>>([]);
  const [count, setCount] = useState(0);
  const [seed, setSeed] = useState<Seed | null>(null);
  const current = org ? { key: `${org.id}:${count}`, org } : null;
  useEffect(() => setSeed(null), [org?.id]);

  return (
    <div className="pointer-events-none fixed end-4 bottom-4 z-50 flex max-w-[calc(100vw-2rem)] flex-col items-end gap-2">
      {[...sentOff, ...(current ? [current] : [])].map((draft) => (
        <IssueDraft
          key={draft.key}
          org={draft.org}
          activeProjectId={activeProjectId}
          isCurrent={draft === current}
          seed={draft === current && seed?.orgId === draft.org.id ? seed : null}
          optionsByProject={optionsByProject}
          setOptionsByProject={setOptionsByProject}
          onSentOff={(next) => {
            setSentOff((all) => [...all, draft]);
            setCount((value) => value + 1);
            setSeed(next);
          }}
          onFinished={() => setSentOff((all) => all.filter(({ key }) => key !== draft.key))}
        />
      ))}
    </div>
  );
}

function IssueDraft({
  org,
  activeProjectId,
  isCurrent,
  seed,
  optionsByProject,
  setOptionsByProject,
  onSentOff,
  onFinished,
}: {
  org: ShellOrg;
  activeProjectId: string | null;
  /** The one that opens when a new issue is asked for. */
  isCurrent: boolean;
  /** Opens at once, as the one before it was. */
  seed: Seed | null;
  optionsByProject: OptionsByProject;
  setOptionsByProject: Dispatch<SetStateAction<OptionsByProject>>;
  /** Another draft takes over as the current one, from `next` when there is one. */
  onSentOff: (next: Seed | null) => void;
  /** Nothing is left of this one. */
  onFinished: () => void;
}) {
  const projects = org.workspaces.flatMap((workspace) => workspace.projects);

  const [open, setOpen] = useState(seed !== null);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ message: string; href: string } | null>(null);
  const [, startTransition] = useTransition();
  // From pressing Create until the answer: what was sent stays as it was, so the
  // reset that follows cannot take newer words with it. Not the transition's own
  // pending flag, which lasts until the page has refreshed and would swallow the
  // start of the next title.
  const [saving, setSaving] = useState(false);
  // Sent, and the answer never came. It stays exactly as it was sent until one does,
  // since that may be how it was filed.
  const [unsure, setUnsure] = useState(false);
  const frozen = saving || unsure;
  /** The id the issue will have, the same however often it is sent. */
  const issueId = useRef<string | null>(null);
  // Create was pressed, and it happens as soon as the last file is up.
  const [queued, setQueued] = useState(false);

  const [projectId, setProjectId] = useState(seed?.projectId ?? '');
  const options = optionsByProject[projectId] ?? null;
  const project = projects.find((candidate) => candidate.id === projectId) ?? null;

  // Controlled: React 19 resets a form bound to an action once it settles,
  // regardless of the result, which would discard a rejected title.
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  // Everything else is what was asked for until something else is picked, which
  // is what lets a preset name a state before the project's states have arrived.
  const [fields, setFields] = useState<ComposeDetail>(seed?.fields ?? {});
  const [labelIds, setLabelIds] = useState<string[]>(seed?.labelIds ?? []);
  // Off by default: the common case is one issue, and a dialog that refuses to
  // close is worse than one extra click.
  const [createMore, setCreateMore] = useState(seed !== null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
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
  const files = useFiles({ target: { projectId }, locked: frozen });
  // A file belongs to the project it went to.
  const projectLocked = files.items.length > 0;
  const hasDraft = Boolean(title.trim() || text.trim()) || files.items.length > 0;
  // A draft closed halfway reopens as it was left, whatever the page asks for.
  const draftProject = useRef<string | null>(null);
  draftProject.current = hasDraft ? projectId : null;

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
  }, [setOptionsByProject]);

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
    if (!isCurrent) return;
    const onCompose = (event: Event) => openComposer((event as CustomEvent<ComposeDetail>).detail);
    window.addEventListener(COMPOSE_EVENT, onCompose);
    return () => window.removeEventListener(COMPOSE_EVENT, onCompose);
  }, [isCurrent, openComposer]);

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
    // One that failed says so above the button, and is not left behind in silence.
    if (!title.trim() || !options || saving || files.failed) return;
    if (!files.uploading) {
      create();
      return;
    }
    setError(null);
    setQueued(true);
    setOpen(false);
    if (isCurrent) onSentOff(createMore ? { orgId: org.id, projectId, fields, labelIds } : null);
  }

  useEffect(() => {
    if (!queued || files.uploading) return;
    setQueued(false);
    // One that failed is waiting to be tried again: the corner says so.
    if (!files.failed) create();
  }, [queued, files.uploading, files.failed]);

  function create() {
    issueId.current ??= newIssueId();
    const data = new FormData();
    data.set('id', issueId.current);
    data.set('projectId', projectId);
    data.set('stateId', stateId);
    data.set('title', title.trim());
    data.set('description', joinFiles(text, files.stored));
    data.set('priority', priority);
    data.set('assigneeId', assignee?.id ?? '');
    data.set('boardId', board?.id ?? '');
    data.set('cycleId', cycle?.id ?? '');
    data.set('focus', focus ? '1' : '');
    for (const id of labelIds) data.append('labelIds', id);
    for (const id of files.freshIds) data.append('attachmentIds', id);

    setSaving(true);
    startTransition(async () => {
      const result = await createIssue(null, data).catch((e: unknown) => {
        // A redirect travels as a throw. Anything else is the request itself
        // failing, which must not cost an issue whose videos are already up.
        unstable_rethrow(e);
        return null;
      });
      setSaving(false);
      setUnsure(result === null);
      if (!result?.ok) {
        setError(result?.error ?? null);
        // Closed in the meantime, it would look like the issue was filed. One that
        // was sent off says it in the corner, not over whatever is open by now.
        if (isCurrent) setOpen(true);
        return;
      }
      rememberProject(org.id, projectId);
      issueId.current = null;
      setTitle('');
      setText('');
      files.reset();
      setError(null);
      if (result.message && result.href) setCreated({ message: result.message, href: result.href });
      // Creating several keeps the pills as they are: a run of issues usually
      // shares them, and re-picking each time is the slow part.
      if (createMore) titleRef.current?.focus();
      else setOpen(false);
    });
  }

  // Sent off, and all of it is done with: filed and announced, or emptied by hand.
  const finished = !isCurrent && !open && !queued && !saving && !created && !hasDraft;
  useEffect(() => {
    if (finished) onFinished();
  }, [finished, onFinished]);

  /** Sent off, and neither on its way nor filed: it needs its author. */
  const stuck = !isCurrent && !open && !queued && !saving && !created && hasDraft;
  const problem = (unsure ? NO_ANSWER : error) ?? files.error;
  const reason = problem ?? 'It was closed before it was created.';
  const outcome = unsure ? 'Not confirmed' : 'Not created';

  function discardDraft() {
    const question = unsure
      ? 'Discard this draft? If the issue was created, it stays.'
      : 'Discard this issue and its files? This cannot be undone.';
    if (!window.confirm(question)) return;
    files.clear();
    setUnsure(false);
    setTitle('');
    setText('');
  }

  return (
    <>
      <ModalOverlay isOpen={open} onOpenChange={setOpen}>
        <Modal className="w-full sm:max-w-[45rem]">
          <Dialog aria-labelledby={headingId} className="gap-0 rounded-[inherit] p-0">
            <FileDrop onFiles={files.add} disabled={frozen}>
              <div className="flex items-center gap-1.5 px-4 pt-3.5 pb-1 pe-12">
                <Pill
                  label="Project"
                  value={projectId}
                  onChange={changeProject}
                  disabled={projectLocked || frozen}
                  title={projectLocked ? 'The attached files already belong to this project' : undefined}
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
                  readOnly={frozen}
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
                  rows={3}
                  maxLength={2000}
                  readOnly={frozen}
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                      event.preventDefault();
                      submit();
                    }
                  }}
                  aria-label="Description"
                  placeholder="Add description…"
                  className="min-h-16 w-full resize-none border-0 bg-transparent p-0 text-md text-secondary field-sizing-content placeholder:text-quaternary focus:outline-none"
                />
              </div>

              <FileTiles files={files} className="px-4 pt-3" />

              <fieldset disabled={frozen} className="contents">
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

              {problem ? (
                <div className="px-4 pb-3">
                  <FormError>{problem}</FormError>
                </div>
              ) : null}

              {/* Always in sight, however many files there are above it. */}
              <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-secondary_alt rounded-b-xl bg-elevated px-4 py-3">
                <span className="flex min-w-0 items-center">
                  <AttachFilesButton files={files} />
                </span>
                <div className="ms-auto flex items-center gap-3">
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
                    disabled={saving || !options || title.trim().length === 0}
                    className="h-8 rounded-md bg-brand-solid px-3 text-sm font-medium text-white shadow-xs ring-1 ring-white/10 ring-inset transition-colors outline-focus-ring hover:bg-brand-solid_hover focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50"
                  >
                    {saving
                      ? 'Creating…'
                      : unsure
                        ? 'Try again'
                        : files.uploading
                          ? 'Create when uploaded'
                          : 'Create issue'}
                  </button>
                </div>
              </div>
            </FileDrop>
          </Dialog>
        </Modal>
      </ModalOverlay>

      {/* Always in the page, so a screen reader hears what lands in it. */}
      <span role="status" className="visually-hidden">
        {queued
          ? 'The issue will be created when its files are uploaded.'
          : stuck
            ? `${outcome}: ${title}. ${reason}`
            : created?.message}
      </span>

      {queued || (saving && !open && !isCurrent) ? (
        <div className={cx(TOAST, 'flex w-72 flex-col gap-1.5 px-3.5 py-2.5')}>
          <span className="flex justify-between gap-3">
            {queued
              ? `Uploading ${Math.min(files.done + 1, files.items.length)} of ${files.items.length}`
              : 'Creating the issue…'}
            {queued ? <span className="text-tertiary tabular-nums">{files.percent}%</span> : null}
          </span>
          <span className="flex justify-between gap-3 text-xs text-tertiary">
            <span className="truncate" title={title}>
              Keep this tab open
            </span>
            {queued ? (
              <button
                type="button"
                onClick={() => {
                  setQueued(false);
                  setOpen(true);
                }}
                className={TOAST_LINK}
              >
                Edit
              </button>
            ) : null}
          </span>
          <Bar percent={queued ? files.percent : 100} label={`Uploading the files of ${title}`} />
        </div>
      ) : null}

      {stuck ? (
        <div className={cx(TOAST, 'flex w-72 flex-col gap-1 py-2.5 ps-3.5 pe-1.5')}>
          <span className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate">{outcome}: {title || 'no title'}</span>
            <button type="button" onClick={() => setOpen(true)} className={TOAST_LINK}>
              Review
            </button>
            <button type="button" aria-label="Discard" onClick={discardDraft} className={TOAST_CLOSE}>
              <IconClose className="size-3.5" />
            </button>
          </span>
          <span className="pe-2 text-xs text-tertiary">{reason}</span>
        </div>
      ) : null}

      {created ? (
        <div className={cx(TOAST, 'flex h-10 items-center gap-3 ps-3.5 pe-1.5')}>
          <span className="truncate">{created.message}</span>
          <Link href={created.href} onClick={() => setCreated(null)} className={TOAST_LINK}>
            Open
          </Link>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => setCreated(null)}
            className={TOAST_CLOSE}
          >
            <IconClose className="size-3.5" />
          </button>
        </div>
      ) : null}
    </>
  );
}

const TOAST =
  'pointer-events-auto max-w-full rounded-lg border border-secondary_alt bg-elevated text-sm text-primary shadow-lg duration-150 ease-out animate-in fade-in slide-in-from-bottom-2';

const TOAST_LINK =
  'shrink-0 cursor-pointer font-medium text-brand-secondary no-underline outline-focus-ring hover:underline focus-visible:outline-2';

const TOAST_CLOSE =
  'grid size-7 shrink-0 cursor-pointer place-items-center rounded-md text-tertiary transition-colors outline-focus-ring hover:bg-elevated_hover hover:text-primary focus-visible:outline-2';

/** Shaped like the ids the database makes up. `randomUUID` does not exist over plain http. */
function newIssueId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return `c${Array.from(bytes, (byte) => (byte % 36).toString(36)).join('')}`;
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
