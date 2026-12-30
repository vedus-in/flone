import type { Metadata } from 'next';
import Link from 'next/link';
import { Role } from '@prisma/client';

import { IconFolder, IconPlus, IconSettings } from '@/components/icons';
import { PAGE_BAR_ACTION, PageBar, PageBody, ProjectGlyph, ToolbarIconLink } from '@/components/page-bar';
import {
  DialogActions,
  DialogTriggerButton,
  DialogTriggerSolid,
  PageDialog,
} from '@/components/page-dialog';
import { EmptyState, Field, Input, SubmitButton, Textarea } from '@/components/ui';
import {
  atLeast,
  loadPage,
  projectPath,
  projectSettingsPath,
  requireOrgBySlug,
  visibleProject,
  workspaceSettingsPath,
  type OrgRef,
  type WorkspaceRef,
} from '@/lib/authz';
import { prisma } from '@/lib/db';
import { WORKSPACE_ORDER } from '@/lib/validation';

import { ActionForm } from '../../../../action-form';
import { createProject } from '../../[workspaceSlug]/actions';
import { createWorkspace, moveWorkspace } from '../../actions';
import { SettingsTabs } from '../settings-tabs';

/**
 * Where workspaces and projects are set up: all of them on one page, because it
 * is a job done once and then left alone. Day-to-day work happens on the Issues
 * page, which only needs the projects to exist.
 *
 * This is also where the SIDEBAR order is set. The arrows write
 * `Workspace.position`, which is what `listNavTree` reads -- so the arrangement
 * made here is the one every member navigates by.
 */

export const metadata: Metadata = { title: 'Workspaces & projects' };

/** The dialog that adds a project to one workspace. Links elsewhere name it too. */
const newProjectDialog = (workspaceSlug: string) => `new-project-${workspaceSlug}`;

/**
 * Two buttons rather than drag-and-drop, the same call the workflow-state list
 * makes: a handful of rows arranged once, and this works on a phone, from the
 * keyboard, and before hydration.
 */
function MoveButton({
  orgSlug,
  workspaceId,
  direction,
  disabled,
  name,
}: {
  orgSlug: string;
  workspaceId: string;
  direction: 'up' | 'down';
  disabled: boolean;
  name: string;
}) {
  return (
    <ActionForm action={moveWorkspace} aria-label={`Move ${name} ${direction}`}>
      <input type="hidden" name="orgSlug" value={orgSlug} />
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="direction" value={direction} />
      <button
        type="submit"
        disabled={disabled}
        aria-label={`Move ${name} ${direction}`}
        className="grid size-4 place-items-center rounded text-tertiary transition-colors hover:text-primary disabled:opacity-25"
      >
        <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-3">
          <path
            d={direction === 'up' ? 'm4 10 4-4 4 4' : 'm4 6 4 4 4-4'}
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
    </ActionForm>
  );
}

function NewWorkspaceDialog({ org }: { org: OrgRef }) {
  return (
    <PageDialog
      name="new-workspace"
      title="New workspace"
      description="A named group of projects in the sidebar."
    >
      <ActionForm action={createWorkspace} className="flex flex-col gap-5" aria-label="New workspace">
        <input type="hidden" name="orgSlug" value={org.slug} />

        <Field htmlFor="workspace-name" label="Name">
          <Input
            id="workspace-name"
            name="name"
            required
            maxLength={60}
            autoComplete="off"
            autoFocus
            placeholder="Platform"
          />
        </Field>

        <Field
          htmlFor="workspace-slug"
          label={
            <>
              URL <span className="font-normal text-tertiary">(optional)</span>
            </>
          }
          hint={`Shown after /orgs/${org.slug}/. Made from the name if you leave it blank.`}
        >
          <Input
            id="workspace-slug"
            name="slug"
            maxLength={40}
            pattern="[a-z0-9][a-z0-9\-]{0,38}[a-z0-9]"
            title="2 to 40 lowercase letters, numbers or dashes"
            autoComplete="off"
            placeholder="platform"
            spellCheck={false}
          />
        </Field>

        <DialogActions>
          <SubmitButton pendingLabel="Creating...">Create workspace</SubmitButton>
        </DialogActions>
      </ActionForm>
    </PageDialog>
  );
}

function NewProjectDialog({ org, workspace }: { org: OrgRef; workspace: WorkspaceRef }) {
  return (
    <PageDialog
      name={newProjectDialog(workspace.slug)}
      title="New project"
      description={`In ${workspace.name}. A project has its own issues, workflow and cycles.`}
    >
      <ActionForm action={createProject} className="flex flex-col gap-5" aria-label="New project">
        <input type="hidden" name="orgSlug" value={org.slug} />
        <input type="hidden" name="workspaceSlug" value={workspace.slug} />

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
          The key starts every issue number, like WEB-12, and cannot change later. It is made from
          the name if you leave it blank.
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
          <SubmitButton pendingLabel="Creating...">Create project</SubmitButton>
        </DialogActions>
      </ActionForm>
    </PageDialog>
  );
}

