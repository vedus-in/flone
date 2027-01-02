'use client';

/**
 * A video attached to an issue, a comment or a document, playing where it stands.
 *
 * The browser's own controls: they already seek, go full screen, and work with a
 * thumb. What is added is what they do badly, which is failing. A video that cannot
 * be played says why and what to do about it instead of staying a black box.
 *
 * Everything here is phrasing content (`span`, never `div`), because Markdown puts
 * an image inside a paragraph and this takes an image's place.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

const GONE = 'This video was deleted, or you do not have access to it.';
const SIGNED_OUT = 'Sign in to Flone to watch this video.';
const UNPLAYABLE =
  'This browser could not play this video. iPhone videos are often HEVC, which only some browsers play: open this page in Safari, or download the video.';
const STOPPED = 'The video could not be loaded. Check your connection and try again.';

/** Just under the hour the signed link behind the video works for. */
const LINK_MS = 55 * 60 * 1000;

/** What went wrong, asked of our own server: the player only knows that it failed. */
async function reasonFor(src: string): Promise<string> {
  try {
    const response = await fetch(src, { redirect: 'manual', cache: 'no-store' });
    // Sent on to the bucket, so most likely it is the format. A bucket that is not
    // answering looks the same from here, which is why there is a "Try again" too.
    if (response.type === 'opaqueredirect') return UNPLAYABLE;
    if (response.status === 401) return SIGNED_OUT;
    if (response.status === 404) return GONE;
    return STOPPED;
  } catch {
    return STOPPED;
  }
}

export function VideoPlayer({
  id,
  name,
  autoPlay = false,
}: {
  id: string;
  name: string;
  /** For a player somebody opened by pressing play. */
  autoPlay?: boolean;
}) {
  const src = `/api/attachments/${id}`;
  const ref = useRef<HTMLVideoElement>(null);
  const linkedAt = useRef(0);
  const resume = useRef<{ at: number; playing: boolean } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const onError = useCallback(async () => {
    const video = ref.current;
    if (!video) return;
    // Paused over lunch: the link has run out, so carry on with a new one.
    if (linkedAt.current > 0 && Date.now() - linkedAt.current > LINK_MS) {
      resume.current = { at: video.currentTime, playing: !video.paused };
      video.load();
      return;
    }
    const dropped = video.error?.code === MediaError.MEDIA_ERR_NETWORK;
    const reason = await reasonFor(src);
    setProblem(dropped && reason === UNPLAYABLE ? STOPPED : reason);
  }, [src]);

  const onLoadedMetadata = useCallback(() => {
    const video = ref.current;
    if (!video) return;
    // Sound without a picture is how some browsers play a format they do not know.
    if (video.videoWidth === 0) {
      setProblem(UNPLAYABLE);
      return;
    }
    if (!resume.current) return;
    video.currentTime = resume.current.at;
    // Refused when the browser wants another tap first. It stays paused, in place.
    if (resume.current.playing) video.play().catch(() => undefined);
    resume.current = null;
  }, []);

  // The page is drawn on the server, so all of this may have happened before React
  // was there to hear it.
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (linkedAt.current === 0) linkedAt.current = Date.now();
    if (video.error) void onError();
    else if (video.readyState >= HTMLMediaElement.HAVE_METADATA) onLoadedMetadata();
  }, [onError, onLoadedMetadata]);

  return (
    // The description around this opens its editor when it is clicked.
    <span className="my-2 flex w-fit max-w-full flex-col gap-1" onClick={(event) => event.stopPropagation()}>
      {problem ? (
        <span role="alert" className="block rounded-md border border-secondary bg-secondary px-3 py-2.5 text-sm text-secondary">
          {problem}
          {problem === STOPPED || problem === UNPLAYABLE ? (
            <>
              {' '}
              <button
                type="button"
                onClick={() => setProblem(null)}
                className="cursor-pointer font-medium text-brand-secondary outline-focus-ring hover:underline focus-visible:outline-2"
              >
                Try again
              </button>
            </>
          ) : null}
        </span>
      ) : (
        <video
          ref={ref}
          // A moment in, or an iPhone shows nothing at all until it is played.
          src={`${src}#t=0.001`}
          controls
          playsInline
          autoPlay={autoPlay}
          preload="metadata"
          aria-label={name}
          onLoadStart={() => {
            linkedAt.current = Date.now();
          }}
          onLoadedMetadata={onLoadedMetadata}
          onError={() => void onError()}
          className="block max-h-[70vh] max-w-full rounded-md bg-black"
        />
      )}
      {problem === GONE || problem === SIGNED_OUT ? null : (
        <span className="flex min-w-0 items-center gap-2 text-xs text-tertiary">
          <span className="truncate">{name}</span>
          <a href={`${src}?download`} className="shrink-0">
            Download
          </a>
        </span>
      )}
    </span>
  );
}
