/**
 * Getting one file into the bucket, for whatever is drawing it.
 *
 * A VIDEO DOES NOT GO THE SAME WAY AS AN IMAGE. An image is posted to this app,
 * which works with any bucket. A video is far too big for that, so the browser
 * sends it straight to the bucket, which has to allow it (docs/self-hosting.md).
 */

import {
  deleteAttachment,
  finishUpload,
  startUpload,
  type StartedUpload,
} from '@/app/(app)/attachment-actions';
import { ATTACHMENT_ERRORS, isVideo, mimeTypeOf, type EmbeddedFile } from '@/lib/attachments';

const NOT_SENT = 'The video could not be sent to storage. Check your connection and try again.';

/**
 * What the upload is authorized against.
 *
 * A ticket where one exists, and a PROJECT where one does not: the new-issue
 * dialog and the recurring-template form both compose a description before there
 * is any row to attach it to, and with only a ticket target those two surfaces
 * could not upload at all.
 */
export type AttachTarget = { ticketId: string } | { projectId: string };

type UploadOptions = {
  /** Bytes sent so far. Only a video reports any. */
  onProgress: (sent: number) => void;
  /** Stops a video on the spot. An image goes on: whoever asked stops waiting for it. */
  signal?: AbortSignal;
};

/** The message is ours and safe to show. Anything else that is thrown is not. */
class UploadError extends Error {}

/** What to show for anything `uploadFile` threw. */
export function uploadMessage(error: unknown): string {
  return error instanceof UploadError ? error.message : ATTACHMENT_ERRORS.FAILED;
}

export function uploadFile(
  target: AttachTarget,
  file: File,
  options: UploadOptions,
): Promise<EmbeddedFile> {
  return isVideo(mimeTypeOf(file)) ? uploadVideo(target, file, options) : uploadImage(target, file);
}

async function uploadImage(target: AttachTarget, file: File): Promise<EmbeddedFile> {
  const body = new FormData();
  // One field or the other; the route re-derives the project from whichever
  // it can authorize, never from anything else sent here.
  if ('ticketId' in target) body.set('ticketId', target.ticketId);
  else body.set('projectId', target.projectId);
  // The route goes by the type alone, and some browsers report none.
  body.set('file', file.type ? file : new File([file], file.name, { type: mimeTypeOf(file) }));

  const response = await fetch('/api/attachments', { method: 'POST', body });
  const result = (await response.json().catch(() => null)) as
    | { id?: string; filename?: string; error?: string }
    | null;

  if (!response.ok || !result?.id) {
    // The route answers with closed literals only, so its message is safe to
    // show verbatim; anything unexpected falls back to ours.
    throw new UploadError(
      typeof result?.error === 'string' ? result.error : ATTACHMENT_ERRORS.FAILED,
    );
  }
  return { id: result.id, name: result.filename ?? 'image', video: false };
}

async function uploadVideo(
  target: AttachTarget,
  file: File,
  { onProgress, signal }: UploadOptions,
): Promise<EmbeddedFile> {
  const { upload, error } = await startUpload({
    ...target,
    name: file.name,
    type: file.type,
    size: file.size,
  });
  if (!upload) throw new UploadError(error ?? ATTACHMENT_ERRORS.FAILED);

  try {
    await sendToBucket(upload, file, { onProgress, signal });
    const { file: finished, error: refused } = await finishUpload(upload.id);
    if (!finished) throw new UploadError(refused ?? ATTACHMENT_ERRORS.FAILED);
    return { id: finished.id, name: finished.filename, video: true };
  } catch (e) {
    // Gives the space back now. If this fails too, it is given back in three hours.
    await deleteAttachment(upload.id).catch(() => undefined);
    throw e;
  }
}

/** `fetch` cannot say how much of a file has gone up; this can. */
function sendToBucket(
  upload: StartedUpload,
  file: File,
  { onProgress, signal }: UploadOptions,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const stop = () => request.abort();
    request.open('PUT', upload.url);
    request.setRequestHeader('content-type', upload.mimeType);
    request.upload.onprogress = (event) => onProgress(event.loaded);
    request.onload = () =>
      request.status >= 200 && request.status < 300 ? resolve() : reject(new UploadError(NOT_SENT));
    request.onerror = () => reject(new UploadError(NOT_SENT));
    request.onabort = () => reject(new UploadError(NOT_SENT));
    request.onloadend = () => signal?.removeEventListener('abort', stop);
    signal?.addEventListener('abort', stop);
    // It may have been called off while the link was being asked for.
    if (signal?.aborted) reject(new UploadError(NOT_SENT));
    else request.send(file);
  });
}
