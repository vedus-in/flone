'use client';

/**
 * Attached files as a grid of pictures: the thumbnail every grid draws, and the
 * grid a saved issue or comment shows, where clicking one opens it large.
 *
 * There are no thumbnail files anywhere. An image is its own, and a video shows
 * its first frame, which the browser reads from the start of the file.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button as AriaButton } from 'react-aria-components';

import { Dialog, Modal, ModalOverlay } from '@/components/application/modals/modal';
import { IconChevronRight, IconClose, IconImage, IconPlay, IconVideo } from '@/components/icons';
import { VideoPlayer } from '@/components/video-player';
import type { EmbeddedFile } from '@/lib/attachments';
import { cx } from '@/lib/utils/cx';

export const FILE_GRID = 'grid grid-cols-[repeat(auto-fill,minmax(9.25rem,1fr))] gap-x-2.5 gap-y-3';

/** 74 seconds as `1:14`. */
function clock(seconds: number): string {
  const whole = Math.max(1, Math.round(seconds));
  const pad = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor(whole / 60) % 60;
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(whole % 60)}`
    : `${minutes}:${pad(whole % 60)}`;
}

/**
 * One file's picture, filling the box it is put in. Decorative: the name is
 * always written out beside it.
 *
 * A browser that cannot read the file -- an iPhone's HEVC, mostly -- gets an icon.
 */
export function FileThumb({
  src,
  video,
  dimmed = false,
  playable = false,
}: {
  src: string;
  video: boolean;
  /** Draws a play button, for a video that opens when it is clicked. */
  playable?: boolean;
  /** Still on its way, so it does not look finished. */
  dimmed?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [unreadable, setUnreadable] = useState(false);
  const [seconds, setSeconds] = useState<number | null>(null);

  const onLoadedMetadata = useCallback(() => {
    const element = ref.current;
    if (!element) return;
    // Sound without a picture is how some browsers read a format they do not know.
    if (element.videoWidth === 0) setUnreadable(true);
    if (Number.isFinite(element.duration)) setSeconds(element.duration);
  }, []);

  // The page is drawn on the server, so this may have happened before React was
  // there to hear it.
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (element.error) setUnreadable(true);
    else if (element.readyState >= HTMLMediaElement.HAVE_METADATA) onLoadedMetadata();
  }, [onLoadedMetadata]);

  // `!` because `markdown` in globals.css sets the height of every image in it.
  const picture = cx('absolute inset-0 size-full! max-w-none! object-cover', dimmed && 'opacity-50');
  const Icon = video ? IconVideo : IconImage;

  return (
    <span className="absolute inset-0 overflow-hidden rounded-md bg-tertiary">
      {unreadable ? (
        playable ? null : (
          <Icon className={cx('absolute inset-0 m-auto size-6 text-tertiary', dimmed && 'opacity-50')} />
        )
      ) : video ? (
        <video
          ref={ref}
          // A moment in, or an iPhone shows nothing at all until it is played.
          src={`${src}#t=0.001`}
          muted
          playsInline
          preload="metadata"
          tabIndex={-1}
          aria-hidden="true"
          onLoadedMetadata={onLoadedMetadata}
          onError={() => setUnreadable(true)}
          className={picture}
        />
      ) : (
        <img src={src} alt="" onError={() => setUnreadable(true)} className={picture} />
      )}
      {video && seconds !== null && !dimmed ? (
        <span className="absolute end-1.5 bottom-1.5 rounded-sm bg-black/70 px-1 text-[0.6875rem] leading-[1.0625rem] text-white tabular-nums">
          {clock(seconds)}
        </span>
      ) : null}
      {playable ? (
        <span className="absolute inset-0 m-auto grid size-8 place-items-center rounded-full bg-black/60 text-white transition-colors group-hover/file:bg-black/80">
          <IconPlay />
        </span>
      ) : null}
      <span className="absolute inset-0 rounded-md ring-1 ring-black/10 ring-inset dark:ring-white/10" />
    </span>
  );
}