export default async function WorkspacesAndProjectsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const ctx = await loadPage(() => requireOrgBySlug(orgSlug));

  // `organizationId` comes from the upward walk, never from the URL. The nested
  // membership predicate is belt-and-braces: it makes the tenant boundary part
  // of this query too, so the read is safe when read in isolation (SPEC 3).
  const workspaces = await prisma.workspace.findMany({
    where: {
      organizationId: ctx.org.id,
      organization: { memberships: { some: { userId: ctx.user.id } } },
    },
    select: {
      id: true,
      name: true,
      slug: true,
      projects: {
        // Private projects the viewer is not on are absent, not greyed out: a
        // locked row would confirm they exist.
        where: visibleProject(ctx.user.id),
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          name: true,
          key: true,
          // Unused by the row, but `ProjectRef` (and so `projectPath`) requires it.
          description: true,
          _count: { select: { tickets: true } },
        },
      },
    },
    orderBy: WORKSPACE_ORDER,
  });

  const canManage = atLeast(ctx.role, Role.ADMIN);

  return (
    <>
      <PageBar
        crumbs={[{ label: 'Settings', icon: <IconSettings className="size-3.5 text-tertiary" /> }]}
        actions={
          canManage ? (
            <DialogTriggerButton name="new-workspace" className={PAGE_BAR_ACTION}>
              <IconPlus className="size-3.5" />
              New workspace
            </DialogTriggerButton>
          ) : null
        }
      />
      <SettingsTabs org={ctx.org} active="projects" />

      {workspaces.length === 0 ? (
        <EmptyState
          icon={<IconFolder className="size-5" />}
          title="No workspaces yet"
          description={
            canManage
              ? 'A workspace groups related projects. Create the first one, then add a project to it.'
              : 'Ask an owner or admin to create one.'
          }
        >
          {canManage ? <DialogTriggerSolid name="new-workspace">New workspace</DialogTriggerSolid> : null}
        </EmptyState>
      ) : (
        <PageBody className="flex flex-col gap-8 lg:py-8">
          <p className="text-sm text-pretty text-tertiary">
            Set these up once. Every project&apos;s issues then show up together under Issues.
          </p>

          {workspaces.map((workspace, index) => (
            <section
              key={workspace.id}
              id={workspace.slug}
              aria-labelledby={`workspace-${workspace.id}`}
              className="scroll-mt-16"
            >
              <header className="flex h-9 items-center gap-2">
                {canManage && workspaces.length > 1 ? (
                  <span className="flex shrink-0 flex-col">
                    <MoveButton
                      orgSlug={ctx.org.slug}
                      workspaceId={workspace.id}
                      direction="up"
                      disabled={index === 0}
                      name={workspace.name}
                    />
                    <MoveButton
                      orgSlug={ctx.org.slug}
                      workspaceId={workspace.id}
                      direction="down"
                      disabled={index === workspaces.length - 1}
                      name={workspace.name}
                    />
                  </span>
                ) : null}
                <h2
                  id={`workspace-${workspace.id}`}
                  className="min-w-0 truncate text-sm font-semibold text-primary"
                >
                  {workspace.name}
                </h2>
                <span className="ms-auto flex shrink-0 items-center gap-1">
                  {canManage ? (
                    <>
                      <DialogTriggerButton
                        name={newProjectDialog(workspace.slug)}
                        className={PAGE_BAR_ACTION}
                      >
                        <IconPlus className="size-3.5" />
                        New project
                      </DialogTriggerButton>
                      <ToolbarIconLink
                        href={workspaceSettingsPath(ctx.org, workspace)}
                        label={`${workspace.name} settings`}
                      >
                        <IconSettings />
                      </ToolbarIconLink>
                    </>
                  ) : null}
                </span>
              </header>

              <div className="mt-2 overflow-hidden rounded-lg border border-secondary">
                {workspace.projects.length === 0 ? (
                  <p className="px-4 py-3 text-sm text-tertiary">No projects yet.</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-secondary">
                    {workspace.projects.map((project) => {
                      const ref = { ...project, workspaceSlug: workspace.slug };
                      return (
                        <li
                          key={project.id}
                          /* The name link's `::after` covers the row, so the whole
                             row is one link; the settings icon sits above it. */
                          className="relative flex h-11 items-center gap-2.5 ps-4 pe-2 text-sm transition-colors hover:bg-secondary has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-focus-ring"
                        >
                          <ProjectGlyph projectKey={project.key} />
                          <Link
                            href={projectPath(ctx.org, ref)}
                            className="min-w-0 truncate font-medium text-primary no-underline outline-none after:absolute after:inset-0 after:content-['']"
                          >
                            {project.name}
                          </Link>
                          <span className="shrink-0 font-mono text-xs text-tertiary">{project.key}</span>
                          <span className="ms-auto shrink-0 text-xs text-tertiary tabular-nums">
                            {project._count.tickets} {project._count.tickets === 1 ? 'issue' : 'issues'}
                          </span>
                          {canManage ? (
                            <span className="relative z-10 flex shrink-0">
                              <ToolbarIconLink
                                href={projectSettingsPath(ctx.org, ref)}
                                label={`${project.name} settings`}
                              >
                                <IconSettings />
                              </ToolbarIconLink>
                            </span>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </section>
          ))}
        </PageBody>
      )}

      {/* The actions re-check the role regardless (SPEC 5). */}
      {canManage ? (
        <>
          <NewWorkspaceDialog org={ctx.org} />
          {workspaces.map((workspace) => (
            <NewProjectDialog key={workspace.id} org={ctx.org} workspace={workspace} />
          ))}
        </>
      ) : null}
    </>
  );
}
