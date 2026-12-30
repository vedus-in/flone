/**
 * Asserts the four things in this model that rot silently.
 *
 *   1. State TYPE -> tab and group mapping. The type is what decides which tab
 *      an issue appears under and whether it counts as done. A sixth state type
 *      added to the Prisma enum without touching `TAB_STATE_TYPES` would fall
 *      out of every tab and the issue would simply vanish from the UI.
 *
 *   2. The migration's name -> type inference. The SQL in
 *      `20260805000000_linear_project_workspace` has to duplicate
 *      `inferStateType` because it runs before any application code exists.
 *      Nothing but this check stops the two drifting.
 *
 *   3. Cycle arithmetic. Cycles are materialized lazily with
 *      `createMany({ skipDuplicates })`, which is only idempotent because
 *      `cycleNumberAt` is an exact inverse of `cycleWindow` and consecutive
 *      windows tile without gap or overlap. If that stops holding, the same
 *      sprint gets two rows and every burndown splits in half.
 *
 *   4. The organization's Issues page. Its groups and columns are state TYPES,
 *      because a view spanning projects has no state id that means the same
 *      thing twice: a type in no group is an issue that exists and is listed
 *      nowhere. And the whole view lives in the query string, so a filter the
 *      parser reads but the link builder drops comes undone on the next click.
 *
 *   5. Recurring ticket occurrence arithmetic. The tick advances a template
 *      with the value `nextOccurrence` returns, so a result that is not
 *      STRICTLY after `after` is a duplication loop: the row stays due and every tick
 *      spawns another copy of the same ticket onto the board. MONTHLY adds a
 *      second way to fail silently -- every occurrence must be derived from
 *      the immutable anchor, never the previous occurrence, or a template
 *      anchored past the 28th clamps once in February and never lets go, a
 *      bug invisible until the second month after the first short one.
 *      WEEKDAYS must roll on the template's OWN wall clock, not the server's,
 *      or a template on the far side of the date line spawns on the wrong
 *      days with nothing in the UI able to tell you. None of this fails a
 *      type, a page or a query -- it is a board quietly growing duplicate
 *      tickets, or a review nobody notices went missing.
 *
 *   6. Project visibility. `visibleProject` in `src/lib/authz.ts` is the ONE
 *      predicate deciding who may see a project, and it works by being in every
 *      project-rooted `where`. A new loader that spells the old organization
 *      membership check out by hand instead compiles, type-checks, renders, and
 *      quietly serves private projects to the whole organization -- nothing
 *      fails, because a read returning MORE rows than it should looks exactly
 *      like a read that works. So the check is textual: the old hand-written
 *      shape must not reappear outside `authz.ts`, and the caller's scope must
 *      keep being spread FIRST inside the predicate, or an `organization`
 *      clause passed in silently overwrites the membership one.
 *
 * Runs on plain Node — 22 strips the types. No test framework, no fixtures:
 *
 *   node scripts/check-model.ts
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import {
  ISSUE_TABS,
  STATE_GROUP_RANK,
  STATE_TYPE_GROUPS,
  TAB_STATE_TYPES,
  arrangeColumns,
  inferStateType,
  isAbandoned,
  isDone,
  isOpen,
  isStockStateName,
  sortStatesForBoard,
  sortStatesForList,
  stampsFor,
} from '../src/lib/model.ts';
import {
  cycleAnchor,
  cycleNumberAt,
  cycleProgress,
  cycleWindow,
  isoWeekday,
  DAY_MS,
} from '../src/lib/cycle-math.ts';
import { placeDropped, positionWrites } from '../src/lib/focus.ts';
import {
  VIEW_TABS,
  VIEW_TAB_TYPES,
  issueKeyOf,
  issueViewQuery,
  parseIssueView,
} from '../src/lib/issue-view.ts';
import {
  MAX_TZ_OFFSET_MINUTES,
  TICKET_REPEAT_LABEL,
  dueDateFor,
  formatDateStamp,
  formatLocalDateTime,
  formatOffset,
  formatWhen,
  nextOccurrence,
  rollToWeekday,
  stepClock,
  toInstant,
  typeClockDigit,
} from '../src/lib/schedule-math.ts';

const ALL_TYPES = ['BACKLOG', 'UNSTARTED', 'STARTED', 'COMPLETED', 'CANCELED'] as const;
let checks = 0;

function ok(what: string, run: () => void) {
  run();
  checks += 1;
  console.log(`  ok  ${what}`);
}

console.log('\nstate types');

ok('every state type falls under at least one tab', () => {
  for (const type of ALL_TYPES) {
    const tabs = ISSUE_TABS.filter((tab) => TAB_STATE_TYPES[tab].includes(type));
    assert.ok(
      tabs.length > 0,
      `${type} appears in no tab, so issues in it would be invisible everywhere`,
    );
  }
});

ok('"all" really means all', () => {
  for (const type of ALL_TYPES) {
    assert.ok(TAB_STATE_TYPES.all.includes(type), `${type} missing from the All issues tab`);
  }
});

ok('active is exactly unstarted + started', () => {
  assert.deepEqual([...TAB_STATE_TYPES.active].sort(), ['STARTED', 'UNSTARTED']);
});

ok('backlog is exactly backlog', () => {
  assert.deepEqual([...TAB_STATE_TYPES.backlog], ['BACKLOG']);
});

ok('active and backlog do not overlap', () => {
  const overlap = TAB_STATE_TYPES.active.filter((type) => TAB_STATE_TYPES.backlog.includes(type));
  assert.deepEqual(overlap, [], 'an issue would appear under two tabs at once');
});

ok('the group rank is a total order over every type', () => {
  const ranks = ALL_TYPES.map((type) => STATE_GROUP_RANK[type]);
  assert.equal(new Set(ranks).size, ALL_TYPES.length, 'two types share a rank');
  for (const rank of ranks) assert.equal(typeof rank, 'number');
});

ok('work in flight sorts above the backlog in a list', () => {
  assert.ok(STATE_GROUP_RANK.STARTED < STATE_GROUP_RANK.UNSTARTED);
  assert.ok(STATE_GROUP_RANK.UNSTARTED < STATE_GROUP_RANK.BACKLOG);
  assert.ok(STATE_GROUP_RANK.BACKLOG < STATE_GROUP_RANK.COMPLETED);
});

ok('canceled is neither done nor open', () => {
  assert.equal(isDone('CANCELED'), false, 'a canceled issue must not inflate a burndown');
  assert.equal(isOpen('CANCELED'), false, 'a canceled issue must not roll into the next cycle');
  assert.equal(isAbandoned('CANCELED'), true);
});

ok('completed is done, everything else open', () => {
  assert.equal(isDone('COMPLETED'), true);
  for (const type of ['BACKLOG', 'UNSTARTED', 'STARTED'] as const) {
    assert.equal(isOpen(type), true, `${type} must count as outstanding work`);
    assert.equal(isDone(type), false);
  }
});

ok('list order and board order genuinely differ', () => {
  const states = [
    { id: 'a', name: 'Backlog', type: 'BACKLOG' as const, position: 0 },
    { id: 'b', name: 'Todo', type: 'UNSTARTED' as const, position: 1 },
    { id: 'c', name: 'In Progress', type: 'STARTED' as const, position: 2 },
    { id: 'd', name: 'Done', type: 'COMPLETED' as const, position: 3 },
  ];
  assert.deepEqual(
    sortStatesForBoard(states).map((s) => s.name),
    ['Backlog', 'Todo', 'In Progress', 'Done'],
    'a board reads left to right from the backlog',
  );
  assert.deepEqual(
    sortStatesForList(states).map((s) => s.name),
    ['In Progress', 'Todo', 'Backlog', 'Done'],
    'a list leads with what is moving',
  );
});

ok('sorting does not mutate its input', () => {
  const states = [
    { id: 'b', name: 'Todo', type: 'UNSTARTED' as const, position: 1 },
    { id: 'a', name: 'Backlog', type: 'BACKLOG' as const, position: 0 },
  ];
  sortStatesForList(states);
  assert.equal(states[0].name, 'Todo', 'sortStatesForList sorted in place');
});

/* -------------------------------------------------------------------------- */

