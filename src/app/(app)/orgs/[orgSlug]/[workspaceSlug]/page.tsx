import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { Role } from '@prisma/client';
import { prisma } from '@/lib/db';
import {
  atLeast,
  findProjectByKeyInOrg,
  findWorkspaceBySlug,
  loadPage,
  orgPath,
  projectPath,
  workspaceSettingsPath,
  visibleProject,
} from '@/lib/authz';
import { IconFolder, IconPlus, IconSettings } from '@/components/icons';
import { PAGE_BAR_ACTION, PageBar, ProjectGlyph, ToolbarIconLink } from '@/components/page-bar';
import {
  DialogActions,
  DialogTriggerButton,
  DialogTriggerSolid,
  PageDialog,
} from '@/components/page-dialog';
import { EmptyState, Field, Input, SubmitButton, Textarea } from '@/components/ui';
import { ActionForm } from '../../../action-form';
import { createProject } from './actions';

/**
 * A workspace's project list. This is the page the organization root used to be,
 * moved down one level now that projects are grouped.
 *
 * One grid definition shared by the header row and every project row, so the
 * columns cannot drift apart. Below `sm` only the name and the issue count
 * survive -- the rest are `hidden`, and grid simply does not place them.
 */
const ROW =
  'grid grid-cols-[minmax(0,1fr)_3.5rem] items-center gap-3 sm:grid-cols-[minmax(0,1fr)_5rem_4.5rem_4.5rem_5.5rem]';

const UPDATED = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

type Params = { orgSlug: string; workspaceSlug: string };

