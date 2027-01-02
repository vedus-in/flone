/**
 * What an attachment is allowed to be, and how it is named in the bucket.
 *
 * Everything here is pure, and asserted by `scripts/check-bucket.ts`. It is also
 * the trust boundary: `accept` on the file input is a convenience for the file
 * picker and nothing more, and an upload never has to have come from that input.
 *
 * NO `import 'server-only'`, and the second lib module without one (`result.ts` is
 * the other). The browser needs these rules too -- refusing a dropped PDF has to
 * be immediate and has to say something, and a 25 MB file should not be uploaded
 * just to be told no. THE POINT IS THAT IT IS THE SAME MODULE: a copy of the
 * allowlist in a client component is a copy that drifts, and the day it drifts the
 * browser and the server disagree about what is allowed. Nothing here is a secret
 * and nothing here touches a credential, so there is nothing to leak by bundling
 * it. `bucket.ts` -- which does hold the credential -- keeps its guard.
 *
 * NO DATABASE AND NO BUCKET IMPORT, on purpose: what needs both is `storage.ts`.
 */

/**
 * The four raster formats a screenshot is ever pasted as, and nothing else.
 *
 * NO SVG, deliberately and permanently. An SVG is a document: it can carry
 * `<script>`, and the browser executes it when the file is opened as a top-level
 * document -- which the serve route's redirect makes trivially possible. It would
 * be same-origin XSS delivered through an `<img>` tag, so it is excluded here
 * rather than mitigated downstream.
 */
export const IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const;

/** MP4 and MOV from cameras and editors, WebM from browser screen recorders. */
export const VIDEO_MIME_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'] as const;

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
/** Sent in one request with no resume, so past this a dropped connection costs too much. */
export const MAX_VIDEO_BYTES = 1024 * 1024 * 1024;

export function isVideo(type: string): boolean {
  return (VIDEO_MIME_TYPES as readonly string[]).includes(type);
}

const TYPE_BY_EXTENSION: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
};

/**
 * What a file is. The browser's word, or the name's when the browser has none:
 * Windows and Linux often report nothing for a `.mov`. A type that WAS reported is
 * never overruled, or an `.exe` renamed `.png` would become an image.
 */
export function mimeTypeOf(file: { name: string; type?: string }): string {
  if (file.type) return file.type;
  return TYPE_BY_EXTENSION[file.name.split('.').pop()?.toLowerCase() ?? ''] ?? '';
}

/** Closed literals, in one place, so a route and a check cannot drift apart. */
export const ATTACHMENT_ERRORS = {
  NO_FILE: 'Choose a file to attach.',
  WRONG_TYPE:
    'Only PNG, JPEG, GIF and WebP images, and MP4, MOV and WebM videos, can be attached.',
  TOO_LARGE: 'That image is larger than 10 MB.',
  VIDEO_TOO_LARGE: 'That video is larger than 1 GB.',
  NOT_CONFIGURED: 'Attachments are not configured on this server.',
  FAILED: 'That file could not be uploaded. Try again.',
} as const;

/**
 * Accepts or rejects a candidate upload on its declared type and its real size.
 *
 * THE MIME TYPE IS THE CLIENT'S CLAIM, and v1 takes it at face value: a `.exe`
 * renamed to `.png` is refused because the browser reports
 * `application/octet-stream` for it, but a genuinely crafted request can lie.
 * That is an accepted limit, not an oversight -- the bytes are never executed,
 * never served from this origin (the serve route redirects to the bucket), and
 * never re-encoded, so a lying mime type buys the liar a file in a private
 * bucket. Magic-byte sniffing is the upgrade if that ever stops being true.
 *
 * For an image sent through this server the size is the file's OWN length. For a
 * direct upload it is a claim, and `finishUpload` checks it against the bucket.
 * `size === 0` is refused: an empty image is a failed screenshot capture, and
 * storing it just makes a broken image in someone's description.
 */
export function validateUpload(file: { type: string; size: number }): string | null {
  if (file.size === 0) return ATTACHMENT_ERRORS.NO_FILE;
  if (isVideo(file.type)) {
    return file.size > MAX_VIDEO_BYTES ? ATTACHMENT_ERRORS.VIDEO_TOO_LARGE : null;
  }
  if (!(IMAGE_MIME_TYPES as readonly string[]).includes(file.type)) {
    return ATTACHMENT_ERRORS.WRONG_TYPE;
  }
  if (file.size > MAX_ATTACHMENT_BYTES) return ATTACHMENT_ERRORS.TOO_LARGE;
  return null;
}

/** The same question about a file just picked, whose type the browser may not know. */
export function canAttach(file: { name: string; type: string; size: number }): boolean {
  return validateUpload({ type: mimeTypeOf(file), size: file.size }) === null;
}

/**
 * A filename safe to put in an object key, in alt text, and in a log line.
 *
 * Everything outside `[A-Za-z0-9._-]` collapses to a hyphen, which takes care of
 * `../`, of absolute paths, of a Windows `C:\` prefix, of control characters and
 * of the whole class of "the name was also a command". Leading dots go too, so a
 * name cannot start a hidden file or be `..`.
 *
 * The result is decoration: the key's uniqueness comes from the row's cuid, so a
 * name that sanitizes down to nothing is simply replaced with `file`.
 */
export function sanitizeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  const cleaned = base
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^[.-]+/, '')
    .slice(0, 80);
  return cleaned.length > 0 ? cleaned : 'file';
}

