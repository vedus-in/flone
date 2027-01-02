import 'server-only';

import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';

import { attachmentKey, formatBytes } from '@/lib/attachments';
import { bucketConfig, deleteObject } from '@/lib/bucket';
import { prisma } from '@/lib/db';

/**
 * How much a person may keep in the bucket, and how files leave it.
 *
 * AN ACCOUNT IS A PERSON. What their agents upload counts against them, because an
 * agent has nobody else to answer for it, and because otherwise making another
 * agent would be a way to get another allowance.
 *
 * SPACE IS TAKEN BEFORE THE UPLOAD, NOT AFTER. `reserveUpload` writes the row
 * first, under a lock on the person, so ten uploads started at once are counted
 * one after the other. The row holds its space until it is finished or expires.
 *
 * Nothing here checks who may do what. Every id handed in must come from a context
 * the caller has already authorized.
 */

const GB = 1024 * 1024 * 1024;
const DEFAULT_LIMIT_GB = 10;

/** How long a signed upload link can be used to START sending a file. */
export const UPLOAD_LINK_SECONDS = 60 * 60;

/** How long an unfinished upload holds its space: the link, then time to send 1 GB. */
export const UPLOAD_HOLD_MS = 3 * 60 * 60 * 1000;

/** Bytes one person may store, or null for no limit (`STORAGE_LIMIT_GB=0`). */
export function storageLimit(): number | null {
  const raw = process.env.STORAGE_LIMIT_GB?.trim();
  const gb = raw ? Number(raw) : DEFAULT_LIMIT_GB;
  if (!Number.isFinite(gb) || gb < 0) {
    // A typo must not take the limit off.
    console.error('[storage] STORAGE_LIMIT_GB is not a number; using the default');
    return DEFAULT_LIMIT_GB * GB;
  }
  return gb === 0 ? null : gb * GB;
}

/** The person whose storage somebody's uploads count against. */
export function accountOf(user: { id: string; agentOwnerId: string | null }): string {
  return user.agentOwnerId ?? user.id;
}

/** Every file that counts against a person: finished, or still holding its space. */
export function countedAgainst(accountId: string, now = new Date()): Prisma.AttachmentWhereInput {
  return {
    uploadedBy: { OR: [{ id: accountId }, { agentOwnerId: accountId }] },
    OR: [{ uploadExpiresAt: null }, { uploadExpiresAt: { gt: now } }],
  };
}

export async function storageUsed(
  accountId: string,
  db: Prisma.TransactionClient = prisma,
): Promise<number> {
  const { _sum } = await db.attachment.aggregate({
    where: countedAgainst(accountId),
    _sum: { size: true },
  });
  return _sum.size ?? 0;
}

/** Thrown by `reserveUpload`. The message is ours and safe to show. */
export class StorageFullError extends Error {
  constructor(used: number, limit: number, size: number) {
    super(
      `There is no room for this file. It is ${formatBytes(size)}, and ${formatBytes(used)} of your ` +
        `${formatBytes(limit)} of storage is used. Delete old files on the Account page, under Storage.`,
    );
    this.name = 'StorageFullError';
    Object.setPrototypeOf(this, StorageFullError.prototype);
  }
}

/**
 * One change at a time to what counts against a person.
 *
 * NO KEY UPDATE, so that only uploads wait for each other: writing a comment needs
 * a share of the same row to prove its author exists.
 */
async function lockAccount(tx: Prisma.TransactionClient, accountId: string): Promise<void> {
  await tx.$executeRaw`SELECT id FROM "User" WHERE id = ${accountId} FOR NO KEY UPDATE`;
}