/** The files of a saved issue or comment. */
export function FileGrid({ files }: { files: EmbeddedFile[] }) {
  const [open, setOpen] = useState<number | null>(null);
  // The one being looked at may be gone once the page has refreshed.
  if (open !== null && open >= files.length) setOpen(null);

  return (
    // The description around this opens its editor when it is clicked.
    <div className="my-3" onClick={(event) => event.stopPropagation()}>
      <div role="list" className={FILE_GRID}>
        {files.map((file, index) => (
          <div key={`${file.id}-${index}`} role="listitem" className="min-w-0">
            <button
              type="button"
              onClick={() => setOpen(index)}
              aria-label={`${file.video ? 'Play' : 'View'} ${file.name}`}
              className="group/file block w-full cursor-pointer rounded-md text-start outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <span className="relative block aspect-[16/10]">
                <FileThumb
                  src={`/api/attachments/${file.id}`}
                  video={file.video}
                  playable={file.video}
                />
              </span>
              <span className="mt-1 block truncate text-xs text-tertiary">{file.name}</span>
            </button>
          </div>
        ))}
      </div>
      <FileViewer files={files} index={open} onIndexChange={setOpen} />
    </div>
  );
}

const VIEWER_BUTTON =
  'grid size-8 cursor-pointer place-items-center rounded-md text-tertiary outline-focus-ring transition-colors hover:bg-tertiary hover:text-primary focus-visible:outline-2 disabled:cursor-default disabled:opacity-40';

/** One file, large, with the rest of the grid a key press away. Closed while `index` is null. */
function FileViewer({
  files,
  index,
  onIndexChange,
}: {
  files: EmbeddedFile[];
  index: number | null;
  onIndexChange: (index: number | null) => void;
}) {
  const file = index === null ? null : files[index];

  useEffect(() => {
    if (index === null) return;
    function onKeyDown(event: KeyboardEvent) {
      const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      // On the player itself the arrows jump through the video.
      if (step === 0 || index === null || event.target instanceof HTMLVideoElement) return;
      if (files[index + step]) onIndexChange(index + step);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [files, index, onIndexChange]);

  return (
    <ModalOverlay isDismissable isOpen={file !== null} onOpenChange={() => onIndexChange(null)}>
      <Modal className="w-full sm:max-w-4xl">
        <Dialog aria-label={file?.name ?? 'File'} className="flex flex-col gap-2 p-3">
          {file && index !== null ? (
            <>
              <div className="flex items-center gap-1">
                <span className="me-auto ps-1 text-xs text-tertiary tabular-nums">
                  {index + 1} of {files.length}
                </span>
                <AriaButton
                  aria-label="Previous file"
                  isDisabled={index === 0}
                  onPress={() => onIndexChange(index - 1)}
                  className={VIEWER_BUTTON}
                >
                  <IconChevronRight className="rotate-180" />
                </AriaButton>
                <AriaButton
                  aria-label="Next file"
                  isDisabled={index === files.length - 1}
                  onPress={() => onIndexChange(index + 1)}
                  className={VIEWER_BUTTON}
                >
                  <IconChevronRight />
                </AriaButton>
                <AriaButton
                  aria-label="Close"
                  onPress={() => onIndexChange(null)}
                  className={VIEWER_BUTTON}
                >
                  <IconClose />
                </AriaButton>
              </div>
              <div className="grid min-h-40 place-items-center">
                {file.video ? (
                  <VideoPlayer key={file.id} id={file.id} name={file.name} autoPlay />
                ) : (
                  <figure className="my-2 flex max-w-full flex-col gap-1">
                    <img
                      src={`/api/attachments/${file.id}`}
                      alt={file.name}
                      className="max-h-[70vh] max-w-full rounded-md object-contain"
                    />
                    <figcaption className="flex min-w-0 items-center gap-2 text-xs text-tertiary">
                      <span className="truncate">{file.name}</span>
                      <a href={`/api/attachments/${file.id}?download`} className="shrink-0">
                        Download
                      </a>
                    </figcaption>
                  </figure>
                )}
              </div>
            </>
          ) : null}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
