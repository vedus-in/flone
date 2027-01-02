'use server';

/**
 * Uploading straight to the bucket, and deleting one file.
 *
 * Two calls with the upload between them: `startUpload` takes the space and hands
 * back a signed link, the caller sends the file to the bucket itself, and
 * `finishUpload` asks the bucket what arrived. The browser and the MCP tools use
 * the same pair. Images from the browser still go through `/api/attachments`,
 * which also works on a bucket that accepts nothing from a web page.
 */

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import {
  requireAttachment,
  requireAuthorOrRole,
  requireProject,
  requireTicket,
  requireUser,
  runAction,
  ticketPath,
} from '@/lib/authz';
import { INVALID_INPUT } from '@/lib/action-input';
import {
  ATTACHMENT_ERRORS,
  embed,
  mimeTypeOf,
  sanitizeFilename,
  validateUpload,
} from '@/lib/attachments';
import { bucketConfig, statObject, uploadUrl } from '@/lib/bucket';
import { LIMITS, consume, uploadUserKey } from '@/lib/rate-limit';
import { ERRORS, fail, ok, type ActionResult } from '@/lib/result';
import {
  StorageFullError,
  UPLOAD_LINK_SECONDS,
  accountOf,
  completeUpload,
  discardAttachment,
  reserveUpload,
} from '@/lib/storage';
import { cuid } from '@/lib/validation';

const NOT_ARRIVED = 'The file has not arrived yet. Upload it first, then finish.';
const WRONG_FILE = 'The file that arrived is not the one that was announced. Start again.';
const EXPIRED = 'This upload was not finished in time. Start again.';
const UNREACHABLE = 'The file storage did not answer. Try again in a minute.';

/** An issue when there is one, else the project the text is being written in. */
type Target = { ticketId: string } | { projectId: string };

export type StartedUpload = {
  id: string;
  /** Where to PUT the file. Works for an hour, for this file only. */
  url: string;
  /** Must be sent as `content-type`: it is part of the signature. */
  mimeType: string;
  filename: string;
};

const startSchema = z.object({
  ticketId: cuid.optional(),
  projectId: cuid.optional(),
  name: z.string().min(1).max(500),
  type: z.string().max(200),
  size: z.number().int().nonnegative().safe(),
});

export async function startUpload(
  input: Target & { name: string; type: string; size: number },
): Promise<{ upload: StartedUpload | null; error: string | null }> {
  const started: { upload: StartedUpload | null } = { upload: null };

  const result = await runAction(async () => {
    const user = await requireUser();
    const parsed = startSchema.safeParse(input);
    if (!parsed.success) return fail(INVALID_INPUT);
    const { ticketId, projectId, name, size } = parsed.data;

    if (!bucketConfig()) return fail(ATTACHMENT_ERRORS.NOT_CONFIGURED);

    const mimeType = mimeTypeOf(parsed.data);
    const rejection = validateUpload({ type: mimeType, size });
    if (rejection) return fail(rejection);

    // The project always comes out of the walked row, never from the request.
    const ctx = ticketId ? await requireTicket(ticketId) : await requireProject(projectId ?? '');

    if (!consume(uploadUserKey(user.id), LIMITS.UPLOAD_USER.limit, LIMITS.UPLOAD_USER.windowMs)) {
      return fail(ERRORS.RATE_LIMITED);
    }

    const filename = sanitizeFilename(name);
    try {
      const { id, key } = await reserveUpload({
        accountId: accountOf(user),
        uploadedById: user.id,
        projectId: ctx.project.id,
        ticketId: ticketId ?? null,
        filename,
        mimeType,
        size,
      });
      const url = uploadUrl(key, { mimeType, size }, UPLOAD_LINK_SECONDS);
      started.upload = { id, url, mimeType, filename };
    } catch (e) {
      if (e instanceof StorageFullError) return fail(e.message);
      throw e;
    }
    return ok();
  });

  return { upload: started.upload, error: result.ok ? null : result.error };
}

const idSchema = z.string().uuid();

export type FinishedUpload = {
  id: string;
  filename: string;
  /** Shows the file wherever it is put in a description, comment or document. */
  markdown: string;
  /** False when an earlier call had already finished it. */
  first: boolean;
};

/**
 * Checks what arrived and makes it a real attachment.
 *
 * The bucket's word is the only one taken. A file of any other size than the one
 * that was announced, and so counted, is deleted.
 */
export async function finishUpload(
  id: string,
): Promise<{ file: FinishedUpload | null; error: string | null }> {
  const finished: { file: FinishedUpload | null } = { file: null };

  const result = await runAction(async () => {
    const user = await requireUser();
    const parsed = idSchema.safeParse(id);
    if (!parsed.success) return fail(ERRORS.NOT_FOUND);

    const { attachment } = await requireAttachment(parsed.data);
    if (attachment.uploadedById !== user.id) {
      return fail(`${attachment.uploadedBy.name} started this upload, so only they can finish it.`);
    }

    let first = attachment.uploadExpiresAt !== null;
    if (first) {
      const stored = await statObject(attachment.key).catch(() => {
        console.error('[attachments] bucket_not_answering');
        return undefined;
      });
      if (stored === undefined) return fail(UNREACHABLE);
      if (stored === null) return fail(NOT_ARRIVED);
      if (stored.size !== attachment.size || stored.mimeType !== attachment.mimeType) {
        await discardAttachment(attachment.id);
        return fail(WRONG_FILE);
      }
      if (!(await completeUpload(attachment.id, accountOf(user)))) {
        // Another call may have finished it while this one was asking the bucket.
        const again = await requireAttachment(attachment.id);
        if (again.attachment.uploadExpiresAt !== null) return fail(EXPIRED);
        first = false;
      }
      revalidatePath('/account');
    }

    finished.file = {
      id: attachment.id,
      filename: attachment.filename,
      markdown: embed(attachment),
      first,
    };
    return ok();
  });

  return { file: finished.file, error: result.ok ? null : result.error };
}

/**
 * Deletes one file for good, finished or not.
 *
 * Whoever uploaded it may, and so may the person whose agent did, since it is their
 * storage. Otherwise it takes an admin. The text that shows it is left alone: the
 * player says the video was deleted, which is a better record than a gap.
 */
export async function deleteAttachment(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireUser();
    const parsed = idSchema.safeParse(id);
    if (!parsed.success) return fail(ERRORS.NOT_FOUND);

    const ctx = await requireAttachment(parsed.data);
    if (ctx.attachment.uploadedBy.agentOwnerId !== user.id) {
      requireAuthorOrRole(ctx, ctx.attachment.uploadedById, 'ADMIN');
    }
    const { ticketId } = ctx.attachment;
    const page = ticketId ? await requireTicket(ticketId) : null;
    await discardAttachment(ctx.attachment.id);

    revalidatePath('/account');
    if (page) revalidatePath(ticketPath(page.org, page.project, page.ticket.number));
    return ok('File deleted.');
  });
}

/**
 * Takes back a file its uploader took off a draft.
 *
 * One that an issue has by now stays: the draft may have been filed without its author
 * hearing of it, when the answer was lost on the way.
 */
export async function discardDraftFile(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireUser();
    const parsed = idSchema.safeParse(id);
    if (!parsed.success) return fail(ERRORS.NOT_FOUND);

    const { attachment } = await requireAttachment(parsed.data);
    if (attachment.uploadedById !== user.id) return fail(ERRORS.NOT_FOUND);
    await discardAttachment(attachment.id, { unlessFiled: true });

    revalidatePath('/account');
    return ok();
  });
}
