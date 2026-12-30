import 'server-only';

import type { Prisma } from '@prisma/client';

import { groupByIssue } from '@/lib/agent-text';
import { ticketPath, visibleProject } from '@/lib/authz';
import { prisma } from '@/lib/db';
import { relativeTime } from '@/lib/relative-time';

/** What a person's agents have done, newest first, one row per issue. */

export type InboxItem = {
  id: string;
  ticketId: string | null;
  agent: string;
  text: string;
  body: string | null;
  /** The issue, when it is about one: `ENG-12` and its title. */
  issueKey: string | null;
  issueTitle: string | null;
  href: string | null;
  age: string;
  unread: number;
};

/** Read before grouping, so a busy issue cannot push every other one out. */
const ROWS = 300;
const ITEMS = 50;

/**
 * Re-checked on every read rather than trusted from when the row was written: a
 * notification quotes an issue, and its reader may have lost access since.
 */
function readable(userId: string): Prisma.NotificationWhereInput {
  return {
    userId,
    organization: { memberships: { some: { userId } } },
    OR: [{ ticketId: null }, { ticket: { project: visibleProject(userId) } }],
  };
}

export function countUnread(userId: string): Promise<number> {
  return prisma.notification.count({ where: { ...readable(userId), readAt: null } });
}

export async function loadInbox(userId: string): Promise<InboxItem[]> {
  const rows = await prisma.notification.findMany({
    where: readable(userId),
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: ROWS,
    select: {
      id: true,
      ticketId: true,
      text: true,
      body: true,
      url: true,
      readAt: true,
      createdAt: true,
      actor: { select: { name: true } },
      ticket: {
        select: {
          number: true,
          title: true,
          project: {
            select: {
              id: true,
              name: true,
              key: true,
              description: true,
              workspace: { select: { slug: true } },
              organization: { select: { id: true, name: true, slug: true } },
            },
          },
        },
      },
    },
  });

  const now = new Date();
  return groupByIssue(rows.map((row) => ({ ...row, unread: row.readAt === null })))
    .slice(0, ITEMS)
    .map(({ latest, unread }) => {
      const project = latest.ticket?.project;
      return {
        id: latest.id,
        ticketId: latest.ticketId,
        agent: latest.actor.name,
        text: latest.text,
        body: latest.body,
        issueKey: project && latest.ticket ? `${project.key}-${latest.ticket.number}` : null,
        issueTitle: latest.ticket?.title ?? null,
        href:
          project && latest.ticket
            ? ticketPath(
                project.organization,
                { ...project, workspaceSlug: project.workspace.slug },
                latest.ticket.number,
              )
            : latest.url,
        age: relativeTime(latest.createdAt, now),
        unread,
      };
    });
}
