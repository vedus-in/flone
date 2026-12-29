import 'server-only';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import type { GoogleIdentity } from '@/lib/google';
import { createRegisteredUser } from '@/lib/new-user';
import { LIMITS, clientIp, consume, registerIpKey } from '@/lib/rate-limit';
import { ERRORS } from '@/lib/result';
import { isRegistrationOpen } from '@/lib/settings';
import { emailSchema, userNameSchema } from '@/lib/validation';

/**
 * Which Flone account a Google identity opens.
 *
 * Two ways this goes wrong, and both hand an account to the wrong person:
 *
 *  - TRUSTING AN OLD ADDRESS. A Google account can carry an address on a domain
 *    Google does not run, checked once and possibly years ago. If it has since
 *    moved to somebody else, trusting Google would open their Flone account. A
 *    new account is no safer: an organization admin who adds that address would
 *    let in whoever holds the account. So nothing happens without
 *    `isMailboxOwner`, and those people confirm by email like everyone else.
 *
 *  - LINKING ONTO A TRAP. Anyone can register someone else's address and wait.
 *    The account is unusable until confirmed, but signing in with Google
 *    confirms it, and the stranger's password would then work. So linking to an
 *    unconfirmed account throws its password, name and sessions away.
 */

/** Codes the callback puts in `/login?error=`, and what the page says for each. */
export const GOOGLE_ERRORS = {
  google: 'Google sign-in did not finish. Please try again.',
  'google-limit': ERRORS.RATE_LIMITED,
  'google-closed': 'Registration is currently closed.',
  'google-address':
    'Google sign-in works with Gmail and Google Workspace addresses only. Use your email and a password instead.',
  'google-password':
    'That email address is linked to a different Google account. Sign in with your password instead.',
} as const;

export type GoogleError = keyof typeof GOOGLE_ERRORS;

export type GoogleOutcome = { ok: true; userId: string } | { ok: false; error: GoogleError };

function refuse(error: GoogleError): GoogleOutcome {
  return { ok: false, error };
}

/** Google allows names this app does not, so an unusable one falls back to the address. */
function displayName(name: string | null, email: string): string {
  const parsed = userNameSchema.safeParse((name ?? '').slice(0, 80));
  return parsed.success ? parsed.data : email.split('@')[0].slice(0, 80);
}

export async function accountForGoogle(identity: GoogleIdentity): Promise<GoogleOutcome> {
  const linked = await prisma.user.findUnique({
    where: { googleId: identity.id },
    select: { id: true },
  });
  if (linked) return { ok: true, userId: linked.id };

  const parsedEmail = emailSchema.safeParse(identity.email);
  if (!identity.isMailboxOwner || !parsedEmail.success) return refuse('google-address');

  const email = parsedEmail.data;
  const name = displayName(identity.name, email);

  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true, googleId: true, emailVerified: true },
  });

  if (existing) {
    // The address was recreated at Google's end. A password reset still lets the
    // mailbox's owner in.
    if (existing.googleId !== null) return refuse('google-password');

    const isUnconfirmed = existing.emailVerified === null;
    const isLinked = await prisma.$transaction(async (tx) => {
      const { count } = await tx.user.updateMany({
        // Repeats what was just read, so a change in between links nothing.
        where: { id: existing.id, googleId: null, emailVerified: existing.emailVerified },
        data: {
          googleId: identity.id,
          ...(isUnconfirmed ? { passwordHash: null, name, emailVerified: new Date() } : {}),
        },
      });
      if (count !== 1) return false;
      if (isUnconfirmed) await tx.session.deleteMany({ where: { userId: existing.id } });
      return true;
    });
    return isLinked ? { ok: true, userId: existing.id } : refuse('google');
  }

  if (!(await isRegistrationOpen())) return refuse('google-closed');

  const ip = await clientIp();
  if (!consume(registerIpKey(ip), LIMITS.REGISTER_IP.limit, LIMITS.REGISTER_IP.windowMs)) {
    return refuse('google-limit');
  }

  try {
    const userId = await createRegisteredUser({
      name,
      email,
      googleId: identity.id,
      emailVerified: new Date(),
    });
    return { ok: true, userId };
  } catch (e) {
    // Somebody registered the address a moment ago. Trying again links to it.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      return refuse('google');
    }
    throw e;
  }
}
