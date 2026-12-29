import type { CSSProperties, ReactNode } from 'react';
import { Priority, WorkflowStateType } from '@prisma/client';

import { Burndown } from '@/components/burndown';
import {
  IconBell,
  IconBoard,
  IconCalendar,
  IconCaret,
  IconChevronDown,
  IconComment,
  IconCompose,
  IconCycle,
  IconDocument,
  IconHome,
  IconIssues,
  IconPlus,
  IconRepeat,
  IconSearch,
  IconTarget,
  IconViews,
  IconWorkspaces,
} from '@/components/icons';
import { Assignee, Chip, CHIP, PriorityIcon, StateIcon } from '@/components/issue-row';
import { PageBar, ProjectGlyph } from '@/components/page-bar';
import { DAY_MS } from '@/lib/cycle-math';
import { colorClass, DEFAULT_STATES } from '@/lib/model';
import { cx } from '@/lib/utils/cx';

import { InView } from './landing-motion';

/**
 * Product mockups for the landing page: four real pages of the app, drawn with
 * the app's own components and tokens, so a restyle of the app restyles these.
 * What a mockup shows must exist in the app, and look like this there.
 *
 * Every export is decorative. The call site hides it from assistive technology
 * and makes it `inert`; the prose around it carries the information. Where the
 * app draws a link, these draw a span, so nothing is prefetched.
 *
 * The markup is always the finished picture. The `lp-*` classes only say what a
 * part does on the way there: see `src/styles/landing.css`.
 */

/** When a part moves, in milliseconds from the start of its scene. */
function at(ms: number): CSSProperties {
  return { '--at': `${ms}ms` } as CSSProperties;
}

/* Dates are counted from today, the way the app would show them, so the
   mockups never age. UTC and a fixed locale, as everywhere in the app. */
const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

function daysFromNow(days: number): Date {
  return new Date(Date.now() + days * DAY_MS);
}

function dateLabel(days: number): string {
  return DATE.format(daysFromNow(days));
}

type StateName = (typeof DEFAULT_STATES)[number]['name'];

function State({ name, className }: { name: StateName; className?: string }) {
  const state = DEFAULT_STATES.find((candidate) => candidate.name === name);
  return state ? <StateIcon type={state.type} color={state.color} className={className} /> : null;
}

/** Two values in one place, the first giving way to the second. */
function Swap({ was, now, ms }: { was: ReactNode; now: ReactNode; ms: number }) {
  return (
    <span className="inline-grid *:col-start-1 *:row-start-1" style={at(ms)}>
      <span className="lp-was">{was}</span>
      <span className="lp-now">{now}</span>
    </span>
  );
}

function Pointer({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 20 20" className={cx('lp-cursor absolute z-20 size-5', className)} style={style}>
      <path
        d="M4 2.5v13.2l3.6-3.3 2.3 5.1 2.5-1.1-2.3-5h4.8z"
        fill="#fff"
        stroke="#09090a"
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** The inset panel every page of the app renders into. */
function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx('overflow-hidden rounded-xl bg-primary ring-1 ring-white/10', className)}>
      {children}
    </div>
  );
}

const WEB_APP = { label: 'Web app', icon: <ProjectGlyph projectKey="WEB" /> };

/* ------------------------------------------------------------------ */
/* Hero: a project board. A card is dragged from In Progress to Done.  */
/* ------------------------------------------------------------------ */

type IconComponent = (props: { className?: string }) => ReactNode;

function SideRow({
  icon: Icon,
  children,
  indent = false,
  active = false,
}: {
  icon?: IconComponent;
  children: ReactNode;
  indent?: boolean;
  active?: boolean;
}) {
  return (
    <div
      className={cx(
        'flex h-7 items-center gap-2 rounded-md pe-2 text-sm font-medium',
        indent ? (Icon ? 'ps-6' : 'ps-12') : 'ps-2',
        active ? 'bg-quaternary text-primary' : 'text-tertiary',
      )}
    >
      {Icon ? <Icon className="size-4" /> : null}
      {children}
    </div>
  );
}

