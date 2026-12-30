import 'server-only';

import { Prisma, type Role } from '@prisma/client';

import { describeActivity } from '@/lib/agent-text';
import { prisma } from '@/lib/db';
import type { SessionRecord } from '@/lib/session';
import { AGENT_EMAIL_SUFFIX, randomSlugSuffix, slugify } from '@/lib/validation';

/**
 * Agents: named workers a person owns, so work done over MCP is credited to
 * whoever did it. See `User.agentId` in the schema for what one is.
 *
 * Nothing here checks who is asking. `ownerId` and `organizationId` must come
 * from a context the caller has already authorized.
 */

const ID_ATTEMPTS = 5;
/** Leaves room for the dash and suffix, and keeps the id short enough to type. */
const ID_STEM = 24;

export async function insertAgent(input: {
  ownerId: string;
  organizationId: string;
  name: string;
  role: Role;
}): Promise<string> {
  // `slugify` falls back to "org" for a name with nothing usable in it.
  const slug = slugify(input.name);
  const stem = (slug === 'org' ? 'agent' : slug).slice(0, ID_STEM).replace(/-+$/, '');

  for (let attempt = 1; ; attempt += 1) {
    const agentId = `${stem}-${randomSlugSuffix()}`;
    try {
      await prisma.user.create({
        data: {
          agentId,
          agentOwnerId: input.ownerId,
          name: input.name,
          email: `${agentId}${AGENT_EMAIL_SUFFIX}`,
          memberships: { create: { organizationId: input.organizationId, role: input.role } },
        },
        select: { id: true },
      });
      return agentId;
    } catch (e) {
      const taken = e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
      if (!taken || attempt === ID_ATTEMPTS) throw e;
    }
  }
}

export type ActingAgent = { session: SessionRecord; organizationId: string };

/**
 * The agent an id names, if the person who presented the token owns it.
 *
 * Null for an id that does not exist, belongs to somebody else, or is no longer in
 * an organization with its owner: one answer, so an id cannot be probed for.
 */
export async function sessionForAgent(
  owner: SessionRecord,
  agentId: string,
): Promise<ActingAgent | null> {
  // `removeMember` takes a person's agents out with them. Asked again here, so an
  // agent created in that same instant is not left working without its owner.
  const shared: Prisma.MembershipWhereInput = {
    organization: { memberships: { some: { userId: owner.user.id } } },
  };
  const agent = await prisma.user.findFirst({
    where: { agentId, agentOwnerId: owner.user.id, memberships: { some: shared } },
    select: {
      id: true,
      email: true,
      name: true,
      agentOwnerId: true,
      memberships: { where: shared, select: { organizationId: true }, take: 1 },
    },
  });
  if (!agent) return null;

  const { memberships, ...user } = agent;
  return { session: { ...owner, user }, organizationId: memberships[0].organizationId };
}

/** Older than this and nobody is going to act on it. */
const KEEP_MS = 90 * 24 * 60 * 60 * 1000;

/**
 * Tells the owner what their agent just did.
 *
 * Never throws: the work is already saved, and reporting it as failed would only
 * make the agent do it twice.
 */
export async function recordActivity(
  agent: ActingAgent,
  tool: string,
  args: Record<string, unknown>,
  output: unknown,
): Promise<void> {
  const userId = agent.session.user.agentOwnerId;
  if (!userId) return;
  try {
    await prisma.notification.create({
      data: {
        userId,
        actorId: agent.session.user.id,
        organizationId: agent.organizationId,
        ...describeActivity(tool, args, output),
      },
      select: { id: true },
    });
    await prisma.notification.deleteMany({
      where: { userId, createdAt: { lt: new Date(Date.now() - KEEP_MS) } },
    });
  } catch {
    // Never the arguments: a comment body is in there.
    console.error(`[agents] activity_not_recorded tool=${tool}`);
  }
}
