'use client';

import { useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';

import { uploadFile, uploadMessage, type AttachTarget } from '@/components/upload';
import {
  canAttach,
  embedOf,
  outsideEmbeds,
  rejectionMessage,
} from '@/lib/attachments';

/**
 * Pasting, dropping and picking an image or a video into a document.
 *
 * A document is the one place where a picture belongs at a particular point in the
 * text, so there the file is written where the caret is, as the Markdown
 * `![name](/api/attachments/<id>)` that `Prose` knows how to render. Issues and
 * comments keep their files under the text instead: see `files.tsx`.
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
 * THE PLACEHOLDER AND WHAT REPLACES IT ARE NOT THE SAME LENGTH, and a caret is only
 * a number. Left alone, one that stood just after the placeholder ends up inside the
 * finished link, and the next file or keystroke is written into the middle of it. So
 * every placeholder of a batch goes in at once, and the caret is moved along.
 */

type UseImageAttachOptions = {
  target: AttachTarget;
  /** The textarea being typed into, for its caret. */
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onValueChange: (next: string) => void;
};

export function useImageAttach({
  target,
  value,
  onValueChange,
  textareaRef,
}: UseImageAttachOptions) {
  // The draft as of this render, kept in a ref so an upload that finishes in ten
  // seconds edits the text as it is THEN, not as it was when the paste happened.
  const latest = useRef(value);
  latest.current = value;

  const [inFlight, setInFlight] = useState(0);
  /** Percent sent of each video going up, by its `#upload-N` number. */
  const [sent, setSent] = useState<Record<number, number>>({});
  const [error, setError] = useState<string | null>(null);
  const token = useRef(0);

  function insertAtCaret(text: string): void {
    const current = latest.current;
    const caret = outsideEmbeds(current, textareaRef.current?.selectionStart ?? current.length);
    const before = current.slice(0, caret);
    // Markdown needs the file to start its own line, or it lands mid-paragraph
    // and the surrounding sentence wraps around it.
    const lead = before.length > 0 && !before.endsWith('\n') ? '\n' : '';
    onValueChange(`${before}${lead}${text}\n${current.slice(caret)}`);
  }

  function swap(from: string, to: string): void {
    const start = latest.current.indexOf(from);
    // Deleted by hand while it was uploading, which is a way of saying no.
    if (start === -1) return;
    const end = start + from.length;
    const moved = (caret: number) =>
      caret <= start ? caret : caret >= end ? caret + to.length - from.length : start + to.length;

    const el = textareaRef.current;
    const selection = el && ([moved(el.selectionStart), moved(el.selectionEnd)] as const);
    const next = latest.current.slice(0, start) + to + latest.current.slice(end);
    // At once, so nothing can be typed between the new text and the new caret.
    flushSync(() => onValueChange(next));
    if (el && selection && document.activeElement === el) el.setSelectionRange(...selection);
  }

  async function uploadOne(file: File, number: number, placeholder: string): Promise<void> {
    try {
      const stored = await uploadFile(target, file, {
        onProgress: (bytes) =>
          setSent((all) => ({ ...all, [number]: Math.floor((bytes / file.size) * 100) })),
      });
      swap(placeholder, embedOf(stored));
    } catch (e) {
      swap(`${placeholder}\n`, '');
      swap(placeholder, '');
      setError(uploadMessage(e));
    } finally {
      setInFlight((count) => count - 1);
      setSent(({ [number]: _done, ...others }) => others);
    }
  }

  async function add(files: File[]): Promise<void> {
    if (files.length === 0) return;
    // Always assigned, so a previous complaint clears when the next drop is fine.
    setError(rejectionMessage(files.filter((file) => !canAttach(file))));

    const accepted = files.filter(canAttach).map((file) => {
      const number = (token.current += 1);
      return { file, number, placeholder: `![uploading ${file.name}…](#upload-${number})` };
    });
    if (accepted.length === 0) return;
    insertAtCaret(accepted.map(({ placeholder }) => placeholder).join('\n'));
    setInFlight((count) => count + accepted.length);

    for (const { file, number, placeholder } of accepted) {
      await uploadOne(file, number, placeholder);
    }
  }

  const percents = Object.values(sent);
  const progress = percents.length > 0 ? `${Math.min(...percents)}%` : '...';

  return {
    add: (files: File[]) => void add(files),
    /** True while at least one upload is in flight. */
    uploading: inFlight > 0,
    /** What the paperclip says meanwhile. */
    status: inFlight > 0 ? `Uploading${percents.length > 0 ? ' ' : ''}${progress}` : null,
    error,
  };
}
