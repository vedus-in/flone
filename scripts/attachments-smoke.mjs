#!/usr/bin/env node
/**
 * End-to-end check of the ATTACHMENT routes against a RUNNING server.
 *
 *   FLONE_MCP_TOKEN=<token> bun run smoke:attachments
 *   FLONE_URL=https://flone.example.com FLONE_MCP_TOKEN=... bun run smoke:attachments
 *
 * WHY THIS EXISTS. `check:bucket` asserts the rules as pure functions and cannot
 * see the routes; `mcp:smoke` exercises every tool and cannot see them either,
 * because an upload is plain HTTP rather than a tool call. So the things that matter
 * most -- that an unauthorized caller is refused, that a 25 MB image and a wrong type
 * are refused THROUGH THE ROUTE, that an upload link takes the announced file and no
 * other, and that deleting an issue takes its files with it -- had no automated check
 * at all. This is the only thing that proves them against a real bucket.
 *
 * The routes take the session as `Authorization: Bearer`, exactly as `/api/mcp`
 * does -- the same credential, the same `requireUser`. That is what lets this run
 * without a browser.
 *
 * It builds a THROWAWAY organization of its own and deletes it in a `finally`, so
 * it is safe to point at production, and nothing it uploads is left behind.
 *
 * The video goes up with the very command `create_upload` hands out, so `curl` has to
 * be installed.
 *
 * WITHOUT A TOKEN the unauthenticated half still runs and the rest is SKIPPED, not
 * failed -- the same shape `mcp:smoke` uses for the admin tools.
 */

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const BASE = (process.env.FLONE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
const UPLOAD = `${BASE}/api/attachments`;
const TOKEN = process.env.FLONE_MCP_TOKEN;

const step = (message) => console.log(`  ${message}`);
let passed = 0;
async function check(name, run) {
  await run();
  passed += 1;
  step(name);
}

/** A 1x1 transparent PNG -- the smallest thing that is genuinely an image. */
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8AAAwAB/wD/xk4AAAAASUVORK5CYII=',
  'base64',
);

/** `file` is `{ blob, name }`; every other field is sent as a plain text part. */
function upload({ token = TOKEN, file, ...fields }) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  if (file) form.set('file', file.blob, file.name);

  return fetch(UPLOAD, {
    method: 'POST',
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: form,
    redirect: 'manual',
  });
}

const png = (bytes = PIXEL) => ({
  blob: new Blob([bytes], { type: 'image/png' }),
  name: 'pixel.png',
});

/** The answer to an upload that must have worked. The body can only be read once. */
async function created(response) {
  const text = await response.text();
  assert.equal(response.status, 201, `got ${response.status}: ${text}`);
  return JSON.parse(text);
}

function serve(url) {
  return fetch(`${BASE}${url}`, {
    headers: { authorization: `Bearer ${TOKEN}` },
    redirect: 'manual',
  });
}

console.log(`attachments smoke: ${UPLOAD}`);

/* -- unauthenticated: runs with or without a token ------------------------- */

await check('unauthenticated upload -> 401', async () => {
  const response = await upload({ token: '', projectId: 'cnotarealprojectid000000', file: png() });
  assert.equal(response.status, 401, `got ${response.status}`);
});

await check('unauthenticated serve -> 401, and never cached', async () => {
  const response = await fetch(`${BASE}/api/attachments/0f2a4c11-1111-4111-8111-111111111111`, {
    redirect: 'manual',
  });
  assert.equal(response.status, 401, `got ${response.status}`);
  assert.match(response.headers.get('cache-control') ?? '', /no-store/);
});

await check('a malformed attachment id -> 404 without a lookup', async () => {
  const response = await fetch(`${BASE}/api/attachments/not-an-id`, { redirect: 'manual' });
  assert.equal(response.status, 404, `got ${response.status}`);
});

if (!TOKEN) {
  console.log(`\nattachments smoke: ${passed} checks passed, authenticated checks SKIPPED.`);
  console.log('Set FLONE_MCP_TOKEN (app: account menu -> MCP access) to run the rest.');
  process.exit(0);
}

/* -- a throwaway organization to work in ----------------------------------- */

let nextId = 0;
/** The text of a tool's answer, and whether it is a refusal. */
async function answer(name, args = {}) {
  const response = await fetch(`${BASE}/api/mcp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${TOKEN}`,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: (nextId += 1),
      method: 'tools/call',
      params: { name, arguments: args },
    }),
  });
  const body = await response.json();
  assert.ok(body?.result, `${name}: ${JSON.stringify(body?.error ?? body)}`);
  return { text: body.result.content?.[0]?.text ?? '', refused: body.result.isError === true };
}

