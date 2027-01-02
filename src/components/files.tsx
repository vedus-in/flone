'use client';

/**
 * Files under a text box: dropping, pasting and picking them, and the grid that
 * shows each one while it uploads.
 *
 * THE TEXT BOX HOLDS ONLY WORDS. What is stored is still one Markdown body with the
 * files on the end of it, so an email, the CLI and an agent over MCP read what they
 * always did. An editor takes that apart with `splitFiles` and puts it back together
 * with `joinFiles` when it saves. Documents are the exception: there, where a picture
 * stands matters, and `image-attach.tsx` writes it into the text.
 *
 * Files go up one at a time, in the order they came. One that fails keeps its place
 * and can be tried again, and nothing is saved around it until it is, or is removed.
 *
 * A REFUSAL IS AN ANSWER AND MUST LOOK LIKE ONE. Every file drop is intercepted, not
 * just an acceptable one: left to the browser, a PDF dropped here replaces the page
 * and takes the half-written issue with it. What cannot be attached comes back named,
 * with the reason, from `rejectionMessage`.
 *
 * The rules are IMPORTED from `src/lib/attachments.ts`, the module the server
 * validates with, so the browser cannot refuse something the server would have
 * taken. The server still re-checks everything: this is a faster no, not the only one.
 */

import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type ComponentProps,
  type DragEvent,
  type ReactNode,
} from 'react';
import { useFormStatus } from 'react-dom';

import { deleteAttachment, discardDraftFile } from '@/app/(app)/attachment-actions';
import { FILE_GRID, FileThumb } from '@/components/file-grid';
import { IconAttach, IconClose } from '@/components/icons';
import { FormError, Textarea } from '@/components/ui';
import { uploadFile, uploadMessage, type AttachTarget } from '@/components/upload';
import {
  ALLOWED_LABEL,
  IMAGE_MIME_TYPES,
  VIDEO_MIME_TYPES,
  canAttach,
  formatBytes,
  isVideo,
  joinFiles,
  mimeTypeOf,
  rejectionMessage,
  splitFiles,
  type EmbeddedFile,
} from '@/lib/attachments';
import { cx } from '@/lib/utils/cx';

/* -------------------------------------------------------------------------- */
/* The list                                                                    */
/* -------------------------------------------------------------------------- */

export type FileItem = {
  key: string;
  name: string;
  video: boolean;
  /** What to show: the file on this computer, or the one already attached. */
  src: string;
  /** Null for one that was attached before. */
  file: File | null;
  state: 'waiting' | 'sending' | 'done' | 'failed';
  /** Bytes. */
  sent: number;
  error: string | null;
  /** Once it is in the bucket: what the body will name. */
  stored: EmbeddedFile | null;
};

const savedItem = (file: EmbeddedFile, index: number): FileItem => ({
  key: `saved-${index}-${file.id}`,
  name: file.name,
  video: file.video,
  src: `/api/attachments/${file.id}`,
  file: null,
  state: 'done',
  sent: 0,
  error: null,
  stored: file,
});

/** "about 25 sec left", from how fast this batch has gone so far. */
function timeLeft(seconds: number): string {
  return seconds < 55
    ? `about ${Math.max(5, Math.ceil(seconds / 5) * 5)} sec left`
    : `about ${Math.ceil(seconds / 60)} min left`;
}

const pending = (item: FileItem) => item.state === 'waiting' || item.state === 'sending';

