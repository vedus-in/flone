import type { StaticImageData } from 'next/image';

/**
 * A picture that fills its box the way `object-fit: cover` would, except that
 * one spot in it always stands at the bird's leg (`--spot`, `.lp-scene`).
 */
export function Scene({ small, large, first }: { small: StaticImageData; large: StaticImageData; first?: boolean }) {
  return (
    <img
      src={large.src}
      srcSet={`${small.src} ${small.width}w, ${large.src} ${large.width}w`}
      // As wide as the screen, or as the picture is at the height it has to fill.
      sizes="max(110vw, 185vh)"
      width={large.width}
      height={large.height}
      alt=""
      loading={first ? 'eager' : 'lazy'}
      fetchPriority={first ? 'high' : 'auto'}
      className="lp-scene"
    />
  );
}
