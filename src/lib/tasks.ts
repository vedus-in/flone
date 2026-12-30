/**
 * Ticking a task-list checkbox without opening the editor.
 *
 * As with @mentions, THE BODY IS THE RECORD: a tick is the `x` in `- [x] `, and
 * nothing else stores it. So a tick is an edit of one character, made against
 * the body as it is in the database -- never a copy of the whole body from a
 * page that may have been open since before somebody else edited it.
 */

/**
 * One checkbox being set: its line's text, which of the lines that read the same
 * it is (`nth` of `twins`, almost always 0 of 1), and its new state.
 */
export type TaskTick = { text: string; nth: number; twins: number; done: boolean };

export const TASK_STALE = 'That checklist changed since you opened it. Check the list and try again.';

/** `- [ ] `, `1. [x] `, nested or quoted: everything up to the mark, then the mark. */
const TASK = /^([\s>]*(?:(?:[-*+]|\d{1,9}[.)])[\s>]+)+\[)[ \txX](?=\]\s)/;

/** What identifies a task whether or not it is ticked. Null when the line is not one. */
function taskKey(line: string | undefined): string | null {
  return line !== undefined && TASK.test(line) ? line.replace(TASK, '$1').trimEnd() : null;
}

/** The indexes of every line that is this task, ticked or not. */
function twinsOf(lines: string[], text: string | undefined): number[] {
  const wanted = taskKey(text);
  if (wanted === null) return [];
  return lines.flatMap((line, index) => (taskKey(line) === wanted ? [index] : []));
}

/** What a click on the checkbox on this line (counted from 1) asks for. */
export function tickAt(body: string, line: number, done: boolean): TaskTick {
  const lines = body.split('\n');
  const text = lines[line - 1] ?? '';
  const twins = twinsOf(lines, text);
  return { text, nth: twins.indexOf(line - 1), twins: twins.length, done };
}

/**
 * `body` with one checkbox set, or null when it cannot be told which one.
 *
 * It SETS rather than flips, so a repeated or late request lands on the state the
 * person asked for. The task is found by its text and never by its line number,
 * which stops meaning anything once somebody adds a line above it. If the number
 * of lines with that text has changed, there is no saying which was clicked, and
 * ticking the wrong one is worse than asking again.
 */
export function setTask(body: string, { text, nth, twins, done }: TaskTick): string | null {
  const lines = body.split('\n');
  const matches = twinsOf(lines, text);
  const index = matches[nth];
  if (index === undefined || matches.length !== twins) return null;

  lines[index] = lines[index].replace(TASK, `$1${done ? 'x' : ' '}`);
  return lines.join('\n');
}

/* -------------------------------------------------------------------------- */
/* Rendering                                                                   */
/* -------------------------------------------------------------------------- */

/** The part of a hast node this file touches, written out as `mentions.ts` does. */
type HtmlNode = {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HtmlNode[];
  position?: { start: { line: number } };
};

/** A task's own words, without those of the list nested under it. */
function textOf(node: HtmlNode): string {
  if (node.tagName === 'ul' || node.tagName === 'ol') return '';
  if (node.tagName === 'img') return String(node.properties?.alt ?? '');
  return node.value ?? node.children?.map(textOf).join('') ?? '';
}

/**
 * A rehype plugin that makes task checkboxes clickable. Each one carries its
 * source line in `data-line`, which is what `useTaskTicks` reads to write it back.
 *
 * A checkbox whose line `setTask` could not edit keeps the parser's `disabled`,
 * so there is never one that takes a click and drops it.
 */
export function rehypeTasks(source: string) {
  const lines = source.split('\n');

  function walk(node: HtmlNode): void {
    node.children?.forEach(walk);
    if (node.tagName !== 'li' || !node.children) return;

    const line = node.position?.start.line ?? 0;
    if (taskKey(lines[line - 1]) === null) return;

    // Blank lines between items make the parser wrap each one in a paragraph.
    const holder = [node, ...node.children].find((el) => el.children?.[0]?.tagName === 'input');
    const box = holder?.children?.[0];
    if (!holder?.children || !box) return;

    box.properties = {
      type: 'checkbox',
      checked: box.properties?.checked === true,
      // The change is handled on an ancestor, and React warns about a `checked`
      // with no handler of its own unless this says it is on purpose.
      readOnly: true,
      ariaLabel: textOf(node).trim() || 'Task',
      dataLine: line,
    };
    // The label is a click target bigger than the box, styled in globals.css:
    // just outside it, a click would open the editor instead.
    holder.children[0] = { type: 'element', tagName: 'label', properties: {}, children: [box] };
  }

  return () => walk;
}
