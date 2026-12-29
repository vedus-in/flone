import Link from 'next/link';

import { projectCrumb } from '@/components/crumbs';
import { EmptyState } from '@/components/empty-state';
import { IconDocument } from '@/components/icons';
import { PageBar } from '@/components/page-bar';
import { documentPath, loadPage, requireProjectByKey } from '@/lib/authz';
import { prisma } from '@/lib/db';
import { flattenTree } from '@/lib/documents';
import { Input, SubmitButton } from '@/components/ui';
import { ActionForm } from '../../../../../action-form';
import { createDocument } from './actions';
import { DocIcon } from './doc-icon';

/**
 * The project's documents: the whole tree on one page.
 *
 * ONE QUERY FOR THE WHOLE TREE, shaped in memory by `flattenTree`. A project's
 * documents are a handful of short rows -- id, parent, title -- so reading all of
 * them and indenting by depth costs less than a recursive CTE and far less than a
 * query per level. Bodies are NOT selected here: one of them can be 100k
 * characters, and this page renders none of them.
 *
 * THE LAYOUT IS A LIST, the same full-width hover rows as every other list in
 * the panel; the reading column is the document page itself.
 *
 * The tree IS the organisation, as it is in Notion. There are no folders, no
 * tags and no second grouping to keep in sync -- a document is either under
 * another one or at the top level.
 *
 * Creating is the quiet row at the foot of the list, exactly where Notion puts
 * "+ New page": a borderless input, Enter or the button submits, and the action
 * navigates straight to the new document -- the body is written there.
 */

type Params = { orgSlug: string; workspaceSlug: string; projectKey: string };

const DATE = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });

export default async function DocsPage({ params }: { params: Promise<Params> }) {
  const { orgSlug, workspaceSlug, projectKey } = await params;
  const ctx = await loadPage(() =>
    requireProjectByKey(orgSlug, workspaceSlug, projectKey.toUpperCase()),
  );

  const documents = await prisma.document.findMany({
    where: { projectId: ctx.project.id },
    // Siblings read alphabetically: there is no hand-set order to respect, which
    // is the whole reason `Document` has no `position` column.
    orderBy: [{ title: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      parentId: true,
      title: true,
      updatedAt: true,
      createdBy: { select: { name: true } },
    },
  });

  const tree = flattenTree(documents);

  return (
    <>
      <PageBar crumbs={[projectCrumb(ctx.org, ctx.project), { label: 'Documents' }]} />

      {tree.length === 0 ? (
        <EmptyState
          icon={<IconDocument className="size-5" />}
          title="No documents yet"
          description="Specs, notes and how-tos that belong to this project. Name the first one to start writing."
        >
          <ActionForm
            action={createDocument}
            className="flex w-72 flex-col gap-2"
            aria-label="New document"
          >
            <input type="hidden" name="projectId" value={ctx.project.id} />
            <span className="flex items-center gap-2">
              <Input
                name="title"
                required
                maxLength={200}
                autoComplete="off"
                placeholder="Document name"
                aria-label="New document title"
              />
              <SubmitButton pendingLabel="Creating...">Create</SubmitButton>
            </span>
          </ActionForm>
        </EmptyState>
      ) : (
        <>
          <div
            className="flex h-9 items-center gap-2.5 border-b border-tertiary px-4.5 text-xs text-tertiary"
            aria-hidden="true"
          >
            <span className="flex-1">Name</span>
            <span className="w-32 max-md:hidden">Author</span>
            <span className="w-24 text-end max-sm:hidden">Updated</span>
          </div>
          <div className="flex flex-col gap-px px-2 pb-2">
            <ul className="flex flex-col gap-px">
              {tree.map((document) => (
                <li key={document.id}>
                  <Link
                    href={documentPath(ctx.org, ctx.project, document.id)}
                    // Depth as an inline margin rather than a Tailwind class: the
                    // nesting is unbounded, and a class per level would be a fixed
                    // ladder that runs out. Margin, not padding, so the hover
                    // surface indents with the row.
                    style={{ marginInlineStart: `${document.depth * 1.5}rem` }}
                    className="flex h-11 items-center gap-2.5 rounded-md px-2.5 no-underline transition-colors outline-focus-ring hover:bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2"
                  >
                    <DocIcon className="size-4 shrink-0 text-tertiary" />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-primary">
                      {document.title}
                    </span>
                    <span className="w-32 shrink-0 truncate text-xs text-tertiary max-md:hidden">
                      {document.createdBy.name}
                    </span>
                    <span className="w-24 shrink-0 text-end text-xs text-tertiary tabular-nums max-sm:hidden">
                      {DATE.format(document.updatedAt)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>

            <ActionForm
              action={createDocument}
              // No `resetOnSuccess`: the action navigates to the document it just
              // created, so there is no form left to clear.
              className="group flex h-11 items-center gap-2.5 rounded-md px-2.5 transition-colors focus-within:bg-secondary hover:bg-secondary"
              aria-label="New document"
            >
              <input type="hidden" name="projectId" value={ctx.project.id} />
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.2"
                strokeLinecap="round"
                className="size-4 shrink-0 text-tertiary"
                aria-hidden="true"
              >
                <path d="M8 3.5v9M3.5 8h9" />
              </svg>
              {/* A bare input, not the bordered field control: this row is furniture
                  of the list, and Enter submits it like any form with one text input. */}
              <input
                name="title"
                required
                maxLength={200}
                autoComplete="off"
                placeholder="New document"
                aria-label="New document title"
                className="min-w-0 flex-1 bg-transparent text-sm text-primary placeholder:text-tertiary focus:outline-none"
              />
              <SubmitButton
                size="sm"
                color="link-gray"
                pendingLabel="Creating..."
                className="opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
              >
                Create
              </SubmitButton>
            </ActionForm>
          </div>
        </>
      )}
    </>
  );
}
