import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { appUrl } from '@/lib/email';

/**
 * Sign in with Google: the conversation with Google, and nothing about accounts.
 * What a proven identity is allowed to do here is `@/lib/google-sign-in`.
 *
 * The OpenID Connect authorization-code flow with PKCE, written out because it is
 * one redirect and one POST. Optional: with no client configured the button is
 * not drawn and both routes answer 404.
 */

const AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const TIMEOUT_MS = 10_000;

type GoogleClient = { id: string; secret: string };

function googleClient(): GoogleClient | null {
  const id = process.env.GOOGLE_CLIENT_ID?.trim();
  const secret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  return id && secret ? { id, secret } : null;
}

export function isGoogleConfigured(): boolean {
  return googleClient() !== null;
}

/** From `APP_URL`, never from the request, like every link this app builds. */
function redirectUri(): string {
  return appUrl('/api/auth/google/callback');
}

/* -------------------------------------------------------------------------- */
/* Leaving for Google                                                          */
/* -------------------------------------------------------------------------- */

/**
 * What this browser must still hold when it comes back.
 *
 *  - `state` ties the return to the browser that left, so nobody can finish
 *    their own sign-in inside someone else's browser;
 *  - `nonce` ties the identity to this one attempt;
 *  - `verifier` is the PKCE secret: a stolen `code` is useless without it.
 */
export type GoogleAttempt = { state: string; nonce: string; verifier: string };

const PART = /^[A-Za-z0-9_-]{43}$/;

export function newAttempt(): GoogleAttempt {
  const random = () => randomBytes(32).toString('base64url');
  return { state: random(), nonce: random(), verifier: random() };
}

export function encodeAttempt({ state, nonce, verifier }: GoogleAttempt): string {
  return [state, nonce, verifier].join('.');
}

export function decodeAttempt(value: string | undefined): GoogleAttempt | null {
  const parts = value?.split('.') ?? [];
  if (parts.length !== 3 || !parts.every((part) => PART.test(part))) return null;
  const [state, nonce, verifier] = parts;
  return { state, nonce, verifier };
}

/** Null when no client is configured. */
export function authorizeUrl(attempt: GoogleAttempt): string | null {
  const client = googleClient();
  if (!client) return null;

  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: client.id,
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope: 'openid email profile',
    state: attempt.state,
    nonce: attempt.nonce,
    code_challenge: createHash('sha256').update(attempt.verifier).digest('base64url'),
    code_challenge_method: 'S256',
    // Without it, someone signed in to one Google account is never asked which.
    prompt: 'select_account',
  }).toString();
  return url.toString();
}

/* -------------------------------------------------------------------------- */
/* Coming back                                                                 */
/* -------------------------------------------------------------------------- */

const claimsSchema = z.object({
  iss: z.string().refine((iss) => ISSUERS.includes(iss)),
  aud: z.string(),
  exp: z.number(),
  nonce: z.string(),
  sub: z.string().min(1).max(255),
  email: z.string(),
  email_verified: z.boolean(),
  name: z.string().optional(),
  hd: z.string().optional(),
});

export type GoogleIdentity = {
  /** Google's permanent id for the account. */
  id: string;
  email: string;
  name: string | null;
  emailVerified: boolean;
  /**
   * Google runs this mailbox: it is a Gmail address or belongs to a Workspace
   * domain. For any other address a Google account only shows that its owner
   * could read that mailbox on the day they signed up with it.
   */
  isMailboxOwner: boolean;
};

/**
 * Checks an ID token's claims and returns the identity, or null.
 *
 * THE SIGNATURE IS NOT CHECKED, so this may only be given a token that
 * `exchangeCode` just received from Google over TLS (OpenID Connect Core,
 * 3.1.3.7 rule 6). A token that arrived any other way proves nothing.
 */
export function readIdToken(
  idToken: string,
  expected: { clientId: string; nonce: string },
): GoogleIdentity | null {
  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  const parsed = claimsSchema.safeParse(payload);
  if (!parsed.success) return null;

  const claims = parsed.data;
  if (claims.aud !== expected.clientId) return null;
  if (claims.nonce !== expected.nonce) return null;
  if (claims.exp * 1000 <= Date.now()) return null;

  return {
    id: claims.sub,
    email: claims.email,
    name: claims.name ?? null,
    emailVerified: claims.email_verified,
    isMailboxOwner:
      claims.email_verified && (/@gmail\.com$/i.test(claims.email) || Boolean(claims.hd)),
  };
}

/**
 * Trades the one-time `code` for the identity behind it. Null when Google
 * refuses the code or the token does not belong to this attempt; throws when
 * Google cannot be reached. The code, the tokens and the claims are never logged.
 */
export async function exchangeCode(
  code: string,
  attempt: GoogleAttempt,
): Promise<GoogleIdentity | null> {
  const client = googleClient();
  if (!client) return null;

  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      code_verifier: attempt.verifier,
      client_id: client.id,
      client_secret: client.secret,
      redirect_uri: redirectUri(),
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  const body = (await response.json().catch(() => null)) as {
    id_token?: unknown;
    error?: unknown;
  } | null;

  if (!response.ok || typeof body?.id_token !== 'string') {
    // Google's `error` is a fixed code such as `invalid_client`, and is the one
    // clue that a client secret is wrong.
    const reason = typeof body?.error === 'string' ? body.error.slice(0, 40) : 'no_id_token';
    console.error(`[google] token_refused status=${response.status} error=${reason}`);
    return null;
  }

  return readIdToken(body.id_token, { clientId: client.id, nonce: attempt.nonce });
}
