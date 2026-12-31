'use client';

import {
  useRef,
  useState,
  type ClipboardEvent,
  type ComponentProps,
  type DragEvent,
  type RefObject,
} from 'react';

import {
  deleteAttachment,
  finishUpload,
  startUpload,
  type StartedUpload,
} from '@/app/(app)/attachment-actions';
import { IconAttach } from '@/components/icons';
import { FormError, Textarea } from '@/components/ui';
// The SAME rules the upload route validates with. Not a copy -- see that module's
// header for why it is one of the two lib modules without `server-only`.
import {
  ALLOWED_LABEL,
  ATTACHMENT_ERRORS,
  IMAGE_MIME_TYPES,
  VIDEO_MIME_TYPES,
  isVideo,
  mimeTypeOf,
  rejectionMessage,
  validateUpload,
} from '@/lib/attachments';

/**
 * Pasting, dropping and picking an image or a video into a Markdown textarea.
 *
 * The whole feature on the client is: put the file on the server, then edit the
 * caller's text. There is no editor, no preview pane and no upload widget --
 * the textarea stays a textarea, and what lands in it is the Markdown
 * `![name](/api/attachments/<id>)` that `Prose` knows how to render. That
 * is why this is a hook over a controlled value instead of a component: the
 * description editor, the comment composer and the in-place comment editor each
 * already own their draft, and none of them has to hand it over.
 *
 * WHILE AN UPLOAD IS IN FLIGHT a placeholder holds the spot:
 *
 *     ![uploading screenshot.png…](#upload-3)
 *
 * The `#upload-N` token is what makes the replacement safe when two files are
 * pasted at once or the same file is pasted twice -- matching on the filename
 * alone would swap the wrong one. On success the placeholder becomes the real
 * file; on failure it is removed and the caller shows the error. Either way the
 * text the user typed around it is untouched, which is the entire reason the
 * current draft is read from a ref rather than from the closure: uploads take
 * seconds and people keep typing.
 *
 * A REFUSAL IS AN ANSWER AND MUST LOOK LIKE ONE. Dropping a PDF on a comment box
 * used to do nothing whatsoever -- no upload, no message, nothing to distinguish a
 * refused file from a broken feature -- and letting the browser have the drop
 * instead is worse still: it navigates to the file and takes the half-written issue
 * with it. So every file drop is intercepted, and anything unsupported comes back
 * named, with the reason, from `rejectionMessage`.
 *
 * The rules are IMPORTED from `src/lib/attachments.ts`, the same module the upload
 * route validates with, and are not restated here. That is what stops the browser
 * refusing something the server would have accepted, and what stops 25 MB being
 * uploaded over a hotel connection to be told no at the far end. `accept` on the
 * file input is still only a picker convenience, and the server still re-checks
 * everything: this is a faster no, not the only one.
 *
 * A VIDEO DOES NOT GO THE SAME WAY AS AN IMAGE. An image is posted to this app,
 * which works with any bucket. A video is far too big for that, so the browser
 * sends it straight to the bucket, which has to allow it (docs/self-hosting.md).
 */

const NOT_SENT = 'The video could not be sent to storage. Check your connection and try again.';

/** The message is ours and safe to show. Anything else that is thrown is not. */
class UploadError extends Error {}

type Uploaded = { id: string; markdown: string };

async function uploadImage(target: AttachTarget, file: File): Promise<Uploaded> {
  const body = new FormData();
  // One field or the other; the route re-derives the project from whichever
  // it can authorize, never from anything else sent here.
  if ('ticketId' in target) body.set('ticketId', target.ticketId);
  else body.set('projectId', target.projectId);
  // The route goes by the type alone, and some browsers report none.
  body.set('file', file.type ? file : new File([file], file.name, { type: mimeTypeOf(file) }));

  const response = await fetch('/api/attachments', { method: 'POST', body });
  const result = (await response.json().catch(() => null)) as
    | { id?: string; url?: string; filename?: string; error?: string }
    | null;

  if (!response.ok || !result?.id || !result.url) {
    // The route answers with closed literals only, so its message is safe to
    // show verbatim; anything unexpected falls back to ours.
    throw new UploadError(
      typeof result?.error === 'string' ? result.error : ATTACHMENT_ERRORS.FAILED,
    );
  }
  return { id: result.id, markdown: `![${result.filename ?? file.name}](${result.url})` };
}