/**
 * `attachments/<projectId>/<attachmentId>-<sanitized filename>`.
 *
 * Traceable without the database, which is the whole point of the shape: someone
 * looking at a bucket listing at 3am can tell which project an object belongs to
 * and what it was called, with no query and no export.
 *
 * THE PROJECT, NOT THE ISSUE. An image can be pasted into an issue that does not
 * exist yet, and an object key cannot be rewritten later -- an object is not
 * renamed, it is copied and deleted. So the key names the one owner that is always
 * known and never changes. Rows written before this used the issue id; nothing
 * rewrites them, because the key is opaque and always read from the row.
 */
export function attachmentKey(
  projectId: string,
  attachmentId: string,
  filename: string,
): string {
  return `attachments/${projectId}/${attachmentId}-${sanitizeFilename(filename)}`;
}

/* -------------------------------------------------------------------------- */
/* In the Markdown                                                             */
/* -------------------------------------------------------------------------- */

/** On the end of a video's address, so the renderer draws a player, not an image. */
const VIDEO_MARK = '#video';

/** A file as a body names it. */
export type EmbeddedFile = { id: string; name: string; video: boolean };

export function embedOf({ id, name, video }: EmbeddedFile): string {
  return `![${name}](/api/attachments/${id}${video ? VIDEO_MARK : ''})`;
}

/** The Markdown that shows an attachment in a description, comment or document. */
export function embed(file: { id: string; filename: string; mimeType: string }): string {
  return embedOf({ id: file.id, name: file.filename, video: isVideo(file.mimeType) });
}

/** The attachment an image address points at, else null. */
export function fileAt(src: unknown): { id: string; video: boolean } | null {
  if (typeof src !== 'string') return null;
  const match = /^\/api\/attachments\/([0-9a-f-]{36})(#video)?$/.exec(src);
  return match ? { id: match[1], video: match[2] !== undefined } : null;
}

const EMBED = /!\[([^\]\n]*)\]\(\/api\/attachments\/([0-9a-f-]{36})(#video)?\)/g;

/**
 * A body as its editor shows it: the words, and the files at the end of it.
 *
 * Only whole lines of files at the very end are taken. One with words after it was
 * put there on purpose, so it stays in the text as the Markdown it is.
 */
export function splitFiles(body: string): { text: string; files: EmbeddedFile[] } {
  const lines = body.split('\n');
  const files: EmbeddedFile[] = [];
  let end = lines.length;

  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index];
    if (line.trim() === '') continue;
    // At the margin only: indented, it belongs to the list item above it.
    if (!line.startsWith('![') || line.replace(EMBED, '').trim() !== '') break;
    files.unshift(
      ...Array.from(line.matchAll(EMBED), ([, name, id, mark]) => ({
        id,
        name,
        video: mark !== undefined,
      })),
    );
    end = index;
  }

  return { text: lines.slice(0, end).join('\n').trimEnd(), files };
}

/** The body to store: what `splitFiles` takes apart. */
export function joinFiles(text: string, files: readonly EmbeddedFile[]): string {
  return [text.trim(), files.map(embedOf).join('\n')].filter(Boolean).join('\n\n');
}

/**
 * Where to insert at `caret` without landing inside an image or a link to a file.
 *
 * A caret is a number, and the text before it changes length when an upload
 * finishes, so a second file could be written into the middle of the first one.
 */
export function outsideEmbeds(text: string, caret: number): number {
  for (const match of text.matchAll(/!\[[^\]\n]*\]\([^)\n]*\)/g)) {
    const end = match.index + match[0].length;
    if (match.index < caret && caret < end) return end;
  }
  return caret;
}

/* -------------------------------------------------------------------------- */
/* Saying no, in words                                                         */
/* -------------------------------------------------------------------------- */

/** Kept in one place: the sentence and the allowlist must not drift apart. */
export const ALLOWED_LABEL =
  'PNG, JPEG, GIF and WebP images up to 10 MB, and MP4, MOV and WebM videos up to 1 GB';

/** One decimal, because "24.4 MB" answers "how far over?" and "24 MB" does not. */
export function formatBytes(size: number): string {
  if (size < 1024) return `${size} bytes`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  if (size < 1024 * 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  return `${(size / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

/** A pathological filename must not be able to push the layout around. */
function trimName(name: string): string {
  const clean = name.replace(/\s+/g, ' ').trim();
  return clean.length > 48 ? `${clean.slice(0, 47)}…` : clean;
}

/**
 * What to tell someone who just dropped the wrong thing, or null when nothing was
 * refused.
 *
 * SILENCE WAS THE BUG THIS FIXES. Dropping a PDF on a comment box used to do
 * nothing at all -- no upload, no message, no clue that the file was even seen --
 * which reads as a broken feature rather than as a refused file. So the message
 * names the file, says why, and says what would work instead.
 *
 * It re-runs `validateUpload` rather than taking a reason as an argument, so the
 * words can never describe a rule the server does not actually apply.
 */
export function rejectionMessage(
  rejected: ReadonlyArray<{ name: string; type: string; size: number }>,
): string | null {
  if (rejected.length === 0) return null;

  if (rejected.length > 1) {
    return `${rejected.length} files were not attached. You can attach ${ALLOWED_LABEL}.`;
  }

  const file = rejected[0];
  const name = trimName(file.name);

  switch (validateUpload({ type: mimeTypeOf(file), size: file.size })) {
    case ATTACHMENT_ERRORS.TOO_LARGE:
      return `“${name}” is ${formatBytes(file.size)}. Images must be 10 MB or smaller.`;
    case ATTACHMENT_ERRORS.VIDEO_TOO_LARGE:
      return `“${name}” is ${formatBytes(file.size)}. Videos must be 1 GB or smaller.`;
    case ATTACHMENT_ERRORS.NO_FILE:
      return `“${name}” is empty, so there is nothing to attach.`;
    default:
      return `“${name}” cannot be attached. You can attach ${ALLOWED_LABEL}.`;
  }
}
