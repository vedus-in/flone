import 'server-only';

import type { Prisma } from '@prisma/client';

import { ticketPath, visibleProject } from '@/lib/authz';
import { prisma } from '@/lib/db';
import { relativeTime } from '@/lib/relative-time';

/** What a person's agents have done, newest first, one row per issue. */

export type InboxItem = {
  /** The latest thing that happened. Reading it reads everything before it. */
  id: string;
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

const ITEMS = 50;

/** Older than this and nobody is going to act on it. */
const KEEP_MS = 90 * 24 * 60 * 60 * 1000;
const cutoff = () => new Date(Date.now() - KEEP_MS);

const NEWEST = [
  { createdAt: 'desc' },
  { id: 'desc' },
] satisfies Prisma.NotificationOrderByWithRelationInput[];

/**
 * Re-checked on every read rather than trusted from when the row was written: a
 * notification quotes an issue or names a document, and its reader may have lost
 * access since. Only what happened to the organization itself has no project.
 */
function readable(userId: string): Prisma.NotificationWhereInput {
  return {
    userId,
    createdAt: { gte: cutoff() },
    organization: { memberships: { some: { userId } } },
    OR: [
      { ticketId: null, projectId: null },
      { ticketId: null, project: visibleProject(userId) },
      { ticket: { project: visibleProject(userId) } },
    ],
  };
}

export function countUnread(userId: string): Promise<number> {
  return prisma.notification.count({ where: { ...readable(userId), readAt: null } });
}

/**
 * Marks one row read along with everything before it on the same issue, or with no
 * id the whole inbox. "Before it" because the id is the latest thing the reader
 * was shown: an agent may have commented again while they were reading.
 */
export async function markRead(userId: string, id?: string): Promise<void> {
  let shown: Prisma.NotificationWhereInput = {};
  if (id !== undefined) {
    const row = await prisma.notification.findFirst({
      where: { ...readable(userId), id },
      select: { ticketId: true, createdAt: true },
    });
    if (!row) return;
    // The order of `NEWEST`: ids grow, so they settle two in the same millisecond.
    shown = row.ticketId
      ? {
          ticketId: row.ticketId,
          OR: [
            { createdAt: { lt: row.createdAt } },
            { createdAt: row.createdAt, id: { lte: id } },
          ],
        }
      : { id };
  }
  await prisma.notification.updateMany({
    where: { AND: [readable(userId), { readAt: null }, shown] },
    data: { readAt: new Date() },
  });
}

/** Run by the scheduler. Reading already ignores these rows; this frees them. */
export async function pruneInbox(): Promise<void> {
  await prisma.notification.deleteMany({ where: { createdAt: { lt: cutoff() } } });
}

/** The rows the inbox shows: the latest on each issue, and everything else. */
async function latestIds(userId: string): Promise<string[]> {
  const where = readable(userId);
  const select = { id: true, createdAt: true } as const;
  // Grouped before it is limited, so a busy issue cannot push the others out, and
  // with `groupBy` because Prisma does `distinct` in memory, on every row there is.
  const [issues, others] = await Promise.all([
    prisma.notification.groupBy({
      by: ['ticketId'],
      where: { AND: [where, { ticketId: { not: null } }] },
      _max: { createdAt: true },
      orderBy: { _max: { createdAt: 'desc' } },
      take: ITEMS,
    }),
    prisma.notification.findMany({
      where: { AND: [where, { ticketId: null }] },
      orderBy: NEWEST,
      take: ITEMS,
      select,
    }),
  ]);
  const onIssues = await prisma.notification.findMany({
    where: {
      AND: [
        where,
        {
          OR: issues.flatMap(({ ticketId, _max: { createdAt } }) =>
            createdAt ? [{ ticketId, createdAt }] : [],
          ),
        },
      ],
    },
    // Only for two in the same millisecond.
    distinct: ['ticketId'],
    orderBy: NEWEST,
    select,
  });
  return [...onIssues, ...others]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, ITEMS)
    .map((row) => row.id);
}

export async function loadInbox(userId: string): Promise<InboxItem[]> {
  const rows = await prisma.notification.findMany({
    where: { ...readable(userId), id: { in: await latestIds(userId) } },
    orderBy: NEWEST,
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

  const counts = await prisma.notification.groupBy({
    by: ['ticketId'],
    where: {
      ...readable(userId),
      readAt: null,
      ticketId: { in: rows.flatMap((row) => row.ticketId ?? []) },
    },
    _count: true,
  });
  const unreadOn = new Map(counts.map((row) => [row.ticketId, row._count]));

  const now = new Date();
  return rows.map((row) => {
    const project = row.ticket?.project;
    return {
      id: row.id,
      agent: row.actor.name,
      text: row.text,
      body: row.body,
      issueKey: project && row.ticket ? `${project.key}-${row.ticket.number}` : null,
      issueTitle: row.ticket?.title ?? null,
      href:
        project && row.ticket
          ? ticketPath(
              project.organization,
              { ...project, workspaceSlug: project.workspace.slug },
              row.ticket.number,
            )
          : row.url,
      age: relativeTime(row.createdAt, now),
      unread: row.ticketId ? (unreadOn.get(row.ticketId) ?? 0) : row.readAt ? 0 : 1,
    };
  });
}