console.log('\nlifecycle stamps');

const T0 = new Date('2026-01-01T00:00:00Z');
const NOW = new Date('2026-08-05T12:00:00Z');
const BLANK = { startedAt: null, completedAt: null };

ok('entering a COMPLETED state stamps both, once', () => {
  const first = stampsFor('COMPLETED', BLANK, NOW);
  assert.equal(first.completedAt?.getTime(), NOW.getTime());
  assert.equal(first.startedAt?.getTime(), NOW.getTime(), 'work that finishes must have started');

  // Re-entering Done must NOT move the stamp, or a burndown jumps every time
  // somebody toggles a state twice.
  const again = stampsFor('COMPLETED', { startedAt: T0, completedAt: T0 }, NOW);
  assert.equal(again.completedAt?.getTime(), T0.getTime());
  assert.equal(again.startedAt?.getTime(), T0.getTime());
});

ok('reopening into STARTED withdraws the completion', () => {
  const stamps = stampsFor('STARTED', { startedAt: T0, completedAt: T0 }, NOW);
  assert.equal(stamps.completedAt, null, 'reopened work is not complete');
  assert.equal(stamps.startedAt?.getTime(), T0.getTime(), 'the original start survives');
});

ok('cancelling keeps the start but is not a completion', () => {
  const stamps = stampsFor('CANCELED', { startedAt: T0, completedAt: T0 }, NOW);
  assert.equal(stamps.startedAt?.getTime(), T0.getTime());
  assert.equal(stamps.completedAt, null, 'a canceled issue must never read as completed');
});

ok('going back to the backlog clears both stamps', () => {
  for (const type of ['BACKLOG', 'UNSTARTED'] as const) {
    const stamps = stampsFor(type, { startedAt: T0, completedAt: T0 }, NOW);
    assert.deepEqual(stamps, BLANK, `${type} must reset the lifecycle`);
  }
});

ok('a completed issue always carries the stamp the burndown reads', () => {
  for (const type of ALL_TYPES) {
    const stamps = stampsFor(type, BLANK, NOW);
    assert.equal(
      stamps.completedAt !== null,
      isDone(type),
      `completedAt must be set exactly when isDone(${type})`,
    );
  }
});

/* -------------------------------------------------------------------------- */

console.log('\nmigration name inference');

const NAMES: Array<[string, (typeof ALL_TYPES)[number]]> = [
  ['Backlog', 'BACKLOG'],
  ['Product backlog', 'BACKLOG'],
  ['To Do', 'UNSTARTED'],
  ['todo', 'UNSTARTED'],
  ['Open', 'UNSTARTED'],
  ['Triage', 'UNSTARTED'],
  ['In Progress', 'STARTED'],
  ['In Review', 'STARTED'],
  ['Blocked', 'STARTED'],
  ['Done', 'COMPLETED'],
  ['Completed', 'COMPLETED'],
  ['Closed', 'COMPLETED'],
  ['Shipped', 'COMPLETED'],
  ['Canceled', 'CANCELED'],
  ['Cancelled', 'CANCELED'],
  ['Duplicate', 'CANCELED'],
];

ok('inferStateType maps the names the migration will meet', () => {
  for (const [name, expected] of NAMES) {
    assert.equal(inferStateType(name), expected, `"${name}" should infer ${expected}`);
  }
});

ok('an unrecognised name lands in STARTED, not hidden in a backlog', () => {
  assert.equal(inferStateType('Zzzz'), 'STARTED');
  assert.equal(inferStateType(''), 'STARTED');
});

