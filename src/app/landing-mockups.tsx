import type { CSSProperties, ReactNode } from 'react';
import { Priority, WorkflowStateType } from '@prisma/client';

import { Burndown } from '@/components/burndown';
import {
  IconBell,
  IconBoard,
  IconCalendar,
  IconCaret,
  IconCheck,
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
 * Product pictures for the landing page, drawn with the app's own components
 * and tokens, so a restyle of the app restyles these. What a picture shows must
 * exist in the app, and look like this there.
 *
 * Every export is decorative. The call site hides it from assistive technology
 * and makes it `inert`; the caption under it carries the information. Where the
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

/** A piece of the app lifted off the page: lit from its top left corner. */
function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cx(
        'overflow-hidden rounded-xl bg-primary bg-linear-to-br from-white/[0.05] to-transparent to-45% shadow-2xl ring-1 ring-white/10',
        className,
      )}
    >
      {children}
    </div>
  );
}

const WEB_APP = { label: 'Web app', icon: <ProjectGlyph projectKey="WEB" /> };

/* ------------------------------------------------------------------ */
/* Hero: an agent is asked what is done while a card is dragged there. */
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
const SECURITY = { name: 'auth', color: 'warning' };
const FEATURE = { name: 'feature', color: 'success' };

const MOVING: Issue = { id: 'WEB-124', title: 'Faster board rendering', priority: Priority.HIGH, label: CORE, assignee: 'Jon Tate', due: 2, comments: 2, created: -6 };

const BOARD = {
  todo: [
    { id: 'WEB-127', title: 'Rate-limit invitations', priority: Priority.URGENT, label: SECURITY, assignee: 'Mira Khan', due: 1, created: -3 },
    { id: 'WEB-131', title: 'Rewrite empty states', priority: Priority.MEDIUM, label: UI, assignee: null, created: -2 },
    { id: 'WEB-133', title: 'Export issues as CSV', priority: Priority.LOW, label: FEATURE, assignee: null, created: -1 },
    { id: 'WEB-134', title: 'Sort by last update', priority: Priority.LOW, label: UI, assignee: 'Jon Tate', created: -1 },
    { id: 'WEB-135', title: 'Link previews', priority: Priority.LOW, label: FEATURE, assignee: null, created: 0 },
  ],
  started: [
    { id: 'WEB-119', title: 'Cycle chart tooltips', priority: Priority.MEDIUM, label: UI, assignee: 'Ada Okonkwo', due: 4, created: -8 },
    { id: 'WEB-128', title: 'Slow query on views', priority: Priority.HIGH, label: BUG, assignee: 'Mira Khan', comments: 4, created: -3 },
    { id: 'WEB-130', title: 'Shorter invite emails', priority: Priority.MEDIUM, label: CORE, assignee: 'Jon Tate', due: 3, created: -4 },
    { id: 'WEB-126', title: 'Remember the last board', priority: Priority.LOW, label: UI, assignee: 'Ada Okonkwo', created: -5 },
  ],
  review: [
    { id: 'WEB-121', title: 'Undo for deleted views', priority: Priority.MEDIUM, label: FEATURE, assignee: 'Jon Tate', comments: 3, created: -9 },
    { id: 'WEB-117', title: 'Retry failed emails', priority: Priority.HIGH, label: BUG, assignee: 'Ada Okonkwo', due: 1, created: -10 },
    { id: 'WEB-122', title: 'Paste images in comments', priority: Priority.MEDIUM, label: FEATURE, assignee: 'Mira Khan', created: -8 },
    { id: 'WEB-125', title: 'Warn before leaving', priority: Priority.LOW, label: UI, assignee: 'Jon Tate', created: -5 },
  ],
  done: [
    { id: 'WEB-116', title: 'Group projects', priority: Priority.MEDIUM, label: FEATURE, assignee: 'Ada Okonkwo', created: -11 },
    { id: 'WEB-112', title: 'Smoke-test every tool', priority: Priority.LOW, label: CORE, assignee: 'Mira Khan', created: -14 },
  ],
} satisfies Record<string, Issue[]>;

