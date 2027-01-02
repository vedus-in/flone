/**
 * Asserts what `Prose` (`src/components/ui.tsx`) does with a hostile or awkward
 * comment body.
 *
 * `Prose` is four lines of plugin configuration, and every line of it is load
 * bearing in a way a type check cannot see:
 *
 *   1. RAW HTML MUST NOT BECOME HTML. This is the whole XSS posture (§4.9).
 *      Adding `rehype-raw` -- the first thing anyone reaches for when a user
 *      asks why their `<details>` block does not work -- turns every comment
 *      body into markup. Nothing else in the repo would notice: no type error,
 *      no failing page, just a stored `<script>` that runs. The CSP is not
 *      nonce-based and will not save us.
 *
 *   2. `javascript:` LINKS MUST NOT SURVIVE. react-markdown filters URLs by
 *      default; passing a custom `urlTransform` silently removes that.
 *
 *   3. A SINGLE NEWLINE MUST STAY A LINE BREAK. Every comment in the database
 *      was typed into a plain textarea and rendered with `white-space:
 *      pre-wrap`. Dropping `remark-breaks` reflows all of it into paragraphs --
 *      a silent rewrite of existing content, visible only by eye.
 *
 *   4. TABLES MUST RENDER. `remark-gfm` is the only reason they do, and a
 *      pipe table with no GFM degrades to a paragraph of pipes rather than to
 *      an error.
 *
 *   5. A TICK MUST LAND ON THE BOX THAT WAS CLICKED. `tickable` checkboxes edit
 *      one character of the stored body (`src/lib/tasks.ts`).
 *
 * Runs on Bun, for the tsconfig `@/` paths and the TSX in the import graph:
 *
 *   bun scripts/check-markdown.ts
 */

import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { Prose } from '../src/components/ui';
import { setTask, tickAt } from '../src/lib/tasks';

const html = (markdown: string) => renderToStaticMarkup(createElement(Prose, null, markdown));
const tickable = (markdown: string) =>
  renderToStaticMarkup(createElement(Prose, { tickable: true, children: markdown }));

let passed = 0;
function check(name: string, run: () => void) {
  run();
  passed += 1;
  void name;
}

/*
 * 1. Raw HTML is text, not markup. `onerror=` is expected to appear in the
 *    output -- as escaped characters inside a text node, which is exactly the
 *    point. What must never appear is a real tag.
 */