async function uploadVideo(
  target: AttachTarget,
  file: File,
  onProgress: (percent: number) => void,
): Promise<Uploaded> {
  const { upload, error } = await startUpload({
    ...target,
    name: file.name,
    type: file.type,
    size: file.size,
  });
  if (!upload) throw new UploadError(error ?? ATTACHMENT_ERRORS.FAILED);

  try {
    await sendToBucket(upload, file, onProgress);
    const { file: finished, error: refused } = await finishUpload(upload.id);
    if (!finished) throw new UploadError(refused ?? ATTACHMENT_ERRORS.FAILED);
    return finished;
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
  onProgress: (percent: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('PUT', upload.url);
    request.setRequestHeader('content-type', upload.mimeType);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.floor((event.loaded / event.total) * 100));
    };
    request.onload = () =>
      request.status >= 200 && request.status < 300 ? resolve() : reject(new UploadError(NOT_SENT));
    request.onerror = () => reject(new UploadError(NOT_SENT));
    request.send(file);
  });
}

/**
 * What the upload is authorized against.
 *
 * A ticket where one exists, and a PROJECT where one does not: the new-issue
 * dialog and the recurring-template form both compose a description before there
 * is any row to attach it to, and with only a ticket target those two surfaces
 * could not upload at all.
 */
export type AttachTarget = { ticketId: string } | { projectId: string };

type UseImageAttachOptions = {
  target: AttachTarget;
  /** The textarea being typed into. Both the caret and, uncontrolled, the text. */
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  /**
   * CONTROLLED CALLERS PASS BOTH; uncontrolled callers pass neither.
   *
   * The issue editors and the comment boxes hold their draft in state, so the
   * file has to be inserted through them or React overwrites it on the next
   * render. The recurring-template forms are deliberately uncontrolled native
   * controls -- `ActionForm` puts a rejected submit back through `form.elements`,
   * which only reaches real ones -- so there the DOM node IS the draft and this
   * writes to it directly.
   */
  value?: string;
  onValueChange?: (next: string) => void;
  /** Take no files for now, however they arrive. */
  locked?: boolean;
};

export type ImageAttach = {
  /** Spread onto the textarea. */
  textareaProps: {
    onPaste: (event: ClipboardEvent<HTMLTextAreaElement>) => void;
    onDrop: (event: DragEvent<HTMLTextAreaElement>) => void;
    onDragOver: (event: DragEvent<HTMLTextAreaElement>) => void;
    onDragEnter: (event: DragEvent<HTMLTextAreaElement>) => void;
    onDragLeave: () => void;
    /** Present only while files are over the field; styled by `globals.css`. */
    'data-dragging'?: 'true';
  };
  /** For the attach button, or anything else holding files. */
  upload: (files: FileList | File[] | null) => void;
  /** True while at least one upload is in flight. */
  uploading: boolean;
  /** How much of the video going up has gone, 0 to 100: the slowest of several. Null for an image. */
  progress: number | null;
  /** The ids of everything uploaded so far, for a form whose issue does not exist yet. */
  uploadedIds: RefObject<string[]>;
  /** True while the caller is not taking files. */
  locked: boolean;
  error: string | null;
};