async function tool(name, args = {}) {
  const { text, refused } = await answer(name, args);
  assert.ok(!refused, `${name} failed: ${text}`);
  return JSON.parse(text);
}

async function refusal(name, args) {
  const { text, refused } = await answer(name, args);
  assert.ok(refused, `${name} should have been refused: ${text}`);
  return text;
}

const stamp = Date.now().toString(36);
const orgName = `Attachment smoke ${stamp}`;
const folder = await mkdtemp(join(tmpdir(), 'flone-smoke-'));
const org = await tool('create_organization', { name: orgName });
step(`create_organization -> ${org.orgSlug}`);

try {
  const workspace = await tool('create_workspace', { orgSlug: org.orgSlug, name: `ws ${stamp}` });
  await tool('create_project', {
    orgSlug: org.orgSlug,
    workspace: workspace.workspaceSlug,
    name: `Smoke ${stamp}`,
    key: 'SMK',
  });
  const ticket = await tool('create_ticket', {
    orgSlug: org.orgSlug,
    projectKey: 'SMK',
    title: 'Attachment smoke target',
  });

  /* -- the happy path ------------------------------------------------------ */

  let uploaded;
  await check('upload against an issue -> 201 with a relative url', async () => {
    const response = await upload({ ticketId: ticket.ticketId, file: png() });
    uploaded = await created(response);
    assert.match(uploaded.url, /^\/api\/attachments\/[0-9a-f-]{36}$/);
    assert.equal(uploaded.filename, 'pixel.png');
  });

  let presigned;
  await check('serve -> 302 to a presigned url, uncacheable', async () => {
    const response = await serve(uploaded.url);
    assert.equal(response.status, 302, `got ${response.status}`);
    assert.match(response.headers.get('cache-control') ?? '', /private, no-store/);
    presigned = response.headers.get('location');
    assert.ok(presigned?.includes('X-Amz-Signature='), 'the redirect must be presigned');
  });

  await check('the presigned url returns the image bytes', async () => {
    const response = await fetch(presigned);
    assert.equal(response.status, 200, `got ${response.status}`);
    assert.equal(response.headers.get('content-type'), 'image/png');
    assert.equal((await response.arrayBuffer()).byteLength, PIXEL.byteLength);
  });

  let composed;
  await check('upload against a project (the compose surfaces) -> 201', async () => {
    // No tool returns a project's id, but the bucket key is named after it.
    const projectId = /\/attachments\/([^/]+)\//.exec(new URL(presigned).pathname)?.[1];
    assert.ok(projectId, 'the key must name its project');
    const response = await upload({ projectId, file: png() });
    composed = (await serve((await created(response)).url)).headers.get('location');
    assert.equal((await fetch(composed)).status, 200);
  });

  /* -- a video, the way an agent attaches one ------------------------------ */

  // Not a playable one: the bucket does not look, and neither does the server.
  const reel = Buffer.alloc(3 * 1024 * 1024, 'flone');
  const FILE = join(folder, 'reel v1.mp4');
  await writeFile(FILE, reel);
  const send = (command, file = FILE) =>
    promisify(execFile)('sh', ['-c', command], { env: { ...process.env, FILE: file } });
  const announce = () =>
    tool('create_upload', { ticketId: ticket.ticketId, filename: 'reel v1.mp4', size: reel.length });

  let video;
  await check('create_upload hands out a command that is not proof of anything yet', async () => {
    video = await announce();
    assert.match(video.upload, /^curl /);
    assert.match(await refusal('finish_upload', { attachmentId: video.attachmentId }), /not arrived/);
    assert.equal((await serve(`/api/attachments/${video.attachmentId}`)).status, 404);
  });

  await check('the upload link refuses a file of another size or type', async () => {
    const other = join(folder, 'other.mp4');
    await writeFile(other, Buffer.alloc(reel.length + 1));
    await assert.rejects(send(video.upload, other), /40[03]/);
    await assert.rejects(send(video.upload.replace('video/mp4', 'text/html')), /403/);
  });

  await check('the command uploads it, and finish_upload posts it once', async () => {
    await send(video.upload);
    const posted = await tool('finish_upload', { attachmentId: video.attachmentId, body: 'Version 1' });
    assert.equal(posted.commented, true);
    const again = await tool('finish_upload', { attachmentId: video.attachmentId, body: 'Version 1' });
    assert.equal(again.commented, false);

    const detail = await tool('get_ticket', { ticketId: ticket.ticketId });
    assert.equal(detail.comments.length, 1);
    assert.equal(detail.comments[0].body, `Version 1\n\n${posted.markdown}`);
    assert.ok(detail.attachments.some((file) => file.attachmentId === video.attachmentId));
  });

  await check('it can be read from the middle, which is what seeking is', async () => {
    const response = await serve(`/api/attachments/${video.attachmentId}`);
    assert.equal(response.status, 302, `got ${response.status}`);
    video.link = response.headers.get('location');
    const part = await fetch(video.link, { headers: { range: 'bytes=1000000-1000099' } });
    assert.equal(part.status, 206, `got ${part.status}`);
    assert.equal(part.headers.get('content-type'), 'video/mp4');
    assert.deepEqual(Buffer.from(await part.arrayBuffer()), reel.subarray(1000000, 1000100));
  });

  await check('?download saves it under its name', async () => {
    const response = await serve(`/api/attachments/${video.attachmentId}?download`);
    const file = await fetch(response.headers.get('location'), { headers: { range: 'bytes=0-0' } });
    assert.equal(file.headers.get('content-disposition'), 'attachment; filename="reel-v1.mp4"');
  });

  await check('delete_attachment takes the video out of the bucket', async () => {
    await tool('delete_attachment', { attachmentId: video.attachmentId });
    assert.equal((await serve(`/api/attachments/${video.attachmentId}`)).status, 404);
    assert.equal((await fetch(video.link)).status, 404);
  });

  await check('a file nobody would play, and one over 1 GB, are refused before they are sent', async () => {
    const start = { ticketId: ticket.ticketId, size: 1 };
    assert.match(await refusal('create_upload', { ...start, filename: 'setup.exe' }), /Only PNG/);
    assert.match(
      await refusal('create_upload', { ...start, filename: 'a.mp4', size: 1024 ** 3 + 1 }),
      /larger than 1 GB/,
    );
  });

  /* -- the trust boundary, through the route ------------------------------- */

  await check('a .exe renamed .png is refused with a clear error', async () => {
    const blob = new Blob([Buffer.from('MZ ')], { type: 'application/octet-stream' });
    const response = await upload({ ticketId: ticket.ticketId, file: { blob, name: 'setup.png' } });
    assert.equal(response.status, 400, `got ${response.status}`);
    assert.match((await response.json()).error, /PNG, JPEG, GIF and WebP/);
  });

  await check('25 MB is refused with a clear error', async () => {
    const blob = new Blob([Buffer.alloc(25 * 1024 * 1024)], { type: 'image/png' });
    const response = await upload({ ticketId: ticket.ticketId, file: { blob, name: 'huge.png' } });
    assert.equal(response.status, 400, `got ${response.status}`);
    assert.match((await response.json()).error, /larger than 10 MB/);
  });

  await check('an empty file is refused', async () => {
    const blob = new Blob([], { type: 'image/png' });
    const response = await upload({ ticketId: ticket.ticketId, file: { blob, name: 'empty.png' } });
    assert.equal(response.status, 400, `got ${response.status}`);
  });

  await check('an issue in no organization of mine -> 404', async () => {
    const response = await upload({ ticketId: 'c00000000000000000000000', file: png() });
    assert.equal(response.status, 404, `got ${response.status}`);
  });

  await check('no target at all -> 404', async () => {
    const response = await upload({ file: png() });
    assert.equal(response.status, 404, `got ${response.status}`);
  });

  /* -- delete takes the row AND the object -------------------------------- */

  await check('deleting the issue removes the attachment', async () => {
    await tool('delete_ticket', { ticketId: ticket.ticketId });
    const response = await serve(uploaded.url);
    assert.equal(response.status, 404, `got ${response.status}`);
  });

  await check('...and the bucket object is really gone', async () => {
    // The presigned url minted before the delete is still cryptographically valid
    // for another few minutes, so a 404 here is the OBJECT being absent rather than
    // the credential expiring. This is the assertion that proves deleting reaches
    // the bucket and not just Postgres.
    const response = await fetch(presigned);
    assert.equal(response.status, 404, `the object survived the delete (${response.status})`);
  });

  await check('deleting the project takes a file that was on no issue', async () => {
    await tool('delete_project', { orgSlug: org.orgSlug, projectKey: 'SMK', confirmKey: 'SMK' });
    assert.equal((await fetch(composed)).status, 404);
  });
} finally {
  await rm(folder, { recursive: true, force: true });
  await tool('delete_organization', { orgSlug: org.orgSlug, confirmName: orgName });
  step(`delete_organization -> ${org.orgSlug}`);
}

console.log(`\nattachments smoke: ${passed} checks passed.`);