/** The moment the card is let go: 500ms of delay, then 66% of 2800ms. */
const DROPPED = 2350;

/** A Claude Code session. Its lines step in; the prompt types itself. */
function Terminal({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-2xl bg-elevated/80 p-1.5 shadow-2xl ring-1 ring-white/10 backdrop-blur-xl">
      <div className="flex h-9 items-center justify-between px-3 text-xs">
        <span className="font-medium text-primary">Claude Code</span>
        <span className="flex items-center gap-1.5 text-tertiary">
          <span className="size-1.5 rounded-full bg-status-success" />
          flone connected
        </span>
      </div>
      <div className="flex flex-col gap-3.5 rounded-[10px] bg-app/90 p-4 font-mono text-xs leading-5 ring-1 ring-white/8">
        {children}
      </div>
    </div>
  );
}

function Prompt({ children, ms }: { children: string; ms?: number }) {
  return (
    <p className="text-primary">
      <span className="text-tertiary">&gt; </span>
      {ms === undefined ? (
        children
      ) : (
        <span className="lp-type" style={{ ...at(ms), '--chars': children.length } as CSSProperties}>
          {children}
        </span>
      )}
    </p>
  );
}

function ToolCall({ name, args, result, ms }: { name: string; args: string; result: string; ms: number }) {
  return (
    <div>
      <p className="lp-step text-secondary" style={at(ms)}>
        <span className="text-success-primary">●</span> {name}
        <span className="text-tertiary">({args})</span>
      </p>
      <p className="lp-step ps-[2ch] text-tertiary" style={at(ms + 250)}>
        ⎿ {result}
      </p>
    </div>
  );
}