export function useImageAttach({
  target,
  value,
  onValueChange,
  textareaRef,
  locked = false,
}: UseImageAttachOptions): ImageAttach {
  // The draft as of this render, kept in a ref so an upload that finishes in ten
  // seconds edits the text as it is THEN, not as it was when the paste happened.
  const latest = useRef(value ?? '');
  if (onValueChange) latest.current = value ?? '';

  const [inFlight, setInFlight] = useState(0);
  /** Percent sent of each video going up, by its `#upload-N` number. */
  const [sent, setSent] = useState<Record<number, number>>({});
  const uploadedIds = useRef<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const token = useRef(0);

  function read(): string {
    return onValueChange ? latest.current : (textareaRef.current?.value ?? '');
  }

  function write(next: string): void {
    if (onValueChange) {
      // Written to the ref as well as pushed up, so two files in one paste do not
      // both insert at the same offset in the same stale string.
      latest.current = next;
      onValueChange(next);
      return;
    }
    const el = textareaRef.current;
    if (el) el.value = next;
  }

  function insertAtCaret(text: string): void {
    const current = read();
    const caret = textareaRef.current?.selectionStart ?? current.length;
    const before = current.slice(0, caret);
    const after = current.slice(caret);
    // Markdown needs the file to start its own line, or it lands mid-paragraph
    // and the surrounding sentence wraps around it.
    const lead = before.length > 0 && !before.endsWith('\n') ? '\n' : '';
    write(`${before}${lead}${text}\n${after}`);
  }

  async function uploadOne(file: File): Promise<void> {
    const number = (token.current += 1);
    const placeholder = `![uploading ${file.name}…](#upload-${number})`;
    insertAtCaret(placeholder);
    setInFlight((count) => count + 1);

    try {
      const uploaded = isVideo(mimeTypeOf(file))
        ? await uploadVideo(target, file, (percent) =>
            setSent((all) => ({ ...all, [number]: percent })),
          )
        : await uploadImage(target, file);
      uploadedIds.current.push(uploaded.id);
      write(read().replace(placeholder, uploaded.markdown));
    } catch (e) {
      write(read().replace(`${placeholder}\n`, '').replace(placeholder, ''));
      setError(e instanceof UploadError ? e.message : ATTACHMENT_ERRORS.FAILED);
    } finally {
      setInFlight((count) => count - 1);
      setSent(({ [number]: _done, ...others }) => others);
    }
  }

  const percents = Object.values(sent);
  const allowed = (file: File) =>
    validateUpload({ type: mimeTypeOf(file), size: file.size }) === null;

  /**
   * Sort the batch into what can be uploaded and what has to be explained.
   *
   * The rules come from `@/lib/attachments` -- the SAME module the route validates
   * with -- so the browser cannot refuse something the server would have taken, or
   * spend a minute uploading 25 MB that the server was always going to reject.
   */
  function upload(files: FileList | File[] | null): void {
    const all = Array.from(files ?? []);
    if (locked || all.length === 0) return;

    const accepted = all.filter(allowed);
    const rejected = all.filter((file) => !allowed(file));

    // Always assigned, so a previous complaint clears when the next drop is fine.
    setError(rejectionMessage(rejected));

    // Sequential, so the placeholders keep the order the files arrived in.
    void accepted.reduce<Promise<void>>(
      (queue, file) => queue.then(() => uploadOne(file)),
      Promise.resolve(),
    );
  }

  /** A drag or a paste carrying files at all -- supported or not. */
  function carriesFiles(transfer: DataTransfer | null | undefined): boolean {
    return (transfer?.files?.length ?? 0) > 0 || (transfer?.types.includes('Files') ?? false);
  }

  return {
    textareaProps: {
      onPaste: (event) => {
        const files = Array.from(event.clipboardData?.files ?? []);
        // No file at all: an ordinary text paste, left completely alone.
        if (files.length === 0) return;

        // A file AND text, none of the files allowed -- copying out of Word or
        // Excel does this -- is a TEXT paste that happens to carry a file, and
        // swallowing it to complain about the file would break the most common
        // action in the app to explain something nobody asked about. An image wins
        // over text, because pasting a screenshot from a web page is the whole
        // feature and that clipboard always carries markup too.
        if (!files.some(allowed) && event.clipboardData.types.includes('text/plain')) return;

        event.preventDefault();
        upload(files);
      },
      onDrop: (event) => {
        setDragging(false);
        if (!carriesFiles(event.dataTransfer)) return;
        // EVERY file drop is intercepted, not just an acceptable one. Letting an
        // unsupported file through to the browser's default means NAVIGATING AWAY
        // to it -- the page is replaced by a PDF viewer and the half-written issue
        // is gone. Refusing it with a sentence is the whole fix.
        event.preventDefault();
        upload(event.dataTransfer.files);
      },
      onDragOver: (event) => {
        // Without this the browser refuses the drop and navigates to the file
        // instead. Guarded on `Files` so dragging selected TEXT into the textarea
        // still behaves natively.
        if (!carriesFiles(event.dataTransfer)) return;
        event.preventDefault();
      },
      onDragEnter: (event) => {
        if (!carriesFiles(event.dataTransfer)) return;
        event.preventDefault();
        setDragging(true);
      },
      onDragLeave: () => setDragging(false),
      /**
       * Styled by one rule in `globals.css` rather than a class at each call site,
       * so every textarea that spreads these props gets the affordance -- and a new
       * one cannot forget it. An attribute, not a class, because these props are
       * spread onto components whose `className` belongs to the caller.
       */
      'data-dragging': dragging ? 'true' : undefined,
    },
    upload,
    uploading: inFlight > 0,
    progress: percents.length > 0 ? Math.min(...percents) : null,
    uploadedIds,
    locked,
    error,
  };
}