ok('every id the migration mints survives zod .cuid()', () => {
  // Comments are stripped first: the migration's own prose explains why a bare
  // `gen_random_uuid()` is wrong, and scanning the raw text would flag that
  // explanation as the very thing it warns about.
  const sql = readFileSync(
    'prisma/migrations/20260805000000_linear_project_workspace/migration.sql',
    'utf8',
  )
    .replace(/^\s*--.*$/gm, '')
    .replace(/\/\*[\s\S]*?\*\//g, '');

  // The migration has to mint its own ids: `cuid()` is a client-side Prisma
  // default. But every Server Action validates ids with zod's `.cuid()`, so a
  // bare `gen_random_uuid()` produces rows the UI can READ and no action can
  // ever WRITE — the failure looks like a validation error on a form the user
  // never filled in. Every generator must therefore be wrapped.
  const total = [...sql.matchAll(/gen_random_uuid\(\)/g)].length;
  const wrapped = [...sql.matchAll(/'c' \|\| replace\(gen_random_uuid\(\)::text, '-', ''\)/g)].length;
  assert.ok(total > 0, 'the migration mints no ids at all — has it been rewritten?');
  assert.equal(
    wrapped,
    total,
    `${total - wrapped} raw gen_random_uuid() call(s) would produce ids no Server Action accepts`,
  );

  // And the shape that wrapper produces really does pass, checked against the
  // actual validator rather than a hand-copied regex.
  const simulated = 'c' + '0123456789abcdef0123456789abcdef';
  assert.ok(
    z.string().cuid().safeParse(simulated).success,
    'the migration id shape no longer satisfies the id validator',
  );
  assert.ok(
    !z.string().cuid().safeParse('0123456789ab-cdef').success,
    'sanity: a hyphenated uuid must still be rejected',
  );
});

ok('the migration SQL uses the same keywords', () => {
  const sql = readFileSync(
    'prisma/migrations/20260805000000_linear_project_workspace/migration.sql',
    'utf8',
  ).toLowerCase();

  // Every keyword `inferStateType` branches on must appear in the SQL's CASE,
  // or the two will classify the same column name differently.
  const keywords = [
    'backlog',
    'cancel',
    'duplicate',
    'done',
    'complete',
    'closed',
    'shipped',
    'to do',
    'todo',
    'triage',
  ];
  for (const keyword of keywords) {
    assert.ok(sql.includes(keyword), `migration SQL never mentions "${keyword}"`);
  }
});

/* -------------------------------------------------------------------------- */

console.log('\ncycle arithmetic');

const MONDAY = 1;

ok('the anchor lands on the requested weekday', () => {
  for (let day = 1; day <= 7; day += 1) {
    for (let offset = 0; offset < 14; offset += 1) {
      const from = new Date(Date.UTC(2026, 0, 1 + offset, 13, 45));
      const anchor = cycleAnchor(from, day);
      assert.equal(isoWeekday(anchor), day, `anchor for weekday ${day} landed wrong`);
      assert.ok(anchor.getTime() >= Date.UTC(2026, 0, 1 + offset), 'anchor moved backwards');
      assert.ok(
        anchor.getTime() - Date.UTC(2026, 0, 1 + offset) < 7 * DAY_MS,
        'anchor skipped a whole week ahead',
      );
    }
  }
});

ok('the anchor is UTC midnight', () => {
  const anchor = cycleAnchor(new Date('2026-08-05T23:59:59.999Z'), MONDAY);
  assert.equal(anchor.getUTCHours(), 0);
  assert.equal(anchor.getUTCMinutes(), 0);
  assert.equal(anchor.getUTCSeconds(), 0);
  assert.equal(anchor.getUTCMilliseconds(), 0);
});

ok('consecutive windows tile with no gap and no overlap', () => {
  for (const weeks of [1, 2, 3, 4, 8]) {
    const anchor = cycleAnchor(new Date('2026-01-01T00:00:00Z'), MONDAY);
    for (let n = 1; n < 40; n += 1) {
      const a = cycleWindow(anchor, weeks, n);
      const b = cycleWindow(anchor, weeks, n + 1);
      assert.equal(
        a.endsAt.getTime(),
        b.startsAt.getTime(),
        `a ${weeks}-week cycle ${n} does not meet ${n + 1}`,
      );
      assert.equal(a.endsAt.getTime() - a.startsAt.getTime(), weeks * 7 * DAY_MS);
    }
  }
});

ok('cycleNumberAt inverts cycleWindow — the idempotency invariant', () => {
  for (const weeks of [1, 2, 3, 4]) {
    const anchor = cycleAnchor(new Date('2025-03-17T00:00:00Z'), MONDAY);
    for (let n = 1; n < 60; n += 1) {
      const { startsAt, endsAt } = cycleWindow(anchor, weeks, n);
      assert.equal(cycleNumberAt(anchor, weeks, startsAt), n, `start of cycle ${n} resolved wrong`);
      // The window is half-open, so the last instant inside it is still cycle n
      // and the first instant of the next is n+1. Getting this off by one is how
      // a project ends up with two rows for the same fortnight.
      assert.equal(cycleNumberAt(anchor, weeks, new Date(endsAt.getTime() - 1)), n);
      assert.equal(cycleNumberAt(anchor, weeks, endsAt), n + 1);
    }
  }
});

ok('anything before the anchor is cycle 1, never 0 or negative', () => {
  const anchor = cycleAnchor(new Date('2026-06-01T00:00:00Z'), MONDAY);
  assert.equal(cycleNumberAt(anchor, 2, new Date('2020-01-01T00:00:00Z')), 1);
  assert.equal(cycleNumberAt(anchor, 2, new Date(anchor.getTime() - 1)), 1);
});

ok('a cycle spanning a DST changeover is still exactly N days', () => {
  // Europe/London springs forward on 2026-03-29. In UTC that must not matter --
  // which is the entire reason this arithmetic is UTC-only.
  const anchor = cycleAnchor(new Date('2026-03-23T00:00:00Z'), MONDAY);
  const window = cycleWindow(anchor, 2, 1);
  assert.equal((window.endsAt.getTime() - window.startsAt.getTime()) / DAY_MS, 14);
});

ok('progress is clamped to [0, 1]', () => {
  const window = { startsAt: new Date('2026-08-03T00:00:00Z'), endsAt: new Date('2026-08-17T00:00:00Z') };
  assert.equal(cycleProgress(window, new Date('2026-07-01T00:00:00Z')), 0);
  assert.equal(cycleProgress(window, new Date('2026-08-10T00:00:00Z')), 0.5);
  assert.equal(cycleProgress(window, new Date('2027-01-01T00:00:00Z')), 1);
});

ok('a zero-length window reports complete rather than dividing by zero', () => {
  const instant = new Date('2026-08-03T00:00:00Z');
  assert.equal(cycleProgress({ startsAt: instant, endsAt: instant }, instant), 1);
});

console.log('\norganization issues');

/** What the page sees after following a link: the query string, parsed again. */
const follow = (query: string, remembered?: string) =>
  parseIssueView(Object.fromEntries(new URLSearchParams(query)), remembered);

ok('every state type has exactly one group, and a tab that shows it', () => {
  for (const type of ALL_TYPES) {
    const groups = STATE_TYPE_GROUPS.filter((group) => group.type === type);
    assert.equal(groups.length, 1, `${type} has ${groups.length} groups`);
  }
  // The tabs a person lands on and narrows to their own show everything.
  for (const tab of ['all', 'focus', 'mine'] as const) {
    assert.deepEqual([...VIEW_TAB_TYPES[tab]].sort(), [...ALL_TYPES].sort());
  }
});

ok('a state is named on its row only when the heading does not already say it', () => {
  for (const { type, name } of STATE_TYPE_GROUPS) assert.ok(isStockStateName({ name, type }));
  assert.equal(isStockStateName({ name: 'In Review', type: 'STARTED' }), false);
  // The right words on the wrong type are still worth showing.
  assert.equal(isStockStateName({ name: 'Done', type: 'STARTED' }), false);
});

ok('every filter survives a round trip through its own link', () => {
  const view = follow('tab=mine&project=p1&workspace=w1&assignee=u1&priority=URGENT&q=a+%26+b');
  assert.deepEqual(follow(issueViewQuery(view)), view);
  // Changing one leaves the rest, and null takes one off.
  assert.deepEqual(follow(issueViewQuery(view, { priority: 'LOW' })), { ...view, priority: 'LOW' });
  assert.deepEqual(follow(issueViewQuery(view, { project: null })), { ...view, projectId: null });
  for (const tab of VIEW_TABS) assert.equal(follow(issueViewQuery(view, { tab })).tab, tab);
  assert.equal(issueViewQuery(follow('')), '');
});

ok('junk in the address or the cookie falls back instead of failing', () => {
  const plain = follow('');
  assert.deepEqual([plain.tab, plain.layout, plain.grouping], ['all', 'list', 'status']);
  assert.deepEqual(follow('tab=nope&priority=9&layout=x&group=__proto__&q=+', '.'), plain);
  assert.deepEqual(follow('', 'toString.constructor'), plain);
});

ok('layout and grouping come from the link first, then from what was remembered', () => {
  const remembered = follow('', 'board.project');
  assert.deepEqual([remembered.layout, remembered.grouping], ['board', 'project']);
  assert.equal(follow('layout=list', 'board.project').layout, 'list');
  // Other links stay silent about it, or a shared one would impose its layout.
  assert.equal(issueViewQuery(remembered, { tab: 'focus' }), '?tab=focus');
});

ok('an issue ID is recognised, and an ordinary search is not', () => {
  assert.deepEqual(issueKeyOf(' eng-12 '), { key: 'ENG', number: 12 });
  for (const text of ['fix login', 'ENG-', 'ENG-12 crash', '-12', 'E-1', '2FA-1']) {
    assert.equal(issueKeyOf(text), null, text);
  }
});

ok('a reorder numbers by arrangement and writes in id order', () => {
  const writes = positionWrites(['c', 'a', 'b']);
  // Locked ascending by id, so two boards open at once cannot deadlock...
  assert.deepEqual(
    writes.map((write) => write.ticketId),
    ['a', 'b', 'c'],
  );
  // ...while each card keeps the number its place on the board gave it. Sorting
  // before numbering instead would silently alphabetize everyone's board.
  assert.deepEqual(
    writes.map((write) => `${write.ticketId}=${write.position}`),
    ['a=1', 'b=2', 'c=0'],
  );
  assert.deepEqual(positionWrites([]), []);
});

ok('a drop moves one card, and nothing the board was not showing', () => {
  const saved = ['a', 'hidden1', 'b', 'hidden2', 'c'];
  // The filtered column showed a, b, c. Renumbering from those three alone would
  // have thrown both hidden cards out of place.
  const drop = (column: string[], moved: string) => placeDropped(saved, column, moved).join(' ');
  assert.equal(drop(['b', 'a', 'c'], 'a'), 'hidden1 b a hidden2 c');
  assert.equal(drop(['b', 'c', 'a'], 'a'), 'hidden1 b hidden2 c a');
  assert.equal(drop(['c', 'a', 'b'], 'c'), 'c a hidden1 b hidden2');
  // The card above has been unstarred since: the one below still places it.
  assert.equal(drop(['gone', 'c', 'b'], 'c'), 'a hidden1 c b hidden2');
  // Alone in its new column, or no longer on the list itself, nothing moves.
  assert.equal(drop(['b'], 'b'), saved.join(' '));
  assert.equal(drop(['a', 'gone', 'b'], 'gone'), saved.join(' '));
});

ok('an arranged column keeps its order, and what joins it later has a set place', () => {
  // `id:column it was arranged in:number it got there`, all of them in `type`.
  const order = (type: string, ...rows: string[]) =>
    arrangeColumns(
      rows.map((row) => {
        const [id, columnType, columnPosition] = row.split(':');
        return {
          id,
          state: { type },
          columnType: columnType ?? null,
          columnPosition: columnPosition === undefined ? null : Number(columnPosition),
        } as { id: string } & Parameters<typeof arrangeColumns>[0][number];
      }),
    )
      .map((row) => row.id)
      .join(' ');

  // Never dragged: the priority order the query returned, untouched.
  assert.equal(order('UNSTARTED', 'urgent', 'high', 'low'), 'urgent high low');
  // Dragged: the arrangement wins over the priority order it arrives in.
  assert.equal(order('UNSTARTED', 'a:UNSTARTED:2', 'b:UNSTARTED:0', 'c:UNSTARTED:1'), 'b c a');
  // New work waits at the end; newly finished work is what Done opens with.
  assert.equal(order('UNSTARTED', 'new', 'a:UNSTARTED:1', 'b:UNSTARTED:0'), 'b a new');
  assert.equal(order('COMPLETED', 'a:COMPLETED:1', 'new', 'b:COMPLETED:0'), 'new b a');
  // A number from the column it came from says nothing about this one.
  assert.equal(order('STARTED', 'moved:UNSTARTED:0', 'a:STARTED:1', 'b:STARTED:0'), 'b a moved');
});

console.log('\nschedule wall clocks');

const BERLIN_SUMMER = -120;

ok('a form value round-trips through the stored instant', () => {
  // What the user typed is what the email says, from a server in any timezone.
  const instant = toInstant('2026-08-12T09:00', BERLIN_SUMMER);
  assert.equal(instant?.toISOString(), '2026-08-12T07:00:00.000Z');
  assert.equal(formatWhen(instant!, BERLIN_SUMMER), 'Wed 12 Aug, 09:00 (UTC+02:00)');
});

ok('UTC and the far side of the date line both round-trip', () => {
  assert.equal(toInstant('2026-08-12T09:00', 0)?.toISOString(), '2026-08-12T09:00:00.000Z');
  // Chatham Islands: +12:45, and the only common offset that is not a whole hour.
  const chatham = -765;
  const instant = toInstant('2026-08-12T09:00', chatham);
  assert.equal(instant?.toISOString(), '2026-08-11T20:15:00.000Z');
  assert.equal(formatWhen(instant!, chatham), 'Wed 12 Aug, 09:00 (UTC+12:45)');
  assert.equal(formatOffset(0), 'UTC+00:00');
  assert.equal(formatOffset(300), 'UTC-05:00');
});

ok('an impossible date is rejected rather than rolled forward', () => {
  // `Date.UTC` turns 31 February into 3 March without complaint, which would
  // schedule an issue for a day the user did not pick.
  assert.equal(toInstant('2026-02-31T09:00', 0), null);
  assert.equal(toInstant('2026-13-01T09:00', 0), null);
  assert.equal(toInstant('2026-08-12T25:00', 0), null);
  assert.equal(toInstant('2026-08-12', 0), null);
  assert.equal(toInstant('', 0), null);
  assert.equal(toInstant('2026-08-12T09:00:00', 0), null);
});

console.log('\nschedule clock boxes');

ok('arrows wrap at both ends of both units', () => {
  // Wrapping is what makes a time near midnight reachable without 23 presses.
  assert.equal(stepClock(23, 1, 23), 0);
  assert.equal(stepClock(0, -1, 23), 23);
  assert.equal(stepClock(59, 1, 59), 0);
  assert.equal(stepClock(0, -1, 59), 59);
  assert.equal(stepClock(8, 1, 23), 9);
  assert.equal(stepClock(9, -1, 23), 8);
});

ok('typing builds the pair left to right', () => {
  // "1" then "4" is 14 -- not 1, and not 41.
  const first = typeClockDigit(0, 1, false, 23);
  assert.equal(first, 1);
  assert.equal(typeClockDigit(first, 4, true, 23), 14);
});

ok('typing clamps where the arrows wrap', () => {
  // "5" then "9" in the hours box is the latest legal hour, NOT 23:00 + 36h and
  // not a wrap round to 11. Getting this wrong files the issue on the wrong
  // day, which nothing downstream would flag.
  const started = typeClockDigit(0, 5, false, 23);
  assert.equal(started, 5);
  assert.equal(typeClockDigit(started, 9, true, 23), 23);
  // The same pair is perfectly legal in minutes.
  assert.equal(typeClockDigit(typeClockDigit(0, 5, false, 59), 9, true, 59), 59);
  // A lone first digit above the max is clamped too: "9" in hours is 9, but a
  // second "9" cannot take it to 99.
  assert.equal(typeClockDigit(9, 9, true, 23), 23);
});

ok('every reachable value stays inside its unit', () => {
  for (const max of [23, 59]) {
    for (let current = 0; current <= max; current += 1) {
      for (let digit = 0; digit <= 9; digit += 1) {
        for (const continuing of [true, false]) {
          const next = typeClockDigit(current, digit, continuing, max);
          assert.ok(
            Number.isInteger(next) && next >= 0 && next <= max,
            `typing ${digit} on ${current} (max ${max}) produced ${next}`,
          );
        }
      }
      for (const by of [1, -1]) {
        const next = stepClock(current, by, max);
        assert.ok(next >= 0 && next <= max, `stepping ${current} by ${by} produced ${next}`);
      }
    }
  }
});

ok('what the field submits is exactly what the action parses', () => {
  // The round trip that keeps the picker and `localDateTimeSchema` honest: the
  // schema rejects the seconds that CalendarDateTime.toString() would append,
  // so a drift here is a form that cannot be submitted at all.
  const parts = { year: 2026, month: 8, day: 12, hour: 9, minute: 5 };
  const submitted = formatLocalDateTime(parts);
  assert.equal(submitted, '2026-08-12T09:05');
  assert.ok(toInstant(submitted, 0) !== null, 'the action would reject its own form value');
  assert.equal(toInstant(submitted, 0)?.toISOString(), '2026-08-12T09:05:00.000Z');
  // Single digits pad, and a year below 1000 still fills four columns.
  assert.equal(
    formatLocalDateTime({ year: 999, month: 1, day: 2, hour: 3, minute: 4 }),
    '0999-01-02T03:04',
  );
});

/* -------------------------------------------------------------------------- */
/* Recurring ticket occurrence arithmetic                                      */
/*                                                                             */
/* `nextOccurrence` is the whole no-duplicate guarantee for RecurringTicket --  */
/* see item 5 in the header for what each property below protects against.     */
/* -------------------------------------------------------------------------- */

console.log('\nrecurring tickets');

const TICKET_REPEATS = ['DAILY', 'WEEKDAYS', 'WEEKLY', 'MONTHLY'] as const;

/** ISO instant search rather than a hand-picked date -- a wrong guess at which
 * real-world date is a Saturday would make the weekday-roll checks below pass
 * for the wrong reason, which is worse than not having them. */
function findUtcDay(target: number, from: Date): Date {
  let at = from;
  while (at.getUTCDay() !== target) at = new Date(at.getTime() + DAY_MS);
  return at;
}

const A_SATURDAY = findUtcDay(6, new Date('2026-01-01T09:00:00Z'));
const A_SUNDAY = findUtcDay(0, new Date('2026-01-01T09:00:00Z'));

ok('every occurrence is strictly after `after`, whatever the anchor, cadence, offset or gap', () => {
  // Anchors chosen adversarially: an ordinary day, a month-end that clamps,
  // and a leap day, each of which has its own way to trip up the arithmetic.
  const anchors = [
    new Date('2026-01-15T09:00:00Z'),
    new Date('2026-01-31T09:00:00Z'),
    new Date('2028-02-29T09:00:00Z'),
  ];
  for (const anchor of anchors) {
    for (const repeat of TICKET_REPEATS) {
      for (const tz of [0, BERLIN_SUMMER, MAX_TZ_OFFSET_MINUTES, -MAX_TZ_OFFSET_MINUTES]) {
        for (const days of [-400, -30, -1, -0.5, 0, 0.5, 1, 6.9, 7, 30, 90, 400]) {
          const after = new Date(anchor.getTime() + days * DAY_MS);
          const next = nextOccurrence(anchor, repeat, after, tz);
          assert.ok(
            next.getTime() > after.getTime(),
            `${repeat} anchor=${anchor.toISOString()} tz=${tz} after=+${days}d landed at or before \`after\` -- a spawn loop`,
          );
        }
      }
    }
  }
});

ok('an `after` exactly on an occurrence still advances past it, for every cadence', () => {
  // The boundary case a half-open interval gets wrong: the tick calls this
  // with `now` at or after the occurrence it just claimed, never strictly
  // between two occurrences.
  const anchor = new Date('2026-01-15T09:00:00Z');
  for (const repeat of TICKET_REPEATS) {
    const first = nextOccurrence(anchor, repeat, anchor, 0);
    const second = nextOccurrence(anchor, repeat, first, 0);
    assert.ok(
      second.getTime() > first.getTime(),
      `${repeat}: \`after\` equal to an occurrence did not advance past it`,
    );
  }
});

console.log('\nrecurring tickets — monthly clamp never sticks');

ok('anchored on the 31st: Jan 31 -> Feb 28 -> Mar 31 -> Apr 30 -> May 31, feeding each result back as `after` the way the tick does', () => {
  const anchor = new Date('2026-01-31T09:00:00Z');
  const expected: Array<[number, number, number]> = [
    [2026, 0, 31], // Jan 31 -- the anchor itself
    [2026, 1, 28], // Feb 28 -- clamped, 2026 is not a leap year
    [2026, 2, 31], // Mar 31 -- the clamp did NOT stick
    [2026, 3, 30], // Apr 30 -- clamped again, independently
    [2026, 4, 31], // May 31
  ];
  let after = new Date(anchor.getTime() - DAY_MS);
  for (const [year, month, day] of expected) {
    const next = nextOccurrence(anchor, 'MONTHLY', after, 0);
    assert.equal(next.getUTCFullYear(), year, `year for ${year}-${month + 1}-${day}`);
    assert.equal(next.getUTCMonth(), month, `month for ${year}-${month + 1}-${day}`);
    assert.equal(
      next.getUTCDate(),
      day,
      `expected day ${day} in month ${month + 1} of ${year}, got ${next.getUTCDate()} -- ` +
        'a clamp that leaked into the next occurrence would show 28 every month from February on',
    );
    assert.equal(next.getUTCHours(), 9, 'the time of day must survive the clamp');
    after = next;
  }
});

ok('a leap February clamps to the 29th, not the 28th', () => {
  const anchor = new Date('2028-01-31T09:00:00Z'); // 2028 is a leap year
  const before = new Date(anchor.getTime() - DAY_MS);
  const first = nextOccurrence(anchor, 'MONTHLY', before, 0);
  const second = nextOccurrence(anchor, 'MONTHLY', first, 0);
  assert.equal(second.getUTCFullYear(), 2028);
  assert.equal(second.getUTCMonth(), 1, 'February');
  assert.equal(second.getUTCDate(), 29, 'a leap February must not be clamped down to 28');
});

ok('an anchor on 29 Feb falls back to 28 Feb in the very next non-leap year', () => {
  const anchor = new Date('2028-02-29T09:00:00Z'); // 2028 is a leap year, 2029 is not
  let after = new Date(anchor.getTime() - DAY_MS);
  let next = anchor;
  for (let k = 0; k <= 12; k += 1) {
    next = nextOccurrence(anchor, 'MONTHLY', after, 0);
    after = next;
  }
  assert.equal(next.getUTCFullYear(), 2029);
  assert.equal(next.getUTCMonth(), 1, 'February');
  assert.equal(next.getUTCDate(), 28, 'no 29th in 2029 -- the clamp must fall back, not skip ahead to March');
});

ok('monthly crosses a year boundary and still clamps correctly on the far side', () => {
  const anchor = new Date('2026-12-31T09:00:00Z');
  const expected: Array<[number, number, number]> = [
    [2026, 11, 31], // Dec 31 -- the anchor
    [2027, 0, 31], // Jan 31
    [2027, 1, 28], // Feb 28, 2027 -- not a leap year
  ];
  let after = new Date(anchor.getTime() - DAY_MS);
  for (const [year, month, day] of expected) {
    const next = nextOccurrence(anchor, 'MONTHLY', after, 0);
    assert.equal(next.getUTCFullYear(), year);
    assert.equal(next.getUTCMonth(), month);
    assert.equal(next.getUTCDate(), day, `year-boundary clamp failed for ${year}-${month + 1}`);
    after = next;
  }
});

console.log('\nrecurring tickets — weekday roll');

ok('rollToWeekday moves Saturday and Sunday to Monday and leaves Monday-Friday untouched', () => {
  assert.equal(rollToWeekday(A_SATURDAY, 0).getUTCDay(), 1);
  assert.equal(rollToWeekday(A_SATURDAY, 0).getTime(), A_SATURDAY.getTime() + 2 * DAY_MS);
  assert.equal(rollToWeekday(A_SUNDAY, 0).getUTCDay(), 1);
  assert.equal(rollToWeekday(A_SUNDAY, 0).getTime(), A_SUNDAY.getTime() + DAY_MS);

  for (let day = 1; day <= 5; day += 1) {
    const weekday = findUtcDay(day, new Date('2026-01-01T00:00:00Z'));
    assert.equal(
      rollToWeekday(weekday, 0).getTime(),
      weekday.getTime(),
      `${weekday.toISOString()} is Monday-Friday and must not move`,
    );
  }
});

ok('WEEKDAYS never lands on a weekend on the TEMPLATE wall clock, even across the date line', () => {
  // Formula lifted from the module's own header comment: wall clock = instant
  // minus the offset. Checking the raw UTC instant instead -- the bug this
  // guards against -- would pass at tz=0 and fail invisibly everywhere else.
  const wallClockDay = (instant: Date, tzOffsetMinutes: number) =>
    new Date(instant.getTime() - tzOffsetMinutes * 60_000).getUTCDay();

  const anchor = new Date('2026-01-05T09:00:00Z');
  // 0 is the control; the rest are large, and one of each sign, so a template
  // on the far side of the date line (a large negative offset shifts the wall
  // clock a day AHEAD of UTC; a large positive one shifts it a day behind) is
  // actually exercised, not just the common single-digit zones.
  for (const tz of [0, BERLIN_SUMMER, 720, -720, MAX_TZ_OFFSET_MINUTES, -MAX_TZ_OFFSET_MINUTES]) {
    let after = new Date(anchor.getTime() - DAY_MS);
    for (let i = 0; i < 60; i += 1) {
      const next = nextOccurrence(anchor, 'WEEKDAYS', after, tz);
      const day = wallClockDay(next, tz);
      assert.ok(
        day !== 0 && day !== 6,
        `tz=${tz}: occurrence ${next.toISOString()} is a weekend on the template's own wall clock (day=${day})`,
      );
      after = next;
    }
  }
});

console.log('\nrecurring tickets — missed occurrences are skipped, not replayed');

ok('a daily template down for a week fires once tomorrow, not seven times today', () => {
  const anchor = new Date('2026-01-05T09:00:00Z');
  const now = new Date('2026-01-12T09:30:00Z'); // 7 days and 30 minutes late
  const next = nextOccurrence(anchor, 'DAILY', now, 0);
  assert.equal(next.toISOString(), '2026-01-13T09:00:00.000Z');
  assert.ok(next.getTime() > now.getTime());
});

ok('an outage of several missed periods still yields exactly the immediate next occurrence, for every cadence', () => {
  const anchor = new Date('2026-01-05T09:00:00Z');
  // Each outage is sized to roughly seven periods of its own cadence -- "down
  // for a week" scaled to what a week actually means for that repeat, so
  // several real occurrences are missed in every case, not just DAILY's.
  const outageMs: Record<(typeof TICKET_REPEATS)[number], number> = {
    DAILY: 7 * DAY_MS,
    WEEKDAYS: 7 * DAY_MS,
    WEEKLY: 7 * 7 * DAY_MS,
    MONTHLY: 7 * 31 * DAY_MS,
  };
  // How far past `now` the single returned occurrence may legitimately land:
  // one cadence step, plus the WEEKDAYS roll's own two-day allowance. Replaying
  // even one extra missed period would blow straight through this bound.
  const stepBoundMs: Record<(typeof TICKET_REPEATS)[number], number> = {
    DAILY: DAY_MS,
    WEEKDAYS: 3 * DAY_MS,
    WEEKLY: 7 * DAY_MS,
    MONTHLY: 31 * DAY_MS,
  };
  for (const repeat of TICKET_REPEATS) {
    const now = new Date(anchor.getTime() + outageMs[repeat]);
    const next = nextOccurrence(anchor, repeat, now, 0);
    assert.ok(next.getTime() > now.getTime(), `${repeat}: still due after the outage -- a spawn loop`);
    const overshootDays = (next.getTime() - now.getTime()) / DAY_MS;
    assert.ok(
      next.getTime() - now.getTime() <= stepBoundMs[repeat],
      `${repeat}: next occurrence is ${overshootDays} days past the outage ending -- ` +
        'missed occurrences were skipped over rather than resuming at the very next one',
    );
  }
});

console.log('\nrecurring tickets — labels and date formatting');

ok('every ticket repeat has a label, so the recurring page never renders undefined', () => {
  for (const repeat of TICKET_REPEATS) {
    assert.equal(typeof TICKET_REPEAT_LABEL[repeat], 'string');
    assert.ok(TICKET_REPEAT_LABEL[repeat].length > 0);
  }
});

ok('formatDateStamp and dueDateFor agree on the occurrence day, even when the offset crosses a UTC date boundary', () => {
  // Tokyo, UTC+9 (tzOffsetMinutes -540): 2026-08-12T00:30 local is
  // 2026-08-11T15:30 UTC. The UTC calendar day is a day behind the wall-clock
  // day both the title stamp and the due date must use.
  const tokyo = -540;
  const instant = new Date('2026-08-11T15:30:00Z');
  assert.equal(formatDateStamp(instant, tokyo), '12 Aug 2026');
  assert.equal(dueDateFor(instant, tokyo).toISOString(), '2026-08-12T00:00:00.000Z');
});

ok('dueDateFor always returns exact UTC midnight, whatever the time of day or offset', () => {
  for (const tz of [0, BERLIN_SUMMER, 720, -720, MAX_TZ_OFFSET_MINUTES, -MAX_TZ_OFFSET_MINUTES]) {
    const due = dueDateFor(new Date('2026-08-11T23:59:59.999Z'), tz);
    assert.equal(due.getUTCHours(), 0);
    assert.equal(due.getUTCMinutes(), 0);
    assert.equal(due.getUTCSeconds(), 0);
    assert.equal(due.getUTCMilliseconds(), 0);
  }
});

console.log('\nproject visibility');

const AUTHZ = 'src/lib/authz.ts';

function sourceFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...sourceFiles(path));
    else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) found.push(path);
  }
  return found;
}

