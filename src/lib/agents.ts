import 'server-only';

import { Prisma, Role } from '@prisma/client';

import { describeActivity } from '@/lib/agent-text';
import { AuthzError } from '@/lib/authz';
import { prisma } from '@/lib/db';
import type { SessionRecord } from '@/lib/session';
import { AGENT_EMAIL_SUFFIX, randomSlugSuffix, slugify } from '@/lib/validation';

/**
 * Agents: named workers a person owns, so work done over MCP is credited to
 * whoever did it. See `User.agentId` in the schema for what one is.
 *
 * `ownerId` and `organizationId` must come from a context the caller has already
 * authorized.
 */

const ID_ATTEMPTS = 5;
/** Leaves room for the dash and suffix, and keeps the id short enough to type. */
const ID_STEM = 24;

/**
 * Creates an agent and returns its id.
 *
 * The owner's role is read again under the lock `changeMemberRole` and
 * `removeMember` take. Demoting or removing somebody does the same to the agents
 * they have, and one created in that instant would be missed and keep its role.
 */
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
      await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT id FROM "Organization" WHERE id = ${input.organizationId} FOR UPDATE`;
        const owner = await tx.membership.findFirst({
          where: { organizationId: input.organizationId, userId: input.ownerId },
          select: { role: true },
        });
        if (!owner || (owner.role === Role.MEMBER && input.role !== Role.MEMBER)) {
          throw new AuthzError('FORBIDDEN');
        }
        await tx.user.create({
          data: {
            agentId,
            agentOwnerId: input.ownerId,
            name: input.name,
            email: `${agentId}${AGENT_EMAIL_SUFFIX}`,
            memberships: { create: { organizationId: input.organizationId, role: input.role } },
          },
          select: { id: true },
        });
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
  projectId: string | null,
): Promise<void> {
  const userId = agent.session.user.agentOwnerId;
  const activity = describeActivity(tool, args, output);
  if (!userId || !activity) return;
  try {
    await prisma.notification.create({
      data: {
        userId,
        actorId: agent.session.user.id,
        organizationId: agent.organizationId,
        // Only the row about deleting a project outlives it. Any other written too
        // late is refused by the foreign key, as nobody's access could be checked.
        projectId: tool === 'delete_project' ? null : projectId,
        ...activity,
      },
      select: { id: true },
    });
  } catch {
    // Never the arguments: a comment body is in there.
    console.error(`[agents] activity_not_recorded tool=${tool}`);
  }
}