/**
 * An UNCONTROLLED Markdown textarea that accepts files, with the attach button
 * and any upload error under it.
 *
 * For the recurring-template forms, which submit as plain `FormData` and must stay
 * real form controls with a `name` and a `defaultValue` -- so this owns the hook
 * rather than asking the page to, and the page stays a Server Component. Every
 * other prop is forwarded to the textarea untouched.
 */
export function ImageAttachTextarea({
  target,
  ...props
}: { target: AttachTarget } & Omit<ComponentProps<typeof Textarea>, 'value' | 'onChange' | 'ref'>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const attach = useImageAttach({ target, textareaRef: ref });

  return (
    <div className="flex flex-col items-start gap-1">
      <Textarea {...props} ref={ref} {...attach.textareaProps} />
      <AttachImageButton attach={attach} />
      <FormError>{attach.error}</FormError>
    </div>
  );
}

/**
 * The third way in: a real `<input type="file">` behind a button.
 *
 * The input is hidden rather than absent, because a file picker cannot be opened
 * any other way -- `showOpenFilePicker` is not in Safari, and nothing else can
 * grant a page access to a file. It is reset to `''` after every pick so choosing
 * the same screenshot twice in a row still fires `change`.
 */
export function AttachImageButton({
  attach,
  label = 'Attach image or video',
}: {
  attach: ImageAttach;
  label?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={[...IMAGE_MIME_TYPES, ...VIDEO_MIME_TYPES].join(',')}
        multiple
        className="visually-hidden"
        // Not `aria-hidden`: the button below is its label, and a hidden input the
        // button opens is exactly the pattern screen readers expect.
        tabIndex={-1}
        onChange={(event) => {
          attach.upload(event.target.files);
          event.target.value = '';
        }}
      />
      {/* A paperclip, as Linear draws it; the title says what is allowed before
          anyone finds out by being refused. While a file is going up the
          button says so in words, so the wait is not a mystery. */}
      <button
        type="button"
        disabled={attach.uploading || attach.locked}
        onClick={() => inputRef.current?.click()}
        aria-label={label}
        title={`${label}: ${ALLOWED_LABEL}`}
        className="flex h-7 min-w-7 items-center justify-center gap-1.5 rounded-md px-1.5 text-xs text-tertiary transition-colors outline-focus-ring hover:bg-tertiary hover:text-primary focus-visible:outline-2 disabled:opacity-60"
      >
        <IconAttach className="size-4" />
        {attach.uploading ? (
          <span className="tabular-nums">
            Uploading{attach.progress === null ? '...' : ` ${attach.progress}%`}
          </span>
        ) : null}
      </button>
      <span role="status" className="visually-hidden">
        {attach.uploading ? 'Uploading file...' : ''}
      </span>
    </>
  );
}
