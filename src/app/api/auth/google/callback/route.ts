import { randomUUID } from 'node:crypto';
import { notFound, redirect } from 'next/navigation';

import { exchangeCode, isGoogleConfigured } from '@/lib/google';
import { takeAttempt } from '@/lib/google-cookie';
import { accountForGoogle, type GoogleError } from '@/lib/google-sign-in';
import { LIMITS, clientIp, consume, loginIpKey } from '@/lib/rate-limit';
import {
  createSession,
  purgeExpiredSessions,
  rotatePresentedSession,
  setSessionCookie,
} from '@/lib/session';

/**
 * Where Google sends the browser back to. Every way out is a redirect, so the
 * one-time `code` never stays in the address bar.
 *
 * This is the one GET that signs somebody in. What stands in for the POST rule
 * is `state`: only the browser that started the attempt holds the matching
 * cookie, so a link to this address does nothing for anyone who follows it.
 *
 * Never logged: the code, Google's tokens, the address, the session token.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Null on success, with the session cookie set. */
async function finish(params: URLSearchParams): Promise<GoogleError | null> {
  const attempt = await takeAttempt();
  const code = params.get('code');
  if (!attempt || !code || params.get('state') !== attempt.state) return 'google';

  const ip = await clientIp();
  if (!consume(loginIpKey(ip), LIMITS.LOGIN_IP.limit, LIMITS.LOGIN_IP.windowMs)) {
    return 'google-limit';
  }

  const identity = await exchangeCode(code, attempt);
  if (!identity) return 'google';

  const outcome = await accountForGoogle(identity);
  if (!outcome.ok) return outcome.error;

  // Rotation first, for the reason `attemptSignIn` gives: a session the request
  // already carried must not survive authentication.
  await rotatePresentedSession();
  const { token, expiresAt } = await createSession(outcome.userId);
  await setSessionCookie(token, expiresAt);
  await purgeExpiredSessions(outcome.userId);
  return null;
}

export async function GET(request: Request): Promise<never> {
  if (!isGoogleConfigured()) notFound();

  const params = new URL(request.url).searchParams;
  // "Cancel" on Google's page is a choice, not a failure worth a banner.
  if (params.get('error') === 'access_denied') redirect('/login');

  let error: GoogleError | null;
  try {
    error = await finish(params);
  } catch (e) {
    const kind = e instanceof Error ? e.name : 'unknown';
    console.error(`[google] unexpected_failure ref=${randomUUID().slice(0, 8)} kind=${kind}`);
    error = 'google';
  }

  redirect(error ? `/login?error=${error}` : '/');
}
