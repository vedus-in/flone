import 'server-only';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';

type NewUser = Pick<
  Prisma.UserCreateInput,
  'name' | 'email' | 'passwordHash' | 'googleId' | 'emailVerified'
>;

/**
 * Creates an account for someone who signed themselves up. The caller has
 * already checked `isRegistrationOpen()`, and handles the unique violation when
 * the address was taken in the meantime.
 *
 * The count and the insert must agree, so both happen in ONE transaction: the
 * very first account on an instance is its first site administrator, and nothing
 * else can hand out `isAdmin` (SPEC -- site administration).
 *
 * ACCEPTED RISK: under READ COMMITTED two simultaneous first registrations can
 * both observe an empty table and both become admins. That is harmless -- an
 * admin governs registration and other admins, never tenant data -- and it is
 * strictly safer than the alternative failure mode, an instance with users and no
 * admin at all.
 *
 * `isAdmin` is INSTANCE-level and grants NO access to any organization's
 * projects, boards, tickets or comments.
 */
export async function createRegisteredUser(data: NewUser): Promise<string> {
  const created = await prisma.$transaction(async (tx) => {
    const userCount = await tx.user.count();
    return tx.user.create({
      data: { ...data, isAdmin: userCount === 0 },
      select: { id: true },
    });
  });
  return created.id;
}
