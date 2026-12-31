import { randomUUID } from 'node:crypto';

import { ATTACHMENT_ERRORS, isVideo, sanitizeFilename, validateUpload } from '@/lib/attachments';
import {
  AuthzError,
  isNextControlFlowError,
  requireProject,
  requireTicket,
  requireUser,
} from '@/lib/authz';
import { bucketConfig, putObject } from '@/lib/bucket';
import { ERRORS } from '@/lib/result';
import { LIMITS, consume, uploadUserKey } from '@/lib/rate-limit';
import {
  StorageFullError,
  accountOf,
  completeUpload,
  discardAttachment,
  reserveUpload,
} from '@/lib/storage';
import { cuid } from '@/lib/validation';

/**
 * Image upload: `POST /api/attachments`, multipart, one file per call.
 *
 * IMAGES ONLY, because the file is held in this process's memory on its way to the
 * bucket. A video would take the server down, so it goes straight to the bucket
 * instead; see `src/app/(app)/attachment-actions.ts`.
 *
 * WHY A ROUTE HANDLER AND NOT A SERVER ACTION. Actions are capped at
 * `bodySizeLimit: '512kb'` (SPEC 4.8) and that cap is global -- raising it to
 * 10 MB to carry a screenshot would raise it for every form in the application,
 * including the unauthenticated ones. A route handler takes the body without
 * moving that ceiling for anything else. This is the third route handler in the
 * repo and, like the other two, it exposes no resource: one verb, no nouns, and
 * no way to enumerate anything.
 *
 * CSRF: the same argument as `/api/mcp` (SPEC 4.6, as amended). `sameSite='lax'`
 * omits the session cookie from a cross-site POST, so a forged upload arrives
 * unauthenticated and is refused by `requireUser`. A cross-site caller cannot set
 * an `Authorization` header either. The response is JSON with no CORS, so nothing
 * cross-origin can read it even if it could send it.
 *
 * AUTHORIZATION IS THE TARGET'S, not the file's, and there are two targets:
 *
 *   `ticketId` -- pasting into an existing issue or one of its comments.
 *   `projectId` -- pasting into a body that does not exist yet: the new-issue
 *                  dialog and the recurring-template form both compose a
 *                  description before there is a row to hang it on.
 *
 * Either way the id is walked up to its organization inside one query, so a member
 * of another tenant gets the same 404 as a nonexistent target. Any member who can
 * see a project can attach in it -- the same rule as editing an issue description,
 * which is where the image ends up.
 *
 * A ticket target is preferred when both are sent, because it records the issue
 * for cleanup; the project comes from the AUTHORIZED ticket row in that case and
 * never from the request, so a forged `projectId` cannot file an object under
 * another project.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

function json(body: unknown, status: number): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

export async function POST(request: Request): Promise<Response> {
  try {
    // A missing bucket is a server-configuration answer, not a bad request, and
    // it is checked before anything is parsed: uploading 10 MB only to discover
    // there is nowhere to put it wastes the user's connection.
    if (!bucketConfig()) {
      console.error('[attachments] not_configured');
      return json({ error: ATTACHMENT_ERRORS.NOT_CONFIGURED }, 503);
    }

    const user = await requireUser();

    // Keyed on the USER, not the IP: every uploader is an authenticated member,
    // and the thing being rationed is bucket space rather than CPU. It caps what
    // one compromised or careless account can write in an hour and nothing else.
    if (!consume(uploadUserKey(user.id), LIMITS.UPLOAD_USER.limit, LIMITS.UPLOAD_USER.windowMs)) {
      return json({ error: ERRORS.RATE_LIMITED }, 429);
    }

    const form = await request.formData();

    const ticketId = cuid.safeParse(form.get('ticketId'));
    const projectId = cuid.safeParse(form.get('projectId'));
    // Neither target is even well-formed: nothing to look up, and a 404 says so
    // without distinguishing "malformed" from "not yours".
    if (!ticketId.success && !projectId.success) return json({ error: ERRORS.NOT_FOUND }, 404);

    const file = form.get('file');
    if (!(file instanceof File)) return json({ error: ATTACHMENT_ERRORS.NO_FILE }, 400);

    const rejection = isVideo(file.type) ? ATTACHMENT_ERRORS.WRONG_TYPE : validateUpload(file);
    if (rejection) return json({ error: rejection }, 400);

    // The authorization walk. Everything above this line is shape checking.
    // `target.projectId` comes out of the walked row in both branches.
    const target = ticketId.success
      ? await requireTicket(ticketId.data).then((ctx) => ({
          projectId: ctx.project.id,
          ticketId: ctx.ticket.id,
        }))
      : await requireProject(projectId.data!).then((ctx) => ({
          projectId: ctx.project.id,
          ticketId: null,
        }));

    const filename = sanitizeFilename(file.name);
    // The row first, unfinished, so that the space is taken before the file is
    // sent. A failed PUT takes it away again, and one this process dies during is
    // given up by the scheduler.
    const { id, key } = await reserveUpload({
      accountId: accountOf(user),
      uploadedById: user.id,
      projectId: target.projectId,
      ticketId: target.ticketId,
      filename,
      mimeType: file.type,
      size: file.size,
    });

    try {
      await putObject(key, await file.arrayBuffer(), file.type);
      if (!(await completeUpload(id, accountOf(user)))) throw new Error('upload_expired');
    } catch (e) {
      await discardAttachment(id);
      throw e;
    }

    // A relative URL, so it works under any origin and needs no `APP_URL`.
    return json({ id, url: `/api/attachments/${id}`, filename }, 201);
  } catch (e) {
    if (isNextControlFlowError(e)) throw e;

    if (e instanceof AuthzError) {
      switch (e.kind) {
        case 'UNAUTHENTICATED':
          return json({ error: ERRORS.UNAUTHENTICATED }, 401);
        case 'FORBIDDEN':
          return json({ error: ERRORS.FORBIDDEN }, 403);
        default:
          return json({ error: ERRORS.NOT_FOUND }, 404);
      }
    }

    if (e instanceof StorageFullError) return json({ error: e.message }, 413);

    // A short code plus a correlation id -- never the error, which for a failed
    // PUT carries the presigned URL, and that URL is a credential (SPEC 4.7).
    console.error(`[attachments] upload_failed ref=${randomUUID().slice(0, 8)}`);
    return json({ error: ATTACHMENT_ERRORS.FAILED }, 500);
  }
}
