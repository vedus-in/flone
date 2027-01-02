import type { NextConfig } from 'next';

/**
 * Static security headers (SPEC §4.8).
 *
 * The CSP is deliberately NOT nonce-based (SPEC §7.9): there is no `middleware.ts`
 * in this project, so a per-request nonce cannot be minted. `script-src` is
 * therefore documented as NOT being XSS protection. The load-bearing directives
 * here are `base-uri 'none'`, `form-action 'self'`, `object-src 'none'` and
 * `frame-ancestors 'none'` — none of which need a nonce.
 */
/**
 * The attachment bucket's origin, for `img-src`, `media-src` and `connect-src`.
 *
 * `GET /api/attachments/<id>` answers 302 to a presigned bucket URL, and a CSP
 * fetch directive is RE-CHECKED ON EVERY REDIRECT HOP. So `img-src 'self'` alone
 * blocks the image even though the page only ever asked this origin for it, and
 * the failure is a console-only CSP violation that looks exactly like a broken
 * upload. A video is the same through `media-src`, and is also uploaded straight
 * to the bucket, which is `connect-src`.
 *
 * `blob:` beside it is a file the person just picked, shown from their own disk
 * while it uploads. Only this page can make such an address.
 *
 * READ AT BUILD TIME, because `headers()` is compiled into the routes manifest.
 * `S3_ENDPOINT` must therefore be present in the BUILD environment, not just at
 * runtime -- on Railway a service variable is both, so the reference variable in
 * `.env.example` is enough. With it unset the app builds and every other feature
 * works; attachments upload and then refuse to render, which is the one failure
 * mode worth this comment. `warnIfBlocked` in `src/lib/bucket.ts` logs it.
 */
function bucketOrigin(): string {
  const endpoint = process.env.S3_ENDPOINT?.trim();
  if (!endpoint) return '';
  try {
    return new URL(endpoint).origin;
  } catch {
    console.warn('[csp] S3_ENDPOINT is not a URL; attachments will be blocked');
    return '';
  }
}

const BUCKET_ORIGIN = bucketOrigin();
const BUCKET_SOURCE = BUCKET_ORIGIN && ` ${BUCKET_ORIGIN}`;

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob:${BUCKET_SOURCE}`,
  `media-src 'self' blob:${BUCKET_SOURCE}`,
  "font-src 'self'",
  `connect-src 'self'${BUCKET_SOURCE}`,
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const SECURITY_HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Content-Security-Policy', value: CONTENT_SECURITY_POLICY },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Compiled in, so the running app can tell which bucket this policy allows.
  env: { FLONE_BUILT_BUCKET_ORIGIN: BUCKET_ORIGIN },
  reactStrictMode: true,
  experimental: {
    serverActions: {
      bodySizeLimit: '512kb',
    },
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: SECURITY_HEADERS,
      },
    ];
  },

  /*
   * NO rewrite for pre-workspace project URLs, and the reason is worth keeping.
   *
   * The obvious shim is a `beforeFiles` rewrite matching the old
   * `/orgs/:orgSlug/:projectKey/...` shape by its alphabet -- project keys are
   * uppercase-only, workspace slugs lowercase-only, so a character class ought
   * to separate them. It does not. Next compiles rewrite sources with
   * path-to-regexp's default `sensitive: false`, so `([A-Z][A-Z0-9]{1,9})` also
   * matches `platform`, and `Rewrite` exposes no case-sensitivity option. The
   * shim silently swallowed every workspace whose slug was 2-10 alphanumerics.
   *
   * Legacy project URLs are handled in `[workspaceSlug]/page.tsx` instead, where
   * the ambiguity is resolved by asking the database rather than the spelling.
   */
};

export default nextConfig;
