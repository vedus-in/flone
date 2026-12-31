import Link from 'next/link';

import { Card } from '@/components/ui';
import { formatBytes } from '@/lib/attachments';
import { projectPath, ticketPath, visibleProject } from '@/lib/authz';
import { prisma } from '@/lib/db';
import { countedAgainst, storageLimit, storageUsed } from '@/lib/storage';
import { cx } from '@/lib/utils/cx';
import { DeleteFile } from './delete-file';

const DATE = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });

/** Enough to find what is taking the space: they are sorted by it. */
const SHOWN = 100;

/**
 * How much of their storage a person has used, and by what.
 *
 * What their agents upload is here too, because it counts against them. Files in
 * projects they can no longer open still count, but only their number and size are
 * told: the names and issues belong to people they are no longer shared with.
 */
export async function Storage({ userId }: { userId: string }) {
  const counted = countedAgainst(userId);
  const listed = { AND: [counted, { project: visibleProject(userId) }] };
  const [used, total, closed, files] = await Promise.all([
    storageUsed(userId),
    prisma.attachment.count({ where: listed }),
    prisma.attachment.aggregate({
      where: { AND: [counted, { NOT: { project: visibleProject(userId) } }] },
      _count: true,
      _sum: { size: true },
    }),
    prisma.attachment.findMany({
      where: listed,
      orderBy: [{ size: 'desc' }, { id: 'asc' }],
      take: SHOWN,
      select: {
        id: true,
        filename: true,
        size: true,
        createdAt: true,
        uploadExpiresAt: true,
        uploadedBy: { select: { id: true, name: true } },
        project: {
          select: {
            id: true,
            name: true,
            key: true,
            description: true,
            access: true,
            workspace: { select: { slug: true } },
            organization: { select: { id: true, name: true, slug: true } },
          },
        },
        ticket: { select: { number: true } },
      },
    }),
  ]);

  const limit = storageLimit();
  const share = limit === null ? 0 : Math.min(used / limit, 1);

  return (
    <Card>
      <Card.Header>
        <Card.Title id="storage-heading">Storage</Card.Title>
        <Card.Description>
          Images and videos you and your agents attached. Deleting one here also removes it from the
          issue it is on.
        </Card.Description>
      </Card.Header>

      <div className="flex flex-col gap-2">
        <p className="text-sm text-secondary tabular-nums">
          <span className="font-medium text-primary">{formatBytes(used)}</span>
          {limit === null ? ' used' : ` of ${formatBytes(limit)} used`}
        </p>
        {limit === null ? null : (
          <div
            role="meter"
            aria-labelledby="storage-heading"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(share * 100)}
            className="h-1.5 overflow-hidden rounded-full bg-quaternary"
          >
            <div
              className={cx('h-full rounded-full', share >= 0.9 ? 'bg-error-solid' : 'bg-brand-solid')}
              style={{ width: `${share * 100}%` }}
            />
          </div>
        )}
      </div>

      {files.length === 0 ? null : (
        <ul aria-label="Files" className="flex flex-col divide-y divide-secondary border-t border-secondary">
          {files.map((file) => {
            const { project } = file;
            const ref = { ...project, workspaceSlug: project.workspace.slug };
            return (
              <li key={file.id} className="flex items-center gap-3 py-2.5">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium text-primary">{file.filename}</span>
                  <span className="truncate text-xs text-tertiary">
                    {file.ticket ? (
                      <Link href={ticketPath(project.organization, ref, file.ticket.number)}>
                        {project.key}-{file.ticket.number}
                      </Link>
                    ) : (
                      <Link href={projectPath(project.organization, ref)}>{project.name}</Link>
                    )}
                    {file.uploadedBy.id === userId ? '' : ` · ${file.uploadedBy.name}`}
                    {file.uploadExpiresAt ? ' · Not finished uploading' : ` · ${DATE.format(file.createdAt)}`}
                  </span>
                </div>
                <span className="shrink-0 text-sm text-secondary tabular-nums">{formatBytes(file.size)}</span>
                <DeleteFile id={file.id} filename={file.filename} />
              </li>
            );
          })}
        </ul>
      )}
      {total > files.length ? (
        <p className="text-xs text-tertiary">The {files.length} largest of {total} files.</p>
      ) : null}
      {closed._count > 0 ? (
        <p className="text-xs text-tertiary">
          {closed._count === 1 ? '1 more file' : `${closed._count} more files`} (
          {formatBytes(closed._sum.size ?? 0)}) in projects you can no longer open. An admin there can
          delete {closed._count === 1 ? 'it' : 'them'}.
        </p>
      ) : null}
    </Card>
  );
}