export default async function WorkspacePage({ params }: { params: Promise<Params> }) {
  const { orgSlug, workspaceSlug } = await params;

  // A pre-workspace project URL -- `/orgs/acme/VED` -- lands here, because the
  // project key now sits one segment deeper. Spelling cannot tell the two apart
  // at the routing layer (see the note in next.config.ts), so the database does:
  // a workspace by that slug wins, and only if there is none is the segment
  // tried as a project key. Both lookups carry the membership predicate, so this
  // reveals nothing a member could not already see.
  //
  // Only the BARE project URL is recovered this way. `/orgs/acme/VED/issues` and
  // deeper resolve to routes below this one and 404 there.
  const ctx = await loadPage(() => findWorkspaceBySlug(orgSlug, workspaceSlug));
  if (!ctx) {
    const legacy = await loadPage(() => findProjectByKeyInOrg(orgSlug, workspaceSlug.toUpperCase()));
    if (legacy) permanentRedirect(projectPath(legacy.org, legacy.project));
    notFound();
  }

  // `workspaceId` comes from the upward walk, never from the URL. The nested
  // membership predicate is belt-and-braces: it makes the tenant boundary part
  // of this query too, so the read is safe when read in isolation (SPEC 3).
  const projects = await prisma.project.findMany({
    where: visibleProject(ctx.user.id, { workspaceId: ctx.workspace.id }),
    select: {
      id: true,
      name: true,
      key: true,
      // Unused by the row, but `ProjectRef` (and so `projectPath`) requires it.
      description: true,
      updatedAt: true,
      _count: { select: { boards: true, tickets: true } },
    },
    orderBy: [{ key: 'asc' }, { id: 'asc' }],
  });

  const canManage = atLeast(ctx.role, Role.ADMIN);
  const empty = projects.length === 0;

  return (
    <>
      <PageBar
        crumbs={[
          { label: 'Workspaces', href: orgPath(ctx.org) },
          { label: ctx.workspace.name, icon: <IconFolder className="size-3.5 text-tertiary" /> },
        ]}
        actions={
          canManage ? (
            <>
              <ToolbarIconLink href={workspaceSettingsPath(ctx.org, ctx.workspace)} label="Workspace settings">
                <IconSettings />
              </ToolbarIconLink>
              <DialogTriggerButton name="new-project" className={PAGE_BAR_ACTION}>
                <IconPlus className="size-3.5" />
                <span>
                  New<span className="max-sm:sr-only"> project</span>
                </span>
              </DialogTriggerButton>
            </>
          ) : null
        }
      />
      {empty ? (
        <EmptyState
          icon={<IconFolder className="size-5" />}
          title="No projects in this workspace"
          description={
            canManage
              ? 'A project has its own issues, workflow and cycles. Create the first one to start tracking work.'
              : 'Ask an owner or admin to create one.'
          }
        >
          {canManage ? (
            <DialogTriggerSolid name="new-project">New project</DialogTriggerSolid>
          ) : null}
        </EmptyState>
      ) : (
        <section className="flex flex-col" aria-label="Projects">
          <div
            className={`${ROW} h-9 border-b border-tertiary px-4.5 text-xs text-tertiary`}
            aria-hidden="true"
          >
            <span>Name</span>
            <span className="hidden sm:block">Key</span>
            <span className="hidden text-end sm:block">Boards</span>
            <span className="text-end">Issues</span>
            <span className="hidden text-end sm:block">Updated</span>
          </div>

          <ul className="flex flex-col">
            {projects.map((project) => (
              <li
                key={project.id}
                /* The name link's `::after` covers the row, so the whole row is
                   one link -- one tab stop, one accessible name. */
                className={`${ROW} relative h-11 px-4.5 text-sm transition-colors hover:bg-secondary has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-focus-ring`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="grid size-4 place-items-center">
                    <ProjectGlyph projectKey={project.key} />
                  </span>
                  <Link
                    href={projectPath(ctx.org, {
                      ...project,
                      workspaceSlug: ctx.workspace.slug,
                    })}
                    className="truncate font-medium text-primary no-underline outline-none after:absolute after:inset-0 after:content-['']"
                  >
                    {project.name}
                  </Link>
                </span>
                <span className="hidden truncate font-mono text-xs text-tertiary sm:block">
                  {project.key}
                </span>
                <span className="hidden text-end text-xs text-tertiary tabular-nums sm:block">
                  {project._count.boards}
                </span>
                <span className="text-end text-xs text-tertiary tabular-nums">{project._count.tickets}</span>
                <span className="hidden text-end text-xs text-tertiary sm:block">
                  {UPDATED.format(project.updatedAt)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* The action re-checks the role regardless (SPEC 5). */}
      {canManage ? (
        <PageDialog
          name="new-project"
          title="New project"
          description={`In ${ctx.workspace.name}. A project has its own issues, workflow and cycles.`}
        >
          <ActionForm
            action={createProject}
            className="flex flex-col gap-5"
            aria-label="New project"
          >
            <input type="hidden" name="orgSlug" value={ctx.org.slug} />
            <input type="hidden" name="workspaceSlug" value={ctx.workspace.slug} />

            <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_8rem]">
              <Field htmlFor="project-name" label="Name">
                <Input
                  id="project-name"
                  name="name"
                  required
                  maxLength={80}
                  autoComplete="off"
                  autoFocus
                  placeholder="Website redesign"
                />
              </Field>

              <Field
                htmlFor="project-key"
                label={
                  <>
                    Key <span className="font-normal text-tertiary">(optional)</span>
                  </>
                }
              >
                <Input
                  id="project-key"
                  name="key"
                  maxLength={10}
                  pattern="[A-Za-z][A-Za-z0-9]{1,9}"
                  title="2 to 10 letters or numbers, starting with a letter"
                  autoComplete="off"
                  placeholder="WEB"
                  spellCheck={false}
                />
              </Field>
            </div>
            <p className="-mt-3 text-xs text-pretty text-tertiary">
              The key starts every issue number, like WEB-12, and cannot change later. It is made
              from the name if you leave it blank.
            </p>

            <Field
              htmlFor="project-description"
              label={
                <>
                  Description <span className="font-normal text-tertiary">(optional)</span>
                </>
              }
            >
              <Textarea
                id="project-description"
                name="description"
                rows={3}
                maxLength={2000}
                placeholder="What is this project for?"
              />
            </Field>

            <DialogActions>
              <SubmitButton pendingLabel="Creating...">
                Create project
              </SubmitButton>
            </DialogActions>
          </ActionForm>
        </PageDialog>
      ) : null}
    </>
  );
}