/** Takes the space for one upload, or throws `StorageFullError`. */
export async function reserveUpload(input: {
  accountId: string;
  uploadedById: string;
  projectId: string;
  ticketId: string | null;
  /** Already sanitized. */
  filename: string;
  mimeType: string;
  size: number;
}): Promise<{ id: string; key: string }> {
  const { accountId, ...file } = input;
  const id = randomUUID();
  const key = attachmentKey(file.projectId, id, file.filename);
  const limit = storageLimit();

  await prisma.$transaction(async (tx) => {
    await lockAccount(tx, accountId);
    if (limit !== null) {
      const used = await storageUsed(accountId, tx);
      if (used + file.size > limit) throw new StorageFullError(used, limit, file.size);
    }
    await tx.attachment.create({
      data: { ...file, id, key, uploadExpiresAt: new Date(Date.now() + UPLOAD_HOLD_MS) },
      select: { id: true },
    });
  });

  return { id, key };
}

/**
 * Marks an upload as arrived. False when it was already marked, or expired first
 * and its space is gone.
 *
 * Under the lock, and the time is read once it is held: an upload being reserved
 * at the same moment may have just counted this one as expired.
 */
export async function completeUpload(id: string, accountId: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    await lockAccount(tx, accountId);
    const { count } = await tx.attachment.updateMany({
      where: { id, uploadExpiresAt: { gt: new Date() } },
      data: { uploadExpiresAt: null },
    });
    return count === 1;
  });
}

/**
 * Deletes a file's row, and then the file.
 *
 * With `unlessFiled`, not when an issue has it. Part of the delete itself, so an issue
 * being filed at the same moment cannot slip in between.
 */
export async function discardAttachment(
  id: string,
  { unlessFiled = false }: { unlessFiled?: boolean } = {},
): Promise<void> {
  await prisma.attachment.deleteMany({ where: { id, ...(unlessFiled ? { ticketId: null } : {}) } });
  await emptyTrash();
}

/* -------------------------------------------------------------------------- */
/* Leaving the bucket                                                          */
/* -------------------------------------------------------------------------- */

/** One issue's worth, or a minute's: whatever is left waits for the next tick. */
const TRASH_BATCH = 200;
const AT_ONCE = 20;
const RETRY_MS = 10 * 60 * 1000;

/**
 * Deletes from the bucket every file whose row is gone.
 *
 * Called right after anything that deletes attachments, and once a minute by the
 * scheduler, which is what picks up a big project and a bucket that was down.
 * Never throws: the rows are already gone, and the list keeps what is left.
 *
 * Two of these at once are harmless. Deleting a file twice is not an error.
 */
export async function emptyTrash(): Promise<void> {
  if (!bucketConfig()) return;
  try {
    const now = new Date();
    const due = await prisma.deletedFile.findMany({
      where: { dueAt: { lte: now } },
      orderBy: { dueAt: 'asc' },
      take: TRASH_BATCH,
    });

    const gone: string[] = [];
    const again: string[] = [];
    const failed: string[] = [];
    for (let start = 0; start < due.length; start += AT_ONCE) {
      await Promise.all(
        due.slice(start, start + AT_ONCE).map(async (file) => {
          if (!(await deleteObject(file.key))) failed.push(file.key);
          else if (file.settlesAt > now) again.push(file.key);
          else gone.push(file.key);
        }),
      );
    }

    if (gone.length > 0) await prisma.deletedFile.deleteMany({ where: { key: { in: gone } } });
    if (again.length > 0) {
      await prisma.$executeRaw`UPDATE "DeletedFile" SET "dueAt" = "settlesAt" WHERE "key" IN (${Prisma.join(again)})`;
    }
    if (failed.length > 0) {
      await prisma.deletedFile.updateMany({
        where: { key: { in: failed } },
        data: { dueAt: new Date(now.getTime() + RETRY_MS) },
      });
      // Counts only -- never a key, which names the project it belonged to (SPEC 4.7).
      console.error(`[storage] not_deleted=${failed.length} of=${due.length}`);
    }
  } catch {
    console.error('[storage] trash_not_emptied');
  }
}

/** The scheduler's half: give up on uploads nobody finished, then empty the trash. */
export async function sweepStorage(): Promise<void> {
  await prisma.attachment.deleteMany({ where: { uploadExpiresAt: { lte: new Date() } } });
  await emptyTrash();
}
