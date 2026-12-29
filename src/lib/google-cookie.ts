import 'server-only';
import { cookies } from 'next/headers';
import { decodeAttempt, encodeAttempt, type GoogleAttempt } from '@/lib/google';

/**
 * Holds one Google sign-in attempt in the browser that started it, for as long
 * as picking an account takes. `sameSite: 'lax'` is what lets it come back: the
 * return from Google is a cross-site GET navigation, which `'strict'` would strip.
 */
const isProduction = process.env.NODE_ENV === 'production';
const COOKIE = isProduction ? '__Host-google' : 'google';
const ATTRIBUTES = { httpOnly: true, sameSite: 'lax', secure: isProduction, path: '/' } as const;
const MAX_AGE_SECONDS = 10 * 60;

export async function saveAttempt(attempt: GoogleAttempt): Promise<void> {
  const store = await cookies();
  store.set(COOKIE, encodeAttempt(attempt), { ...ATTRIBUTES, maxAge: MAX_AGE_SECONDS });
}

/** Reads the attempt and clears it, so each one can be finished only once. */
export async function takeAttempt(): Promise<GoogleAttempt | null> {
  const store = await cookies();
  const attempt = decodeAttempt(store.get(COOKIE)?.value);
  store.set(COOKIE, '', { ...ATTRIBUTES, maxAge: 0 });
  return attempt;
}