function Sidebar() {
  return (
    <div className="hidden w-[244px] shrink-0 flex-col lg:flex">
      <div className="mt-2 flex h-11 shrink-0 items-center gap-1 px-3">
        <span className="flex h-7 items-center gap-2 px-1.5">
          <span className="grid size-[18px] place-items-center rounded-[5px] bg-brand-solid text-[0.5625rem] font-semibold text-white">
            A
          </span>
          <span className="text-sm font-semibold text-primary">Acme</span>
          <IconChevronDown className="size-3 text-tertiary" />
        </span>
        <span className="ms-auto grid size-7 place-items-center text-tertiary">
          <IconSearch className="size-[15px]" />
        </span>
        <span className="grid size-7 place-items-center rounded-full border border-secondary_alt bg-tertiary text-secondary">
          <IconCompose className="size-[15px]" />
        </span>
      </div>

      <div className="flex flex-col gap-5 px-3 pt-2">
        <div className="flex flex-col gap-px">
          <SideRow icon={IconWorkspaces}>Workspaces</SideRow>
          <SideRow icon={IconTarget}>Daily Challenges</SideRow>
          <SideRow icon={IconBell}>Reminders</SideRow>
        </div>

        <div className="flex flex-col gap-px">
          <div className="flex h-7 items-center gap-0.5 px-2 text-xs font-medium text-tertiary">
            General <IconCaret className="size-3.5 opacity-80" />
          </div>
          <SideRow icon={() => <ProjectGlyph projectKey="WEB" className="mx-px" />}>
            Web app <IconCaret className="size-3.5 opacity-80" />
          </SideRow>
          <SideRow icon={IconHome} indent>Home</SideRow>
          <SideRow icon={IconIssues} indent>Issues</SideRow>
          <SideRow icon={IconCycle} indent>Cycles</SideRow>
          <SideRow indent>Current</SideRow>
          <SideRow indent>Upcoming</SideRow>
          <SideRow icon={IconBoard} indent active>Boards</SideRow>
          <SideRow icon={IconRepeat} indent>Recurring</SideRow>
          <SideRow icon={IconViews} indent>Views</SideRow>
          <SideRow icon={IconDocument} indent>Documents</SideRow>
          <SideRow icon={() => <ProjectGlyph projectKey="OPS" className="mx-px" />}>
            Operations <IconCaret className="size-3.5 -rotate-90 opacity-80" />
          </SideRow>
        </div>
      </div>
    </div>
  );
}

type Issue = {
  id: string;
  title: string;
  priority: Priority;
  label: { name: string; color: string };
  assignee: string | null;
  due?: number;
  comments?: number;
  created: number;
};

/** The board's card, at its natural 126px: `--slot` in landing.css counts on it. */
function BoardCard({ issue, state }: { issue: Issue; state: ReactNode }) {
  return (
    <div className="flex h-[126px] flex-col gap-2 rounded-lg border border-secondary bg-raised px-3 pt-2.5 pb-3 shadow-xs">
      <div className="flex h-5 items-center justify-between">
        <span className="text-xs text-tertiary tabular-nums">{issue.id}</span>
        <Assignee name={issue.assignee} />
      </div>
      <div className="flex items-start gap-2">
        <span className="mt-[3px] flex shrink-0">{state}</span>
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-primary">{issue.title}</span>
      </div>
      <div className="flex items-center gap-1 overflow-hidden">
        <span className="flex h-[22px] w-[26px] shrink-0 items-center justify-center rounded-md border border-secondary">
          <PriorityIcon priority={issue.priority} className="size-3.5" />
        </span>
        <Chip color={issue.label.color}>{issue.label.name}</Chip>
        {issue.due === undefined ? null : (
          <span className={cx(CHIP, 'whitespace-nowrap tabular-nums')}>
            <IconCalendar className="size-3.5" />
            {dateLabel(issue.due)}
          </span>
        )}
        {issue.comments ? (
          <span className={cx(CHIP, 'tabular-nums md:max-lg:hidden')}>
            <IconComment className="size-3.5" />
            {issue.comments}
          </span>
        ) : null}
      </div>
      <p className="text-xs text-tertiary">Created {dateLabel(issue.created)}</p>
    </div>
  );
}

