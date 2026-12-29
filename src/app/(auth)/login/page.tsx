import type { Metadata } from 'next';

import { isGoogleConfigured } from '@/lib/google';
import { GOOGLE_ERRORS, type GoogleError } from '@/lib/google-sign-in';
import { LoginForm } from './login-form';

export const metadata: Metadata = {
  title: 'Sign in',
};

/**
 * SPEC 5 -- `/login`.
 *
 * A Server Component. Everything that needs a hook -- `useActionState` for the
 * failure banner, `useState` for the controlled email -- lives in
 * `./login-form`, which is the single client module in this route.
 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const { error } = await searchParams;
  // Only a known code is shown, so a crafted link cannot put words on this page.
  const notice =
    typeof error === 'string' && Object.hasOwn(GOOGLE_ERRORS, error)
      ? GOOGLE_ERRORS[error as GoogleError]
      : undefined;

  return <LoginForm google={isGoogleConfigured()} notice={notice} />;
}