export function useFiles({
  target,
  saved = [],
  locked = false,
}: {
  target: AttachTarget;
  /** What the body already had, when it was opened. */
  saved?: EmbeddedFile[];
  /** Take no files for now, however they arrive. */
  locked?: boolean;
}) {
  const [items, setItems] = useState<FileItem[]>(() => saved.map(savedItem));
  const [refusal, setRefusal] = useState<string | null>(null);
  const [left, setLeft] = useState<string | null>(null);

  // Read by uploads that started several renders ago.
  const latest = useRef(items);
  const currentTarget = useRef(target);
  currentTarget.current = target;
  const running = useRef(false);
  const aborts = useRef(new Map<string, AbortController>());
  const count = useRef(0);
  const batch = useRef({ startedAt: 0, moved: 0 });

  function write(next: FileItem[]): void {
    latest.current = next;
    setItems(next);
  }

  function patch(key: string, changes: Partial<FileItem>): void {
    write(latest.current.map((item) => (item.key === key ? { ...item, ...changes } : item)));
  }

  function progress(key: string, sent: number): void {
    const before = latest.current.find((item) => item.key === key)?.sent ?? 0;
    patch(key, { sent });

    batch.current.moved += sent - before;
    const seconds = (Date.now() - batch.current.startedAt) / 1000;
    // Too early to say anything a second later would not contradict.
    if (seconds < 2 || batch.current.moved <= 0) return;
    const remaining = latest.current
      .filter(pending)
      .reduce((bytes, item) => bytes + (item.file?.size ?? 0) - item.sent, 0);
    setLeft(timeLeft((remaining * seconds) / batch.current.moved));
  }

  async function send({ key, file }: FileItem): Promise<void> {
    if (!file) return;
    const abort = new AbortController();
    aborts.current.set(key, abort);
    patch(key, { state: 'sending', sent: 0, error: null });
    const sentTo = currentTarget.current;
    const arriving = uploadFile(sentTo, file, {
      signal: abort.signal,
      onProgress: (sent) => progress(key, sent),
    });
    const takenAway = new Promise<never>((_, reject) => {
      abort.signal.addEventListener('abort', () => reject(new Error('Taken away')));
    });
    // An image cannot be stopped. One that was taken away holds nothing up, and is
    // deleted if it arrives after all.
    arriving.then(
      (stored) => {
        if (abort.signal.aborted) discard(stored, sentTo);
      },
      () => undefined,
    );
    try {
      const stored = await Promise.race([arriving, takenAway]);
      patch(key, { state: 'done', sent: file.size, stored });
    } catch (e) {
      if (!abort.signal.aborted) patch(key, { state: 'failed', sent: 0, error: uploadMessage(e) });
    } finally {
      aborts.current.delete(key);
    }
  }

  async function run(): Promise<void> {
    if (running.current) return;
    running.current = true;
    batch.current = { startedAt: Date.now(), moved: 0 };
    for (;;) {
      const next = latest.current.find((item) => item.state === 'waiting');
      if (!next) break;
      await send(next);
    }
    running.current = false;
    setLeft(null);
  }

  function add(files: File[]): void {
    if (locked || files.length === 0) return;

    // Always assigned, so a previous complaint clears when the next drop is fine.
    setRefusal(rejectionMessage(files.filter((file) => !canAttach(file))));
    write([
      ...latest.current,
      ...files.filter(canAttach).map((file): FileItem => ({
        key: `new-${(count.current += 1)}`,
        name: file.name,
        video: isVideo(mimeTypeOf(file)),
        src: URL.createObjectURL(file),
        file,
        state: 'waiting',
        sent: 0,
        error: null,
        stored: null,
      })),
    ]);
    void run();
  }

  /** One uploaded here and never saved is deleted, since nothing will ever show it. */
  function remove(key: string): void {
    const item = latest.current.find((candidate) => candidate.key === key);
    if (!item || locked) return;
    aborts.current.get(key)?.abort();
    release(item);
    if (item.file && item.stored) discard(item.stored, currentTarget.current);
    setRefusal(null);
    write(latest.current.filter((candidate) => candidate.key !== key));
  }

  function retry(key: string): void {
    patch(key, { state: 'waiting', error: null });
    void run();
  }

  /** Start over from what is saved. Stops whatever is still going up. */
  function reset(files: EmbeddedFile[] = []): void {
    stop();
    setRefusal(null);
    write(files.map(savedItem));
  }

  /** Throw the draft away, and what was uploaded for it. */
  function clear(): void {
    for (const item of latest.current) {
      if (item.file && item.stored) discard(item.stored, currentTarget.current);
    }
    reset();
  }

  function stop(): void {
    for (const abort of aborts.current.values()) abort.abort();
    latest.current.forEach(release);
  }

  useEffect(
    () => () => {
      for (const abort of aborts.current.values()) abort.abort();
      latest.current.forEach(release);
      // Nothing that is still waiting may start once the editor is gone.
      latest.current = latest.current.filter((item) => item.state !== 'waiting');
    },
    [],
  );

  const uploading = items.some(pending);
  const failed = items.find((item) => item.state === 'failed') ?? null;
  const stored = items.flatMap((item) => (item.stored ? [item.stored] : []));
  const fresh = items.filter((item) => item.file !== null);
  const bytes = fresh.reduce((total, item) => total + (item.file?.size ?? 0), 0);
  const sent = fresh.reduce((total, item) => total + item.sent, 0);

  // Leaving the page loses whatever is still going up, so the browser asks first.
  useEffect(() => {
    if (!uploading) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [uploading]);

  return {
    items,
    add,
    remove,
    retry,
    reset,
    clear,
    locked,
    /** True while at least one file is on its way. */
    uploading,
    failed: failed !== null,
    /** Of everything being sent, 0 to 100. */
    percent: bytes === 0 ? 0 : Math.floor((sent / bytes) * 100),
    done: stored.length,
    left: uploading ? left : null,
    /** What the body should end with. */
    stored,
    /** The ids uploaded here, for a form whose issue does not exist yet. */
    freshIds: fresh.flatMap((item) => (item.stored ? [item.stored.id] : [])),
    /** All of `bytes`, or null when some were attached earlier and are not known. */
    size: fresh.length === items.length ? bytes : null,
    /** Why the body cannot be saved as it stands. */
    problem: failed
      ? `“${failed.name}” was not uploaded. Try it again or remove it.`
      : uploading
        ? 'Wait for the upload to finish.'
        : null,
    /** Why the last files were refused, or else why one of them failed. */
    error: refusal ?? (failed ? `“${failed.name}” was not uploaded. ${failed.error}` : null),
  };
}

export type Files = ReturnType<typeof useFiles>;

function release(item: FileItem): void {
  if (item.file) URL.revokeObjectURL(item.src);
}

/** If this fails the file stays listed on the Account page, where it can be deleted. */
function discard(file: EmbeddedFile, target: AttachTarget): void {
  const remove = 'ticketId' in target ? deleteAttachment : discardDraftFile;
  void remove(file.id).catch(() => undefined);
}

/* -------------------------------------------------------------------------- */
/* Around the editor                                                           */
/* -------------------------------------------------------------------------- */

/** A drag or a paste carrying files at all, supported or not. */
function carriesFiles(transfer: DataTransfer | null): boolean {
  return (transfer?.files.length ?? 0) > 0 || (transfer?.types.includes('Files') ?? false);
}

/** Everything inside takes a dropped or pasted file, and says so while one is over it. */
export function FileDrop({
  onFiles,
  disabled = false,
  className,
  children,
}: {
  onFiles: (files: File[]) => void;
  /** Takes nothing for now, but still keeps the browser from opening the file. */
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const [over, setOver] = useState(false);

  function onPaste(event: ClipboardEvent): void {
    const pasted = Array.from(event.clipboardData.files);
    // No file at all: an ordinary text paste, left completely alone.
    if (pasted.length === 0) return;
    // Copying out of Word or Excel carries a picture of the text along with it. That
    // is a TEXT paste unless the file is one we take.
    if (!pasted.some(canAttach) && event.clipboardData.types.includes('text/plain')) return;
    event.preventDefault();
    onFiles(pasted);
  }

  function onDrag(event: DragEvent): void {
    // Guarded on files, so dragging selected TEXT into a field still works natively.
    if (!carriesFiles(event.dataTransfer)) return;
    event.preventDefault();
    setOver(!disabled);
  }

  return (
    <div
      className={cx('relative', className)}
      onPaste={onPaste}
      onDragEnter={onDrag}
      onDragOver={onDrag}
      onDragLeave={(event) => {
        // Crossing from one child to the next is not leaving.
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(event) => {
        setOver(false);
        if (!carriesFiles(event.dataTransfer)) return;
        event.preventDefault();
        onFiles(Array.from(event.dataTransfer.files));
      }}
    >
      {children}
      {over ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-1 z-20 grid place-content-center justify-items-center overflow-hidden rounded-lg border-2 border-dashed border-brand bg-elevated/90 text-center text-sm font-medium text-primary"
        >
          Drop to attach
          <span className="text-xs font-normal text-tertiary">
            Images up to 10 MB, videos up to 1 GB
          </span>
        </div>
      ) : null}
    </div>
  );
}

/** The files themselves, each with its progress and a way to take it off. */
export function FileTiles({ files, className }: { files: Files; className?: string }) {
  if (files.items.length === 0) return null;

  return (
    <ul aria-label="Files" className={cx(FILE_GRID, className)}>
      {files.items.map((item) => (
        <FileTile key={item.key} item={item} files={files} />
      ))}
    </ul>
  );
}

function FileTile({ item, files }: { item: FileItem; files: Files }) {
  const size = item.file?.size ?? null;
  // Full only once the bucket has confirmed it.
  const percent = size ? Math.min(99, Math.floor((item.sent / size) * 100)) : 0;

  return (
    <li className="group/file min-w-0">
      <div className="relative aspect-[16/10]">
        <FileThumb src={item.src} video={item.video} dimmed={item.state !== 'done'} />

        {item.state === 'waiting' ? (
          <span className="absolute inset-x-0 bottom-0 rounded-b-md bg-linear-to-t from-black/75 px-2.5 pt-6 pb-2 text-xs font-medium text-white">
            Waiting
          </span>
        ) : null}

        {item.state === 'sending' ? (
          <span className="absolute inset-x-0 bottom-0 flex flex-col gap-1 rounded-b-md bg-linear-to-t from-black/75 px-2.5 pt-6 pb-2 text-sm font-semibold text-white tabular-nums">
            {item.video ? `${percent}%` : 'Uploading'}
            {item.video ? <Bar percent={percent} label={`Uploading ${item.name}`} /> : null}
          </span>
        ) : null}

        {item.state === 'failed' ? (
          <span className="absolute inset-0 grid place-content-center justify-items-center gap-1.5 rounded-md bg-black/60 text-xs text-white ring-1 ring-error ring-inset">
            Not uploaded
            <button
              type="button"
              onClick={() => files.retry(item.key)}
              className="h-6 cursor-pointer rounded-md bg-white/20 px-2 font-medium outline-focus-ring transition-colors hover:bg-white/30 focus-visible:outline-2"
            >
              Try again
            </button>
          </span>
        ) : null}

        {files.locked ? null : (
          <button
            type="button"
            aria-label={`Remove ${item.name}`}
            title="Remove"
            onClick={() => files.remove(item.key)}
            // Revealed on hover, but only where hover exists.
            className="absolute end-1.5 top-1.5 grid size-6 cursor-pointer place-items-center rounded-md bg-black/70 text-white outline-focus-ring transition-opacity group-hover/file:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/file:opacity-100 [@media(hover:hover)]:focus-visible:opacity-100"
          >
            <IconClose className="size-3.5" />
          </button>
        )}
      </div>
      <div className="mt-1 flex justify-between gap-2 text-xs text-tertiary">
        <span title={item.name} className="truncate text-secondary">
          {item.name}
        </span>
        {size === null ? null : <span className="shrink-0">{formatBytes(size)}</span>}
      </div>
    </li>
  );
}

/** How far along, as a thin line. */
export function Bar({ percent, label }: { percent: number; label: string }) {
  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      className="block h-[3px] overflow-hidden rounded-full bg-fg-quaternary/40"
    >
      <span className="block h-full rounded-full bg-brand-500" style={{ width: `${percent}%` }} />
    </span>
  );
}

/** "7 of 8 uploaded, about 25 sec left", then "8 files, 1.1 GB". */
function summary({ items, done, uploading, left, size }: Files): string | null {
  if (items.length === 0) return null;
  if (uploading || done < items.length) {
    return `${done} of ${items.length} uploaded${left ? `, ${left}` : ''}`;
  }
  const number = `${items.length} ${items.length === 1 ? 'file' : 'files'}`;
  return size === null ? number : `${number}, ${formatBytes(size)}`;
}

/** The third way in, and the one line that says how the whole lot is doing. */
export function AttachFilesButton({ files }: { files: Files }) {
  const text = summary(files);

  return (
    <FilePicker onPick={files.add} disabled={files.locked} uploading={files.uploading}>
      {text ? <span className="truncate tabular-nums">{text}</span> : null}
    </FilePicker>
  );
}

/**
 * A paperclip, as Linear draws it, over a real `<input type="file">`.
 *
 * The input is hidden rather than absent, because a file picker cannot be opened
 * any other way -- `showOpenFilePicker` is not in Safari, and nothing else can
 * grant a page access to a file. It is reset to `''` after every pick so choosing
 * the same screenshot twice in a row still fires `change`.
 */
export function FilePicker({
  onPick,
  disabled = false,
  uploading,
  children,
}: {
  onPick: (files: File[]) => void;
  disabled?: boolean;
  /** Said once to a screen reader, which would not want every percent. */
  uploading: boolean;
  /** What is going on, beside the paperclip. */
  children?: ReactNode;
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
          onPick(Array.from(event.target.files ?? []));
          event.target.value = '';
        }}
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        aria-label="Attach images or videos"
        title={`Attach images or videos: ${ALLOWED_LABEL}`}
        className="flex h-7 min-w-7 items-center justify-center gap-1.5 rounded-md px-1.5 text-xs text-tertiary transition-colors outline-focus-ring hover:bg-tertiary hover:text-primary focus-visible:outline-2 disabled:opacity-60"
      >
        <IconAttach className="size-4" />
        {children}
      </button>
      <span role="status" className="visually-hidden">
        {uploading ? 'Uploading files...' : ''}
      </span>
    </>
  );
}