function BoardColumn({
  state,
  count,
  children,
  className,
}: {
  state: StateName;
  count: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx('flex min-w-0 flex-col rounded-lg bg-sunken', className)}>
      <div className="flex h-11 shrink-0 items-center gap-2 ps-3.5 pe-2">
        <State name={state} />
        <span className="text-sm font-medium text-primary">{state}</span>
        <span className="text-sm text-tertiary tabular-nums">{count}</span>
        <span className="ms-auto grid size-6 place-items-center text-tertiary">
          <IconPlus className="size-3.5" />
        </span>
      </div>
      <div className="flex flex-col gap-2 px-2 pb-2">{children}</div>
    </div>
  );
}

const CORE = { name: 'core', color: 'brand' };
const UI = { name: 'ui', color: 'purple' };
const BUG = { name: 'bug', color: 'error' };
const SECURITY = { name: 'security', color: 'warning' };
const FEATURE = { name: 'feature', color: 'success' };

const MOVING: Issue = { id: 'WEB-124', title: 'Faster board rendering', priority: Priority.HIGH, label: CORE, assignee: 'Jon Tate', due: 2, comments: 2, created: -6 };

const BOARD = {
  todo: [
    { id: 'WEB-127', title: 'Rate-limit invitations', priority: Priority.URGENT, label: SECURITY, assignee: 'Mira Khan', due: 1, created: -3 },
    { id: 'WEB-131', title: 'Rewrite empty states', priority: Priority.MEDIUM, label: UI, assignee: null, created: -2 },
    { id: 'WEB-133', title: 'Export issues as CSV', priority: Priority.LOW, label: FEATURE, assignee: null, created: -1 },
  ],
  started: [
    { id: 'WEB-119', title: 'Cycle chart tooltips', priority: Priority.MEDIUM, label: UI, assignee: 'Ada Okonkwo', due: 4, created: -8 },
    { id: 'WEB-128', title: 'Slow query on views', priority: Priority.HIGH, label: BUG, assignee: 'Mira Khan', comments: 4, created: -3 },
  ],
  done: [
    { id: 'WEB-116', title: 'Group projects', priority: Priority.MEDIUM, label: FEATURE, assignee: 'Ada Okonkwo', created: -11 },
    { id: 'WEB-112', title: 'Smoke-test every tool', priority: Priority.LOW, label: CORE, assignee: 'Mira Khan', created: -14 },
  ],
} satisfies Record<string, Issue[]>;

/** The moment the card is let go: 700ms of delay, then 66% of 3400ms. */
const DROPPED = 2950;