export function HeroArt() {
  const total = BOARD.todo.length + BOARD.started.length + BOARD.review.length + BOARD.done.length + 1;
  return (
    <div className="relative">
      <InView
        as="scene"
        startsArmed
        className="mask-b-from-60% mask-b-to-100% rounded-t-2xl bg-white/[0.03] p-1.5 ring-1 ring-white/10"
      >
        <div className="flex h-[500px] overflow-hidden rounded-t-[10px] bg-app md:h-[620px] lg:h-[680px]">
          <Sidebar />
          <div className="min-w-0 flex-1 rounded-t-lg border border-b-0 border-white/8 bg-primary bg-linear-to-br from-white/[0.035] to-transparent to-40% lg:ms-1">
            <PageBar
              className="static bg-transparent"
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
              {total} issues
            </p>

            <div className="lp-board flex flex-col gap-2 px-2 max-md:pt-2 md:grid md:grid-cols-3 min-[87.5rem]:grid-cols-4">
              <BoardColumn state="Todo" count={BOARD.todo.length} className="max-md:hidden">
                {BOARD.todo.map((issue) => (
                  <BoardCard key={issue.id} issue={issue} state={<State name="Todo" />} />
                ))}
              </BoardColumn>

              <BoardColumn state="In Progress" count={<Swap was={BOARD.started.length + 1} now={BOARD.started.length} ms={DROPPED} />}>
                {BOARD.started.map((issue, index) => (
                  <div key={issue.id} className={cx('lp-close', index > 0 && 'max-md:hidden')}>
                    <BoardCard issue={issue} state={<State name="In Progress" />} />
                  </div>
                ))}
              </BoardColumn>

              <BoardColumn state="In Review" count={BOARD.review.length} className="hidden min-[87.5rem]:flex">
                {BOARD.review.map((issue) => (
                  <BoardCard key={issue.id} issue={issue} state={<State name="In Review" />} />
                ))}
              </BoardColumn>

              {/* Last in the DOM, so the travelling card passes over the rest. */}
              <BoardColumn state="Done" count={<Swap was={BOARD.done.length} now={BOARD.done.length + 1} ms={DROPPED} />} className="lp-shift">
                <div className="lp-travel relative z-10">
                  <div className="lp-lift relative">
                    <BoardCard
                      issue={MOVING}
                      state={<Swap was={<State name="In Progress" />} now={<State name="Done" />} ms={DROPPED} />}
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
          </div>
        </div>
      </InView>

      {/* Outside the mask, so it stays solid where the window fades out. A scene
          of its own, because on a short screen it is still below the fold when
          the card moves. Where both are visible they start together, so the
          answer waits for the drop. */}
      <InView
        as="scene"
        startsArmed
        className="absolute top-[284px] -right-3 z-10 w-[440px] max-md:hidden xl:-right-7 xl:w-[560px]"
      >
        <Terminal>
          <Prompt ms={400}>What is done on the Web app board?</Prompt>
          <ToolCall
            name="get_board"
            args='"Main"'
            result={`${total} issues in ${DEFAULT_STATES.length} states`}
            ms={DROPPED + 150}
          />
          <p className="lp-step text-secondary" style={at(DROPPED + 750)}>
            <span className="text-tertiary">●</span> Three so far: WEB-124 Faster board rendering, WEB-116 Group
            projects and WEB-112 Smoke-test every tool.
          </p>
        </Terminal>
      </InView>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* The path an issue takes, fed from the parts below it.               */
/* ------------------------------------------------------------------ */

const STAGES = ['Todo', 'In Progress', 'In Review', 'Done'] as const satisfies readonly StateName[];

function ArrowHead({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 8 7" className={cx('absolute h-[7px] w-2 text-fg-quaternary', className)}>
      <path d="M4 0l4 7H0z" fill="currentColor" />
    </svg>
  );
}

/** How far along the row stage `index` starts: four columns, three 64px gaps. */
function stageOffset(index: number): string {
  return `calc(${index} * (100% + 64px) / 4)`;
}

export function StagesArt() {
  return (
    <InView as="scene">
      <div className="grid grid-cols-4 gap-16">
        {STAGES.map((name, index) => (
          <div
            key={name}
            className="relative flex h-16 items-center gap-3 rounded-lg border border-white/10 ps-4 text-md font-medium whitespace-nowrap text-secondary lg:ps-7"
          >
            <State name={name} className="size-4" />
            {name}
            <span className="lp-lit absolute -inset-px rounded-lg border border-white/30 bg-white/[0.04]" style={at(700 + index * 450)} />
            {index < STAGES.length - 1 ? (
              <span className="absolute left-full h-px w-16 px-4">
                <span className="relative block h-px bg-white/15">
                  <ArrowHead className="-top-[3px] -right-1 rotate-90" />
                </span>
              </span>
            ) : null}
          </div>
        ))}
      </div>

      {/* The trunk stands under the first stage's icon; each branch is one box
          with its bottom and right edges drawn. Solid colours, because the
          branches lie on top of each other along the way. */}
      <div className="relative h-36">
        <div className="absolute inset-y-4 left-6 w-px lg:left-9 bg-quaternary">
          <ArrowHead className="-top-1 left-1/2 -translate-x-1/2" />
          <ArrowHead className="-bottom-1 left-1/2 -translate-x-1/2 rotate-180" />
        </div>
        {STAGES.map((name, index) => (
          <div
            key={name}
            className={cx('absolute top-4 left-6 h-16 lg:left-9', index > 0 && 'rounded-br-xl border-r border-b border-(--color-bg-quaternary)')}
            style={{ width: index === 0 ? 1 : stageOffset(index) }}
          >
            {index > 0 ? <ArrowHead className="-top-1 -right-[4.5px]" /> : null}
            <span className="lp-pulse absolute inset-0" style={at(index * 450)}>
              <span className="absolute -right-[3px] -bottom-[3px] size-[5px] rounded-full bg-white shadow-[0_0_10px_2px_rgb(255_255_255/0.5)]" />
            </span>
          </div>
        ))}
      </div>
    </InView>
  );
}

/* ------------------------------------------------------------------ */
/* Product: an issue, a stack of documents, a list of views.           */
/* ------------------------------------------------------------------ */

/** The frame a picture sits in, cut off by its cell and fading as it goes. */
function Crop({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <InView as="scene" className={cx('relative h-full mask-b-from-65%', className)}>
      {children}
    </InView>
  );
}

function CheckLine({ done, children }: { done: boolean; children: ReactNode }) {
  return (
    <span className="flex items-center gap-2.5 text-sm text-secondary">
      <span
        className={cx(
          'grid size-3.5 shrink-0 place-items-center rounded-[4px]',
          done ? 'bg-brand-solid text-white' : 'border border-primary',
        )}
      >
        {done ? <IconCheck className="size-3" /> : null}
      </span>
      {children}
    </span>
  );
}

function CommentLine({ name, when, children, ms }: { name: string; when: string; children: ReactNode; ms: number }) {
  return (
    <div className="lp-step rounded-lg border border-secondary_alt bg-secondary px-3.5 py-2.5" style={at(ms)}>
      <span className="flex items-center gap-2 text-sm font-medium text-primary">
        <Assignee name={name} /> {name}
        <span className="text-xs font-normal text-tertiary">{when}</span>
      </span>
      <p className="mt-1.5 ps-[26px] text-sm text-secondary">{children}</p>
    </div>
  );
}

export function IssueArt() {
  return (
    <Crop className="max-md:mask-r-from-70% lg:mask-r-from-70%">
      <Panel className="absolute top-14 left-6 w-[480px] md:left-8 md:max-lg:w-[calc(100%-64px)]">
        <PageBar
          className="static bg-transparent"
          crumbHeading={false}
          crumbs={[WEB_APP, { label: <span className="text-tertiary">WEB-127</span> }]}
        />
        <div className="flex flex-col gap-4 p-4.5">
          <span className="text-xl font-semibold text-primary">Rate-limit invitations</span>
          <span className="flex items-center gap-4 text-sm font-medium text-secondary">
            <span className="flex items-center gap-2">
              <State name="Todo" /> Todo
            </span>
            <span className="flex items-center gap-2">
              <PriorityIcon priority={Priority.URGENT} /> Urgent
            </span>
            <span className="flex items-center gap-2">
              <Assignee name="Mira Khan" /> Mira Khan
            </span>
          </span>
          <span className="flex flex-col gap-2" data-trigger>
            <CheckLine done>Count per address, not per person</CheckLine>
            <CheckLine done={false}>Say when to try again</CheckLine>
          </span>
          <CommentLine name="Jon Tate" when="2h ago" ms={350}>
            Ten an hour is plenty.
          </CommentLine>
          <CommentLine name="Mira Khan" when="1h ago" ms={750}>
            Agreed. Writing it down.
          </CommentLine>
        </div>
      </Panel>
    </Crop>
  );
}

function PageSheet({ children, className, style }: { children?: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <div
      style={style}
      className={cx(
        'absolute top-16 left-1/2 -ms-[130px] h-[300px] w-[260px] rounded-xl bg-raised bg-linear-to-br from-white/[0.07] to-transparent to-60% p-6 shadow-2xl ring-1 ring-white/12',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function DocumentArt() {
  return (
    <Crop>
      <PageSheet className="lp-fan opacity-40" style={{ transform: 'rotate(-8deg)', '--from': '8deg' } as CSSProperties} />
      <PageSheet className="lp-fan opacity-70" style={{ transform: 'rotate(-4deg)', '--from': '4deg' } as CSSProperties} />
      <PageSheet>
        <IconDocument className="size-6 text-status-success" />
        <span className="mt-5 block text-lg font-semibold text-primary">Release runbook</span>
        <span className="block text-xs text-tertiary">Mira Khan · {dateLabel(-1)}</span>
        <span className="mt-5 block text-sm font-semibold text-primary">Before you deploy</span>
        <span className="mt-2.5 flex flex-col gap-2">
          <CheckLine done>Tag the build</CheckLine>
          <CheckLine done>Run the migrations</CheckLine>
          <CheckLine done={false}>Tell support</CheckLine>
        </span>
      </PageSheet>
    </Crop>
  );
}

const VIEWS: Array<{ name: string; by: string; created: number; private?: boolean }> = [
  { name: 'Urgent and unassigned', by: 'Ada Okonkwo', created: -40 },
  { name: 'Waiting on review', by: 'Jon Tate', created: -31 },
  { name: 'My open issues', by: 'Mira Khan', created: -22, private: true },
  { name: 'Security', by: 'Mira Khan', created: -12 },
  { name: 'Bugs', by: 'Ada Okonkwo', created: -9 },
];

export function ViewsArt() {
  return (
    <Crop className="max-md:mask-r-from-70% lg:mask-r-from-70%">
      <Panel className="absolute top-14 left-6 w-[480px] md:left-8 md:max-lg:w-[calc(100%-64px)]">
        <PageBar className="static bg-transparent" crumbHeading={false} crumbs={[WEB_APP, { label: 'Views' }]} />
        <div className="flex flex-col py-2" data-trigger>
          {VIEWS.map((view, index) => (
            <div key={view.name} className="lp-step mx-2 flex h-11 items-center gap-3 px-2.5" style={at(150 + index * 110)}>
              <IconViews className="size-4 text-tertiary" />
              <span className="truncate text-sm font-medium text-primary">{view.name}</span>
              {view.private ? (
                <span className="rounded-full border border-secondary px-2 py-px text-[0.6875rem] text-tertiary">Private</span>
              ) : null}
              <span className="ms-auto shrink-0 text-xs text-tertiary">
                {view.by} · {dateLabel(view.created)}
              </span>
            </div>
          ))}
        </div>
      </Panel>
    </Crop>
  );
}

/* ------------------------------------------------------------------ */
/* Agents: a session and the issue it leaves behind; how to connect.   */
/* ------------------------------------------------------------------ */

/** The session's beats; the issue behind it fills in on the same clock. */
const FILED = 600;
const MOVED = 1600;
const COMMENTED = 2600;

export function AgentArt() {
  return (
    <Crop className="mask-b-from-80%">
      <Panel className="absolute top-14 left-8 h-[520px] w-[560px] max-md:hidden lg:left-14">
        <PageBar
          className="static bg-transparent"
          crumbHeading={false}
          crumbs={[WEB_APP, { label: 'Issues' }, { label: <span className="text-tertiary">WEB-140</span> }]}
        />
        <div className="flex flex-col gap-5 p-6">
          <div className="lp-step flex flex-col gap-3" style={at(FILED + 350)}>
            <span className="text-xl font-semibold text-primary">CSV export times out</span>
            <div className="flex items-center gap-x-5 text-sm font-medium text-secondary">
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
            <CommentLine name="Mira Khan" when="just now" ms={COMMENTED + 350}>
              The whole file is built in memory first.
            </CommentLine>
          </div>
        </div>
      </Panel>

      <div
        className="absolute top-10 right-6 left-6 md:top-[196px] md:left-auto md:w-[440px] lg:right-10 lg:w-[460px]"
        data-trigger
      >
        <Terminal>
          <Prompt>CSV export times out on big projects. File it, take it, and write down the cause.</Prompt>
          <ToolCall name="create_ticket" args='"CSV export times out"' result="WEB-140 · Todo" ms={FILED} />
          <ToolCall name="move_ticket" args='WEB-140, "In Progress"' result="WEB-140 · In Progress" ms={MOVED} />
          <ToolCall name="create_comment" args='WEB-140, "The whole file…"' result="WEB-140" ms={COMMENTED} />
          <p className="lp-step text-primary" style={at(COMMENTED + 650)}>
            <span className="text-tertiary">●</span> Filed, started, and the cause is in the comments.
          </p>
        </Terminal>
      </div>
    </Crop>
  );
}

/** Real tool names, from `src/lib/mcp.ts`. */
const TOOLS = [
  'create_ticket',
  'move_ticket',
  'create_comment',
  'search_tickets',
  'get_board',
  'create_document',
  'add_challenge',
  'create_reminder',
  'list_views',
  'update_ticket',
  'get_ticket',
  'create_board',
  'create_label',
  'get_document',
  'list_challenges',
  'create_view',
  'move_document',
  'list_reminders',
  'update_document',
  'create_recurring_ticket',
];

export function ConnectArt() {
  return (
    <Crop className="px-6 pt-14 md:px-8">
      <div className="rounded-xl bg-app p-5 font-mono text-xs leading-6 text-tertiary ring-1 ring-white/10">
        <p className="text-secondary">claude mcp add \</p>
        <p className="ps-[2ch]">--transport http flone \</p>
        <p className="ps-[2ch]">https://&lt;your-flone&gt;/api/mcp \</p>
        <p className="ps-[2ch]">--header &quot;Authorization:</p>
        <p className="ps-[2ch]">Bearer &lt;your-token&gt;&quot;</p>
      </div>
      <div className="mt-6 flex flex-wrap gap-2" data-trigger>
        {TOOLS.map((tool, index) => (
          <span
            key={tool}
            className="lp-step rounded-md bg-white/[0.04] px-2.5 py-1.5 font-mono text-xs text-secondary ring-1 ring-white/8"
            style={at(200 + index * 60)}
          >
            {tool}
          </span>
        ))}
      </div>
    </Crop>
  );
}

/* ------------------------------------------------------------------ */
/* Plan: a cycle whose chart draws itself, and work that repeats.      */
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
      { id: 'WEB-112', title: 'Smoke-test every tool', priority: Priority.LOW, label: CORE, assignee: 'Mira Khan', updated: -3 },
    ],
  },
];

function CycleRow({ row, state }: { row: Row; state: StateName }) {
  return (
    <div className="mx-2 flex h-11 items-center gap-2 rounded-md ps-3.5 pe-3">
      <PriorityIcon priority={row.priority} />
      <span className="min-w-[62px] shrink-0 text-sm whitespace-nowrap text-tertiary tabular-nums">{row.id}</span>
      <State name={state} />
      <span className="min-w-0 flex-1 truncate ps-1 text-sm font-medium text-primary">{row.title}</span>
      <span className="hidden min-[87.5rem]:flex">
        <Chip color={row.label.color}>{row.label.name}</Chip>
      </span>
      <span className="ms-1.5 flex">
        <Assignee name={row.assignee} />
      </span>
      <span className="hidden w-12 text-right text-xs text-tertiary tabular-nums min-[87.5rem]:block">
        {dateLabel(row.updated)}
      </span>
    </div>
  );
}

export function CycleArt() {
  const startsAt = daysFromNow(-DAYS_IN);
  const endsAt = new Date(startsAt.getTime() + CYCLE_DAYS * DAY_MS);
  const open = CYCLE_GROUPS.filter((group) => group.state !== 'Done').reduce((sum, group) => sum + group.count, 0);
  const scope = open + COMPLETED_ON.length;

  return (
    <Crop className="px-6 pt-14 mask-b-from-75% md:px-8 lg:px-14">
      <Panel>
        <PageBar
          className="static bg-transparent"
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
            className="m-2 flex shrink-0 flex-col gap-5 rounded-lg border border-secondary_alt bg-secondary p-4 md:w-[264px]"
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
              <div key={group.state} className="lp-step" style={at(index * 140)}>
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
    </Crop>
  );
}

/** A template's date goes on the end of each issue's title, as the app writes it. */
const SPAWNED = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function RecurringArt() {
  return (
    <Crop className="px-6 pt-14 md:px-8">
      <Panel className="p-5">
        <span className="flex items-center gap-2.5 text-md font-semibold text-primary">
          <IconRepeat className="size-4 text-tertiary" /> Backup restore test
        </span>
        <div className="mt-5 grid grid-cols-2 gap-3">
          {[
            ['Repeats', 'Every week'],
            ['Assign to', 'Ada Okonkwo'],
          ].map(([label, value]) => (
            <span key={label} className="flex min-w-0 flex-col gap-1.5">
              <span className="text-xs text-tertiary">{label}</span>
              <span className="flex h-9 items-center justify-between gap-2 rounded-lg border border-primary px-3 text-sm whitespace-nowrap text-primary">
                {value} <IconChevronDown className="size-3 shrink-0 text-tertiary" />
              </span>
            </span>
          ))}
        </div>
      </Panel>
      <div className="flex flex-col gap-2 pt-7" data-trigger>
        {[-1, -8, -15, -22, -29].map((days, index, all) => (
          <div
            key={days}
            className="lp-step relative flex h-11 items-center gap-2.5 rounded-lg border border-secondary bg-raised px-3 text-sm"
            style={at(200 + (all.length - 1 - index) * 320)}
          >
            <State name={days === -1 ? 'Todo' : 'Done'} />
            <span className="min-w-0 truncate font-medium text-primary">
              Backup restore test — {SPAWNED.format(daysFromNow(days))}
            </span>
          </div>
        ))}
      </div>
    </Crop>
  );
}

/* ------------------------------------------------------------------ */
/* Today: Daily Challenges, and the command menu.                      */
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
      <span className="flex items-center gap-2 text-xs whitespace-nowrap text-tertiary">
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

export function TodayArt() {
  return (
    <Crop className="px-6 pt-14 mask-b-from-80% md:px-8 lg:px-14">
      <Panel>
        <PageBar
          className="static bg-transparent"
          crumbHeading={false}
          crumbs={[{ label: 'Daily Challenges', icon: <IconTarget className="size-3.5 text-tertiary" /> }]}
        />
        <div className="flex flex-col gap-6 p-4 md:px-4.5">
          <div className="grid gap-2 md:grid-cols-3" data-trigger>
            <ChallengeColumn name="To-do" color="gray" count={<Swap was={1} now={2} ms={PRESSED + 350} />}>
              <ChallengeCard card={CHALLENGES.todo} />
              <div className="lp-step" style={at(PRESSED + 350)}>
                <ChallengeCard card={PICKED} />
              </div>
            </ChallengeColumn>
            <ChallengeColumn name="In Progress" color="warning" count={1} className="max-md:hidden">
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
    </Crop>
  );
}

/** The command menu's own entries and shortcuts, `src/app/(app)/command-menu.tsx`. */
const COMMANDS: Array<{ icon: IconComponent; label: string; keys: string[] }> = [
  { icon: IconCompose, label: 'Create new issue in Web app', keys: ['C'] },
  { icon: IconIssues, label: 'Go to active issues', keys: ['G', 'A'] },
  { icon: IconCycle, label: 'Go to current cycle', keys: ['G', 'V'] },
  { icon: IconBoard, label: 'Go to boards', keys: ['G', 'K'] },
  { icon: IconDocument, label: 'Go to documents', keys: ['G', 'D'] },
  { icon: IconWorkspaces, label: 'Go to workspaces', keys: ['G', 'W'] },
  { icon: IconTarget, label: 'Go to daily challenges', keys: ['G', 'T'] },
  { icon: IconBell, label: 'Go to reminders', keys: ['G', 'R'] },
];

export function CommandArt() {
  return (
    <Crop className="px-6 pt-14 md:px-8">
      <Panel className="bg-elevated">
        <span className="flex h-14 items-center border-b border-secondary px-5 text-md text-tertiary">
          Type a command or search…
        </span>
        <div className="relative p-2" data-trigger>
          {/* The highlight walks down two rows, as the arrow key moves it. */}
          <span className="lp-walk absolute inset-x-2 top-2 h-10 translate-y-20 rounded-md bg-elevated_hover" />
          {COMMANDS.map(({ icon: Icon, label, keys }) => (
            <span key={label} className="relative flex h-10 items-center gap-3 px-3 text-sm text-secondary">
              <Icon className="size-4 text-tertiary" />
              <span className="flex-1">{label}</span>
              <span className="flex items-center gap-1 text-[0.6875rem] text-tertiary">
                {keys.map((key, index) => (
                  <span key={key} className="flex items-center gap-1">
                    {index > 0 ? 'then' : null}
                    <kbd className="grid h-5 min-w-5 place-items-center rounded border border-secondary_alt bg-tertiary px-1 font-body font-medium">
                      {key}
                    </kbd>
                  </span>
                ))}
              </span>
            </span>
          ))}
        </div>
      </Panel>
    </Crop>
  );
}