/**
 * A text box with its files under it, for a form that submits plain `FormData`.
 *
 * For the recurring-template forms, which are drawn on the server. What is submitted
 * under `name` is the whole body, from a hidden field; the visible box holds the
 * words. The form cannot be sent around a file that is not up yet: the browser shows
 * the reason on the box, as it does for a required field.
 */
export function TextareaWithFiles({
  target,
  name,
  defaultValue = '',
  ...props
}: {
  target: AttachTarget;
  name: string;
  defaultValue?: string;
} & Omit<ComponentProps<typeof Textarea>, 'value' | 'defaultValue' | 'onChange' | 'ref' | 'name'>) {
  const [opened] = useState(() => splitFiles(defaultValue));
  const [text, setText] = useState(opened.text);
  // What is being saved names these files, so none may be taken off meanwhile.
  const { pending: saving } = useFormStatus();
  const files = useFiles({ target, saved: opened.files, locked: saving });
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => ref.current?.setCustomValidity(files.problem ?? ''), [files.problem]);

  return (
    <FileDrop onFiles={files.add} disabled={saving} className="flex flex-col items-start gap-2">
      <input type="hidden" name={name} value={joinFiles(text, files.stored)} />
      <Textarea {...props} ref={ref} value={text} onChange={(event) => setText(event.target.value)} />
      <FileTiles files={files} className="w-full" />
      <AttachFilesButton files={files} />
      <FormError>{files.error}</FormError>
    </FileDrop>
  );
}