check('script tags are inert', () => {
  const out = html('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>');
  assert.doesNotMatch(out, /<script|<img/);
  assert.match(out, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(out, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

check('inline html is escaped', () => {
  const out = html('Hello <b>there</b> and <div onclick="x()">gone</div>');
  assert.doesNotMatch(out, /<b>|<div onclick/);
  assert.match(out, /&lt;b&gt;there&lt;\/b&gt;/);
});

/* 2. Dangerous URLs are dropped, ordinary ones are kept. */
check('javascript: urls are stripped', () => {
  const out = html('[click](javascript:alert(1))');
  assert.doesNotMatch(out, /javascript:/);
});

/* An attached video is a player; an address that only looks like one stays an image. */
check('an attached video plays, and nothing else does', () => {
  const id = '0f2a4c11-1111-4111-8111-111111111111';
  const video = html(`Take a look:\n![reel.mp4](/api/attachments/${id}#video)`);
  assert.match(video, new RegExp(`<video[^>]*src="/api/attachments/${id}#t=0.001"`));
  assert.match(video, /<video[^>]*controls/);
  assert.match(video, /<video[^>]*playsInline/i);
  assert.match(video, new RegExp(`href="/api/attachments/${id}\\?download"`));
  assert.doesNotMatch(video, /<img|<div[^>]*><video/);

  const image = html(`![shot.png](/api/attachments/${id})`);
  assert.match(image, new RegExp(`<img src="/api/attachments/${id}" alt="shot.png"/>`));
  assert.doesNotMatch(html('![x](https://evil.example/a.mp4#video)'), /<video/);
});

/* Two or more files in a row are a grid, where the page asks for one. */
check('files in a row become thumbnails, and nothing else does', () => {
  const file = (n: number, mark = '') =>
    `![f${n}](/api/attachments/0f2a4c11-111${n}-4111-8111-111111111111${mark})`;
  const grid = (markdown: string) =>
    renderToStaticMarkup(createElement(Prose, { fileGrid: true, children: markdown }));
  const tiles = (out: string) => out.match(/role="listitem"/g)?.length ?? 0;

  const both = grid(`Words first.\n\n${file(1, '#video')}\n${file(2)}`);
  assert.equal(tiles(both), 2);
  assert.match(both, /aria-label="Play f1"/);
  assert.match(both, /aria-label="View f2"/);
  assert.doesNotMatch(both, /controls/);

  assert.equal(tiles(grid(file(1))), 0, 'one file is shown in full');
  assert.equal(tiles(grid(`Words\n${file(1)}\n${file(2)}`)), 0, 'files among words stay there');
  assert.equal(tiles(grid('![a](https://example.com/a.png)\n![b](https://example.com/b.png)')), 0);
  assert.equal(tiles(html(`${file(1)}\n${file(2)}`)), 0, 'a document has no grid');
});

check('http links survive', () => {
  assert.match(html('[docs](https://example.com/a)'), /href="https:\/\/example\.com\/a"/);
});

/* 3. remark-breaks: one newline is one line break. */
check('single newlines are line breaks', () => {
  const out = html('line one\nline two');
  assert.match(out, /<br\s*\/?>/);
});

/* 4. remark-gfm: tables, strikethrough, task lists, bare URLs. */
check('pipe tables become tables', () => {
  const out = html('| Command | Result |\n|---|---|\n| `a` | ok |');
  assert.match(out, /<table>/);
  assert.match(out, /<th>Command<\/th>/);
  assert.match(out, /<code>a<\/code>/);
});

check('gfm extras render', () => {
  assert.match(html('~~gone~~'), /<del>/);
  assert.match(html('see https://example.com now'), /<a href="https:\/\/example\.com"/);
});

/**
 * The checkbox is `disabled` unless the caller asks for `tickable` -- where
 * nothing writes back, as in a comment or a published document, a live box is a
 * control that silently discards the click.
 */
check('task list checkboxes are disabled', () => {
  const out = html('- [x] done\n- [ ] todo');
  assert.match(out, /<input[^>]*type="checkbox"/);
  assert.match(out, /<input[^>]*disabled/);
});

/* 5. The ordinary case: headings, emphasis and inline code. */
check('common syntax renders', () => {
  const out = html('## Reviewed\n\nSome **bold** and `bun test` here.');
  assert.match(out, /<h2>Reviewed<\/h2>/);
  assert.match(out, /<strong>bold<\/strong>/);
  assert.match(out, /<code>bun test<\/code>/);
});

/**
 * 6. Image attachments. `POST /api/attachments` hands the editor
 *    `![name](/api/attachments/<id>)`, and this is the assertion that the whole
 *    feature renders: react-markdown's default `urlTransform` keeps a RELATIVE
 *    url, and `globals.css` styles the `img` it produces. Passing a custom
 *    `urlTransform` to `Prose` -- or adding a rehype sanitizer with a url
 *    allowlist -- would break every attached image and nothing else in the repo
 *    would notice.
 */
check('relative attachment images render', () => {
  const out = html('![shot.png](/api/attachments/0f2a-4c11)');
  assert.match(out, /<img/);
  assert.match(out, /src="\/api\/attachments\/0f2a-4c11"/);
  assert.match(out, /alt="shot\.png"/);
});

check('javascript: image sources are still stripped', () => {
  assert.doesNotMatch(html('![x](javascript:alert(1))'), /javascript:/);
});

/* 7. Empty and whitespace-only bodies must not throw. */
check('empty input renders nothing', () => {
  assert.doesNotMatch(html(''), /<p>/);
});

/**
 * 8. Ticking. A click edits the stored Markdown, so the box on screen and the
 *    line `setTask` changes have to be the same one. Getting it wrong ticks
 *    somebody else's item and reports success.
 */
const LISTS = [
  '- [ ] plain\n- [x] done',
  '# Title\n\nText\n\n1. [ ] numbered\n2) [X] other marker',
  '- [ ] parent\n  - [ ] child\n    * [x] grandchild',
  '- [ ] spaced out\n\n- [ ] with blank lines',
  '> - [ ] quoted\n> - [x] twice',
  '- - [ ] a list in a list',
];

check('every rendered box is tickable, and ticks its own line', () => {
  for (const body of LISTS) {
    const boxes = tickable(body).match(/<input[^>]*>/g) ?? [];
    assert.equal(boxes.length, body.match(/\[[ xX]\]/g)?.length, body);

    for (const box of boxes) {
      assert.doesNotMatch(box, /disabled/, body);
      const line = Number(/data-line="(\d+)"/.exec(box)?.[1]);
      const label = /aria-label="([^"]+)"/.exec(box)?.[1] ?? '';
      const text = body.split('\n')[line - 1];
      assert.ok(label && text.endsWith(`] ${label}`), `${box} points at "${text}"`);

      const done = !box.includes('checked');
      const next = setTask(body, tickAt(body, line, done));
      const expected = body.split('\n');
      expected[line - 1] = text.replace(/\[[ xX]\]/, done ? '[x]' : '[ ]');
      assert.equal(next, expected.join('\n'));
    }
  }
});

check('brackets that are not tasks are left alone', () => {
  const body = '```\n- [ ] in a code block\n```\n\n[ ] no bullet\n\n- [link](https://example.com)';
  assert.doesNotMatch(tickable(body), /<input/);
  assert.equal(setTask(body, tickAt(body, 5, true)), null);
});

check('a tick finds its task when the body has changed around it', () => {
  const tick = tickAt('- [ ] first\n- [ ] second', 2, true);
  assert.equal(
    setTask('New intro\n\n- [x] first\n- [ ] second', tick),
    'New intro\n\n- [x] first\n- [x] second',
  );
  // Already ticked by someone else: still ticked. It sets, it does not flip.
  assert.equal(setTask('- [ ] first\n- [x] second', tick), '- [ ] first\n- [x] second');
  assert.equal(setTask('- [ ] first', tick), null);
});

check('a tick never lands on a twin', () => {
  const second = tickAt('- [ ] test\n- [ ] test', 2, true);
  // One line further down, the line number would now name the first of the two.
  assert.equal(setTask('Intro\n- [ ] test\n- [ ] test', second), 'Intro\n- [ ] test\n- [x] test');
  // One of them is gone, and nothing says which.
  assert.equal(setTask('- [ ] test', second), null);
  // The task is gone and only the example of it in a code block is left.
  const example = '```\n- [ ] test\n```';
  assert.equal(setTask(example, tickAt(`- [ ] test\n\n${example}`, 1, true)), null);
});

check('every live checkbox has a name', () => {
  assert.match(tickable('- [ ] ![Deploy](/api/attachments/a)'), /aria-label="Deploy"/);
  assert.match(tickable('- [ ] ![](/api/attachments/a)'), /aria-label="Task"/);
});

console.log(`check-markdown: ${passed} checks passed`);