export function HeroAppMockup() {
  return (
    // Concentric: 16px frame − 6px padding = 10px window. The mask fades the
    // whole thing, frame included, into whatever the page is behind it.
    <div className="rounded-2xl bg-white/[0.04] mask-b-from-65% mask-b-to-100% p-1.5 ring-1 ring-white/10">
      <div className="flex h-[500px] overflow-hidden rounded-[10px] bg-app ring-1 ring-white/10 md:h-[540px] lg:h-[580px]">
        <Sidebar />
        <div className="min-w-0 flex-1 bg-primary lg:mt-2 lg:me-2 lg:rounded-t-lg lg:border lg:border-b-0 lg:border-panel">
          <PageBar
            className="static"
            crumbHeading={false}
            crumbs={[
              WEB_APP,
              { label: 'Boards' },
              { label: 'Main', icon: <IconBoard className="size-3.5 text-tertiary" /> },
            ]}
            actions={
              <span className="hidden items-center gap-1.5 text-sm font-medium text-primary sm:flex">
                <IconPlus className="size-3.5" /> New issue
              </span>
            }
          />
          <p className="flex h-11 items-center px-4.5 text-xs text-tertiary tabular-nums max-md:hidden">
            {BOARD.todo.length + BOARD.started.length + BOARD.done.length + 1} issues
          </p>

          <InView as="scene" startsArmed>
            <div className="lp-board flex flex-col gap-2 px-2 max-md:pt-2 md:grid md:grid-cols-3">
              <BoardColumn state="Todo" count={BOARD.todo.length} className="max-md:hidden">
                {BOARD.todo.map((issue) => (
                  <BoardCard key={issue.id} issue={issue} state={<State name="Todo" />} />
                ))}
              </BoardColumn>

              <BoardColumn state="In Progress" count={<Swap was={3} now={2} ms={DROPPED} />}>
                {BOARD.started.map((issue, index) => (
                  <div key={issue.id} className={cx('lp-close', index > 0 && 'max-md:hidden')}>
                    <BoardCard issue={issue} state={<State name="In Progress" />} />
                  </div>
                ))}
              </BoardColumn>

              {/* Last in the DOM, so the travelling card passes over the rest. */}
              <BoardColumn state="Done" count={<Swap was={2} now={3} ms={DROPPED} />} className="lp-shift">
                <div className="lp-travel relative z-10">
                  <div className="lp-lift relative">
                    <BoardCard
                      issue={MOVING}
                      state={
                        <Swap was={<State name="In Progress" />} now={<State name="Done" />} ms={DROPPED} />
                      }
                    />
                    {/* The app's drag overlay: a brighter edge and a deep shadow. */}
                    <div className="lp-lifted absolute inset-0 rounded-lg border border-primary shadow-xl" />
                  </div>
                  <Pointer className="top-[58%] right-[18%] max-lg:hidden" />
                </div>
                {/* The trigger, because it holds still on screen: stacked on a
                    phone, the drag waits until Done has scrolled into view. */}
                {BOARD.done.map((issue, index) => (
                  <div key={issue.id} className="lp-open" {...(index === 0 ? { 'data-trigger': '' } : null)}>
                    <BoardCard issue={issue} state={<State name="Done" />} />
                  </div>
                ))}
              </BoardColumn>
            </div>
          </InView>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 1.0 Track: Daily Challenges. An issue is picked up for today.       */
/* ------------------------------------------------------------------ */

type Challenge = {
  id: string;
  title: string;
  project: string;
  state: StateName;
  priority: Priority;
  assignee: string;
};

function ChallengeCard({ card }: { card: Challenge }) {
  const color = DEFAULT_STATES.find((state) => state.name === card.state)?.color ?? 'gray';
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-secondary bg-raised px-3 pt-2.5 pb-3 shadow-xs">
      <span className="truncate text-sm font-medium text-primary">{card.title}</span>
      <span className="flex items-center gap-2 text-xs text-tertiary">
        <PriorityIcon priority={card.priority} className="size-3.5" />
        <span className="tabular-nums">{card.id}</span>
        <span className="flex items-center gap-1">
          <span className={cx('size-1.5 rounded-full', colorClass(color).dot)} />
          {card.state}
        </span>
      </span>
      <span className="flex items-center justify-between gap-2 text-xs text-tertiary">
        <span>{card.project}</span>
        <span className="truncate">{card.assignee}</span>
      </span>
    </div>
  );
}

function ChallengeColumn({
  name,
  color,
  count,
  children,
  className,
}: {
  name: string;
  color: string;
  count: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx('flex min-w-0 flex-col rounded-lg bg-sunken', className)}>
      <div className="flex h-11 items-center gap-2 ps-3.5 pe-2">
        <span className={cx('size-2 rounded-full', colorClass(color).dot)} />
        <span className="text-sm font-medium text-primary">{name}</span>
        <span className="text-sm text-tertiary tabular-nums">{count}</span>
      </div>
      <div className="flex flex-col gap-2 px-2 pb-2">{children}</div>
    </div>
  );
}

const PICKED: Challenge = { id: 'OPS-88', title: 'Rotate the backup keys', project: 'Operations', state: 'Todo', priority: Priority.HIGH, assignee: 'Mira Khan' };

const CHALLENGES = {
  todo: { id: 'WEB-127', title: 'Rate-limit invitations', project: 'Web app', state: 'Todo', priority: Priority.URGENT, assignee: 'Mira Khan' },
  started: { id: 'WEB-128', title: 'Slow query on views', project: 'Web app', state: 'In Progress', priority: Priority.HIGH, assignee: 'Mira Khan' },
  done: { id: 'OPS-85', title: 'Renew the certificate', project: 'Operations', state: 'Done', priority: Priority.MEDIUM, assignee: 'Mira Khan' },
} satisfies Record<string, Challenge>;

const PRESSED = 1100;

