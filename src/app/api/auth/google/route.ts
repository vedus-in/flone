import { notFound, redirect } from 'next/navigation';

import { authorizeUrl, newAttempt } from '@/lib/google';
import { saveAttempt } from '@/lib/google-cookie';

/**
 * Starts a Google sign-in. A GET behind a plain link rather than a Server
 * Action, because the CSP's `form-action 'self'` also covers where a submitted
 * form is redirected to. It changes nothing but this browser's own cookie.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<never> {
  const attempt = newAttempt();
  const url = authorizeUrl(attempt);
  if (!url) notFound();

  await saveAttempt(attempt);
  redirect(url);
}