ok('no project-rooted read spells the membership predicate out by hand', () => {
  // The exact shape every loader used before `visibleProject` existed. Finding
  // it again means somebody copied a pre-existing query and got a read that is
  // scoped to the tenant but NOT to the project.
  const banned = /project:\s*\{\s*organization:\s*\{\s*memberships:/;
  const offenders = sourceFiles('src')
    .filter((file) => !file.replaceAll('\\', '/').endsWith(AUTHZ))
    .filter((file) => banned.test(readFileSync(file, 'utf8')));
  assert.deepEqual(offenders, [], `use visibleProject() instead: ${offenders.join(', ')}`);
});

ok('visibleProject spreads the caller scope FIRST, so it cannot overwrite the predicate', () => {
  const source = readFileSync(AUTHZ, 'utf8');
  const start = source.indexOf('export function visibleProject');
  const spread = source.indexOf('...scope,', start);
  const membership = source.indexOf('memberships: { some: { userId } }', start);
  const or = source.indexOf('OR: [', start);
  assert.ok(spread > start, 'visibleProject must spread the caller scope');
  assert.ok(membership > spread, 'the scope spread must come before the membership clause');
  assert.ok(or > spread, 'the scope spread must come before the OR');
});

ok('the three ways to see a project are all still there', () => {
  const source = readFileSync(AUTHZ, 'utf8');
  const body = source.slice(
    source.indexOf('export function visibleProject'),
    source.indexOf('export async function canSeeProject'),
  );
  // Open to the org, named on the project, or the org owner. Losing the first
  // hides every ordinary project; losing the last orphans one whose members
  // have all left.
  assert.match(body, /access: ProjectAccess\.OPEN/);
  assert.match(body, /members: \{ some: \{ userId \} \}/);
  assert.match(body, /role: Role\.OWNER/);
});

/* -------------------------------------------------------------------------- */
/* Settings switches                                                           */
/* -------------------------------------------------------------------------- */

/**
 * The project access switch is a checkbox that submits the enum itself, paired
 * with a hidden input carrying the opposite value. It only works because
 * `FormData.get` returns the FIRST entry under a name, so the checkbox must
 * come first in the markup: unchecked, it submits nothing at all and the hidden
 * PRIVATE falls through.
 *
 * Reversed, the switch reads the right way round and does the exact opposite --
 * flipping it "on" would make the project private, and there is no type, no
 * failing page and no failing query to notice. Hence both halves below: the
 * platform semantics the trick rests on, and the order it needs on the page.
 */
const PROJECT_SETTINGS =
  'src/app/(app)/orgs/[orgSlug]/[workspaceSlug]/[projectKey]/settings/page.tsx';

ok('FormData.get still returns the first entry under a name', () => {
  const form = new FormData();
  form.append('access', 'OPEN');
  form.append('access', 'PRIVATE');
  assert.equal(form.get('access'), 'OPEN');
});

ok('the access switch is submitted before the hidden fallback', () => {
  const source = readFileSync(PROJECT_SETTINGS, 'utf8');
  const toggle = source.indexOf('value={ProjectAccess.OPEN}');
  const fallback = source.indexOf('value={ProjectAccess.PRIVATE}');
  assert.ok(toggle > -1, 'the access switch must still submit ProjectAccess.OPEN');
  assert.ok(fallback > -1, 'the access form must still carry a PRIVATE fallback');
  assert.ok(toggle < fallback, 'the switch must come BEFORE the hidden PRIVATE input');
});

/* -------------------------------------------------------------------------- */
/* Required inputs                                                             */
/* -------------------------------------------------------------------------- */

/**
 * `InputBase` sets `required` AFTER spreading the caller's props, so that one
 * attribute is the only prop on the component that can be silently dropped.
 *
 * It was. Every call site in this app passes the plain HTML `required`, not
 * Untitled UI's `isRequired`, so `required={isRequired}` overwrote all 23 of
 * them with `undefined` -- sign-in, registration, password reset, the invite
 * form and both type-to-confirm delete gates all rendered without the
 * constraint, and `ActionForm`'s autosave guard (`form.checkValidity()` before
 * sending) went along with it, because a form with no required field is always
 * valid. Nothing else catches this: it is not a type error, not a failing
 * query, and not a failing page -- just a gate that silently stopped gating.
 */
const INPUT_BASE = 'src/components/base/input/input.tsx';

ok('InputBase does not clobber a caller-supplied `required`', () => {
  const source = readFileSync(INPUT_BASE, 'utf8');
  assert.match(
    source,
    /required=\{isRequired \?\? inputProps\.required\}/,
    'the `?? inputProps.required` fallback is load-bearing -- this prop sits after the spread',
  );
});

ok('every Input that asks for `required` still spells it the way InputBase reads', () => {
  // `isRequired` is Untitled UI's own spelling and is honoured too, but a call
  // site that used it while the fallback above was missing would have masked
  // the bug. This asserts the app keeps to one spelling.
  const offenders: string[] = [];
  for (const file of sourceFiles('src')) {
    if (file.endsWith('input.tsx')) continue;
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(/<Input\b[\s\S]*?\/>/g)) {
      if (/\bisRequired\b/.test(match[0])) offenders.push(file);
    }
  }
  assert.deepEqual(offenders, [], `use plain \`required\`: ${offenders.join(', ')}`);
});

console.log(`\nAll good — ${checks} checks.\n`);