function PickRow({ card, picked = false }: { card: Challenge; picked?: boolean }) {
  const add = <span className="rounded-md border border-secondary px-2.5 py-1 font-medium text-primary">Add</span>;
  return (
    <div
      className="flex items-center gap-3 border-b border-secondary/60 py-2.5 last:border-b-0"
      {...(picked ? { 'data-trigger': '' } : null)}
    >
      <PriorityIcon priority={card.priority} className="size-3.5" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-primary">{card.title}</span>
        <span className="block truncate text-xs text-tertiary">
          <span className="font-mono">{card.id}</span> · {card.project} · {card.state}
        </span>
      </span>
      <span className="relative text-xs">
        {picked ? (
          <>
            <span className="lp-press block" style={at(PRESSED)}>
              <span className="inline-grid justify-items-end *:col-start-1 *:row-start-1" style={at(PRESSED + 150)}>
                <span className="lp-was">{add}</span>
                <span className="lp-now px-2.5 py-1 font-medium text-success-primary">Added</span>
              </span>
            </span>
            <Pointer
              className="top-3 right-1 max-lg:hidden"
              style={{ '--run': '2400ms', '--delay': '250ms' } as CSSProperties}
            />
          </>
        ) : (
          add
        )}
      </span>
    </div>
  );
}

export function TrackVisual() {
  return (
    <InView as="scene">
      <Panel>
        <PageBar
          className="static"
          crumbHeading={false}
          crumbs={[{ label: 'Daily Challenges', icon: <IconTarget className="size-3.5 text-tertiary" /> }]}
        />
        <div className="flex flex-col gap-6 p-4 md:px-4.5">
          <div className="grid gap-2 md:grid-cols-3">
            <ChallengeColumn name="To-do" color="gray" count={<Swap was={1} now={2} ms={PRESSED + 350} />}>
              <ChallengeCard card={CHALLENGES.todo} />
              <div className="lp-step" style={at(PRESSED + 350)}>
                <ChallengeCard card={PICKED} />
              </div>
            </ChallengeColumn>
            <ChallengeColumn name="In Progress" color="warning" count={1}>
              <ChallengeCard card={CHALLENGES.started} />
            </ChallengeColumn>
            <ChallengeColumn name="Done" color="success" count={1} className="max-md:hidden">
              <ChallengeCard card={CHALLENGES.done} />
            </ChallengeColumn>
          </div>

          <div>
            <div className="flex items-baseline justify-between pb-1">
              <span className="text-sm font-medium text-primary">Pick something up</span>
              <span className="text-xs text-tertiary">Highest priority first</span>
            </div>
            <PickRow card={PICKED} picked />
            <PickRow card={{ id: 'WEB-131', title: 'Rewrite empty states', project: 'Web app', state: 'Todo', priority: Priority.MEDIUM, assignee: '' }} />
          </div>
        </div>
      </Panel>
    </InView>
  );
}

/* ------------------------------------------------------------------ */
/* 2.0 Plan: a cycle. Its progress chart draws itself.                 */
/* ------------------------------------------------------------------ */

/** When each finished issue was finished, in days from the start of the cycle. */
const COMPLETED_ON = [0.8, 1.9, 2.4, 3.9, 4.6, 6.1, 6.8, 7.6, 8.7];
const CYCLE_DAYS = 14;
const DAYS_IN = 9.4;

type Row = Omit<Issue, 'created' | 'comments' | 'due'> & { updated: number };

const CYCLE_GROUPS: Array<{ state: StateName; count: number; tint: string; rows: Row[] }> = [
  {
    state: 'In Progress',
    count: 2,
    tint: '--color-status-warning',
    rows: [
      { id: 'WEB-119', title: 'Cycle chart tooltips', priority: Priority.MEDIUM, label: UI, assignee: 'Ada Okonkwo', updated: 0 },
      { id: 'WEB-128', title: 'Slow query on views', priority: Priority.HIGH, label: BUG, assignee: 'Mira Khan', updated: -1 },
    ],
  },
  {
    state: 'Todo',
    count: 1,
    tint: '--color-status-gray',
    rows: [
      { id: 'WEB-127', title: 'Rate-limit invitations', priority: Priority.URGENT, label: SECURITY, assignee: 'Mira Khan', updated: -1 },
    ],
  },
  {
    state: 'Done',
    count: COMPLETED_ON.length,
    tint: '--color-status-brand',
    rows: [
      { id: 'WEB-124', title: 'Faster board rendering', priority: Priority.HIGH, label: CORE, assignee: 'Jon Tate', updated: 0 },
      { id: 'WEB-116', title: 'Group projects', priority: Priority.MEDIUM, label: FEATURE, assignee: 'Ada Okonkwo', updated: -2 },
    ],
  },
];

function CycleRow({ row, state }: { row: Row; state: StateName }) {
  return (
    <div className="mx-2 flex h-11 items-center gap-2 rounded-md ps-3.5 pe-3 lg:ps-[31px] lg:pe-[19px]">
      <PriorityIcon priority={row.priority} />
      <span className="min-w-[62px] shrink-0 text-sm whitespace-nowrap text-tertiary tabular-nums">{row.id}</span>
      <State name={state} />
      <span className="min-w-0 flex-1 truncate ps-1 text-sm font-medium text-primary">{row.title}</span>
      <span className="hidden lg:flex">
        <Chip color={row.label.color}>{row.label.name}</Chip>
      </span>
      <span className="ms-1.5 flex">
        <Assignee name={row.assignee} />
      </span>
      <span className="hidden w-12 text-right text-xs text-tertiary tabular-nums lg:block">
        {dateLabel(row.updated)}
      </span>
    </div>
  );
}

export function PlanVisual() {
  const startsAt = daysFromNow(-DAYS_IN);
  const endsAt = new Date(startsAt.getTime() + CYCLE_DAYS * DAY_MS);
  const open = CYCLE_GROUPS.filter((group) => group.state !== 'Done').reduce((sum, group) => sum + group.count, 0);
  const scope = open + COMPLETED_ON.length;

  return (
    <InView as="scene">
      <Panel>
        <PageBar
          className="static"
          crumbHeading={false}
          crumbs={[
            WEB_APP,
            { label: 'Cycles' },
            { label: 'Cycle 14', icon: <IconCycle className="size-3.5 text-tertiary" /> },
          ]}
        >
          <span className="rounded-full bg-brand-primary px-2 py-px text-[0.6875rem] font-medium text-brand-secondary max-sm:hidden">
            Current
          </span>
          <span className="px-1 text-xs text-tertiary tabular-nums max-sm:hidden">
            {DATE.format(startsAt)} – {DATE.format(endsAt)}
          </span>
        </PageBar>

        <div className="flex flex-col items-stretch md:flex-row-reverse md:items-start">
          <div
            data-trigger
            className="m-2 flex shrink-0 flex-col gap-5 rounded-lg border border-secondary_alt bg-secondary p-4 md:w-[300px]"
          >
            <span className="text-sm font-medium text-primary">Progress</span>
            <div className="grid grid-cols-3 gap-2">
              {[
                ['Scope', scope],
                ['Done', COMPLETED_ON.length],
                ['Left', open],
              ].map(([term, value]) => (
                <span key={term} className="flex flex-col gap-0.5">
                  <span className="text-xs text-tertiary">{term}</span>
                  <span className="text-lg font-medium text-primary tabular-nums">{value}</span>
                </span>
              ))}
            </div>
            <div className="lp-chart">
              <Burndown
                scope={scope}
                completions={COMPLETED_ON.map((day) => new Date(startsAt.getTime() + day * DAY_MS))}
                startsAt={startsAt}
                endsAt={endsAt}
                now={new Date(startsAt.getTime() + DAYS_IN * DAY_MS)}
              />
            </div>
            <div className="flex flex-col max-md:hidden">
              <span className="pb-1 text-xs font-medium text-tertiary">Assignees</span>
              {['Ada Okonkwo', 'Jon Tate', 'Mira Khan'].map((name) => (
                <span key={name} className="flex h-8 items-center gap-2 text-sm text-secondary">
                  <Assignee name={name} />
                  {name}
                </span>
              ))}
            </div>
          </div>

          <div className="min-w-0 flex-1 pb-2 md:py-2">
            {CYCLE_GROUPS.map((group, index) => (
              <div key={group.state} className={cx('lp-step', index === 1 && 'max-md:hidden')} style={at(index * 140)}>
                <div
                  style={{
                    backgroundColor: `color-mix(in srgb, var(${group.tint}) 3%, var(--color-bg-tertiary))`,
                  }}
                  className="mx-2 flex h-9 items-center gap-2 rounded-md ps-3.5 pe-2"
                >
                  <IconCaret className="size-3 text-quaternary" />
                  <State name={group.state} />
                  <span className="text-sm font-medium text-primary">{group.state}</span>
                  <span className="text-sm text-tertiary tabular-nums">{group.count}</span>
                </div>
                <div className="flex flex-col gap-px py-px">
                  {group.rows.map((row) => (
                    <CycleRow key={row.id} row={row} state={group.state} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </Panel>
    </InView>
  );
}

/* ------------------------------------------------------------------ */
/* 3.0 Agents: an MCP session, and the issue it leaves behind.         */
/* ------------------------------------------------------------------ */

/** The session's beats; the issue beside it fills in on the same clock. */
const FILED = 700;
const MOVED = 1700;
const COMMENTED = 2700;

function ToolCall({ name, args, result, ms }: { name: string; args: string; result: string; ms: number }) {
  return (
    <div>
      <p className="lp-step text-secondary" style={at(ms)}>
        <span className="text-success-primary">●</span> {name}
        <span className="text-tertiary">({args})</span>
      </p>
      <p className="lp-step ps-[2ch] text-tertiary" style={at(ms + 350)}>
        ⎿ {result}
      </p>
    </div>
  );
}

export function AgentsVisual() {
  return (
    <InView as="scene">
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="bg-app">
          <div className="flex h-11 items-center justify-between border-b border-tertiary px-4.5 text-sm">
            <span className="font-medium text-primary">Claude Code</span>
            <span className="text-xs text-tertiary">flone · connected</span>
          </div>
          <div className="flex flex-col gap-4 p-4.5 font-mono text-xs leading-5">
            <p className="text-primary">
              <span className="text-tertiary">&gt;</span> CSV export times out on big projects. File it, take it, and
              write down the cause.
            </p>
            <ToolCall
              name="create_ticket"
              args='"CSV export times out", priority: HIGH'
              result="ok · WEB-140 · Todo"
              ms={FILED}
            />
            <ToolCall name="move_ticket" args='WEB-140, "In Progress"' result="ok · WEB-140 · In Progress" ms={MOVED} />
            <ToolCall
              name="create_comment"
              args='WEB-140, "The whole file is built in memory…"'
              result="ok · WEB-140"
              ms={COMMENTED}
            />
            <p className="lp-step text-primary" style={at(COMMENTED + 700)}>
              <span className="text-tertiary">●</span> Filed as WEB-140, moved to In Progress, cause in the comments.
            </p>
          </div>
        </Panel>

        <Panel>
          <PageBar
            className="static"
            crumbHeading={false}
            crumbs={[
              WEB_APP,
              { label: 'Issues' },
              { label: <span className="text-tertiary">WEB-140</span> },
            ]}
          />
          <div className="flex flex-col gap-5 p-4.5" data-trigger>
            <div className="lp-step flex flex-col gap-3" style={at(FILED + 350)}>
              <span className="text-xl font-semibold text-primary">CSV export times out</span>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-medium text-secondary">
                <Swap
                  was={
                    <span className="flex items-center gap-2">
                      <State name="Todo" /> Todo
                    </span>
                  }
                  now={
                    <span className="flex items-center gap-2 whitespace-nowrap">
                      <State name="In Progress" /> In Progress
                    </span>
                  }
                  ms={MOVED + 350}
                />
                <span className="flex items-center gap-2">
                  <PriorityIcon priority={Priority.HIGH} /> High
                </span>
                <span className="flex items-center gap-2">
                  <Assignee name="Mira Khan" /> Mira Khan
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-3 border-t border-secondary pt-5">
              <span className="text-md font-semibold text-primary">Activity</span>
              <span className="lp-step flex min-h-6 items-center gap-2.5 text-xs text-tertiary" style={at(FILED + 350)}>
                <Assignee name="Mira Khan" size="xs" />
                <span>
                  <span className="font-medium text-secondary">Mira Khan</span> created the issue · just now
                </span>
              </span>
              <span className="lp-step flex min-h-6 items-center gap-2.5 text-xs text-tertiary" style={at(MOVED + 350)}>
                <span className="grid size-4 place-items-center">
                  <StateIcon type={WorkflowStateType.STARTED} color="warning" className="size-3" />
                </span>
                Work started · just now
              </span>
              <div
                className="lp-step flex flex-col gap-2 rounded-lg border border-secondary_alt bg-secondary px-4 py-3"
                style={at(COMMENTED + 350)}
              >
                <span className="flex items-center gap-2 text-sm font-medium text-primary">
                  <Assignee name="Mira Khan" /> Mira Khan
                  <span className="text-xs font-normal text-tertiary">just now</span>
                </span>
                <p className="ps-[26px] text-sm leading-6 text-secondary">
                  The whole file is built in memory before the first byte is sent. Streaming the rows fixes it.
                </p>
              </div>
            </div>
          </div>
        </Panel>
      </div>
    </InView>
  );
}

/* ------------------------------------------------------------------ */
/* Pillar illustrations: monoline isometric wireframes.                */
/* ------------------------------------------------------------------ */

/* One unit is one pixel in all three, and each viewBox is cropped to its
   drawing, so they share a line weight and sit on the text's left edge. */
const FIG = 'text-fg-quaternary';
const STROKE = { fill: 'none', stroke: 'currentColor', strokeWidth: 1, strokeLinejoin: 'round' as const };

/** One part of a figure, arriving from `dx`/`dy` away. */
function Part({ ms, dx = 0, dy = 0, children }: { ms: number; dx?: number; dy?: number; children: ReactNode }) {
  return (
    <g className="lp-fig" style={{ ...at(ms), '--dx': `${dx}px`, '--dy': `${dy}px` } as CSSProperties}>
      {children}
    </g>
  );
}

/** Stacked slabs with a floating lid — "purpose-built", layers of one thing. */
export function FigStack() {
  return (
    <svg viewBox="43 25 114 142" width="114" height="142" className={FIG}>
      {[132, 116, 100, 84].map((y, index) => (
        <Part key={y} ms={index * 90} dy={-14}>
          <path {...STROKE} d={`M100 ${y - 24} L156 ${y} L100 ${y + 24} L44 ${y} Z`} />
          <path {...STROKE} d={`M44 ${y} v10 L100 ${y + 34} L156 ${y + 10} V${y}`} />
        </Part>
      ))}
      <Part ms={420} dy={-22}>
        <path {...STROKE} d="M100 26 L156 50 L100 74 L44 50 Z" />
        <path {...STROKE} d="M44 50 v8 L100 82 L156 58 V50" />
        <ellipse {...STROKE} cx="100" cy="50" rx="24" ry="10" />
      </Part>
    </svg>
  );
}

/** A cluster of cubes — humans and agents working the same objects. */
export function FigCubes() {
  const cube = (x: number, y: number, s: number) =>
    [
      `M${x} ${y - s / 2} L${x + s} ${y} L${x} ${y + s / 2} L${x - s} ${y} Z`,
      `M${x - s} ${y} v${s * 0.9} L${x} ${y + s / 2 + s * 0.9} L${x + s} ${y + s * 0.9} V${y}`,
      `M${x} ${y + s / 2} v${s * 0.9}`,
    ] as const;
  const cubes = [
    { paths: cube(78, 62, 34), dx: -16, dy: -8 },
    { paths: cube(140, 84, 26), dx: 16, dy: -8 },
    { paths: cube(64, 122, 26), dx: -16, dy: 8 },
    { paths: cube(122, 138, 32), dx: 16, dy: 8 },
  ];
  return (
    <svg viewBox="37 44 130 140" width="130" height="140" className={FIG}>
      {cubes.map(({ paths, dx, dy }, index) => (
        <Part key={index} ms={index * 110} dx={dx} dy={dy}>
          {paths.map((d) => (
            <path key={d} {...STROKE} d={d} />
          ))}
        </Part>
      ))}
    </svg>
  );
}

/** Fanned panels over thin ribs — noise compressed into order, speed. */
export function FigPanels() {
  return (
    <svg viewBox="33 45 148 130" width="148" height="130" className={FIG}>
      {Array.from({ length: 10 }, (_, i) => 34 + i * 9).map((x, i) => (
        <Part key={x} ms={i * 45} dy={14}>
          <path {...STROKE} d={`M${x} ${150 - i * 2} l14 8 v${16 + i * 2} l-14 -8 Z`} />
        </Part>
      ))}
      {[132, 148, 164].map((x, i) => (
        <Part key={x} ms={450 + i * 90} dy={24}>
          <path {...STROKE} d={`M${x} ${66 - i * 10} l16 9 v${72 + i * 6} l-16 -9 Z`} />
        </Part>
      ))}
    </svg>
  );
}
