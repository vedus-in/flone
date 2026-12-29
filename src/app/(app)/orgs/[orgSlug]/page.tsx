import Link from 'next/link';
import { Role } from '@prisma/client';
import { prisma } from '@/lib/db';
import { atLeast, loadPage, requireOrgBySlug, visibleProject, workspacePath } from '@/lib/authz';
import { WORKSPACE_ORDER } from '@/lib/validation';
import { IconFolder, IconPlus, IconWorkspaces } from '@/components/icons';
import { PAGE_BAR_ACTION, PageBar } from '@/components/page-bar';
import {
  DialogActions,
  DialogTriggerButton,
  DialogTriggerSolid,
  PageDialog,
} from '@/components/page-dialog';
import { EmptyState, Field, Input, SubmitButton } from '@/components/ui';
import { ActionForm } from '../../action-form';
import { createWorkspace, moveWorkspace } from './actions';

/**
 * The organization root: its workspaces.
 *
 * This used to be the project list, which now lives one level down under the
 * workspace that owns it. Every project has exactly one workspace, so nothing is
 * reachable from here that is not reachable through one of these rows.
 *
 * This is also where the SIDEBAR order is set. The arrows write
 * `Workspace.position`, which is what `listNavTree` reads -- so the arrangement
 * made here is the one every member navigates by.
 */
const ROW =
  'grid grid-cols-[minmax(0,1fr)_4.5rem] items-center gap-3 sm:grid-cols-[minmax(0,1fr)_8rem_4.5rem]';

/**
 * Two buttons rather than drag-and-drop, the same call the workflow-state list
 * makes: a handful of rows arranged once, and this works on a phone, from the
 * keyboard, and before hydration.
 *
 * `relative z-10` because the name link's `::after` covers the whole row --
 * without it the arrows sit UNDER the overlay and every click navigates.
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

export default async function OrganizationPage({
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
      // The COUNT THE VIEWER CAN SEE, not the true one. `_count` cannot take a
      // filter without a preview flag, so the ids are selected and length is
      // taken -- an organization has tens of projects, not thousands, and a
      // number that includes private projects you cannot open is an existence
      // oracle sitting in a summary column.
      projects: { where: visibleProject(ctx.user.id), select: { id: true } },
    },
    orderBy: WORKSPACE_ORDER,
  });

  const canManage = atLeast(ctx.role, Role.ADMIN);
  const empty = workspaces.length === 0;

  return (
    <>
      <PageBar
        crumbs={[{ label: 'Workspaces', icon: <IconWorkspaces className="size-3.5 text-tertiary" /> }]}
        actions={
          canManage ? (
            <DialogTriggerButton name="new-workspace" className={PAGE_BAR_ACTION}>
              <IconPlus className="size-3.5" />
              New workspace
            </DialogTriggerButton>
          ) : null
        }
      />
      {empty ? (
        <EmptyState
          icon={<IconWorkspaces className="size-5" />}
          title="No workspaces yet"
          description={
            canManage
              ? 'A workspace groups related projects. Create the first one to get going.'
              : 'Ask an owner or admin to create one.'
          }
        >
          {canManage ? (
            <DialogTriggerSolid name="new-workspace">New workspace</DialogTriggerSolid>
          ) : null}
        </EmptyState>
      ) : (
        <section className="flex flex-col" aria-label="Workspaces">
          <div
            className={`${ROW} h-9 border-b border-tertiary px-4.5 text-xs text-tertiary`}
            aria-hidden="true"
          >
            <span>Name</span>
            <span className="hidden sm:block">URL</span>
            <span className="text-end">Projects</span>
          </div>

          <ul className="flex flex-col">
            {workspaces.map((workspace, index) => (
              <li
                key={workspace.id}
                /* The name link's `::after` covers the row, so the whole row is
                   one link -- one tab stop, one accessible name. */
                className={`${ROW} relative h-11 px-4.5 text-sm transition-colors hover:bg-secondary has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-focus-ring`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  {canManage ? (
                    <span className="relative z-10 flex shrink-0 flex-col">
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
                  <IconFolder className="text-tertiary" />
                  <Link
                    href={workspacePath(ctx.org, workspace)}
                    className="truncate font-medium text-primary no-underline outline-none after:absolute after:inset-0 after:content-['']"
                  >
                    {workspace.name}
                  </Link>
                </span>
                <span className="hidden truncate font-mono text-xs text-tertiary sm:block">
                  /{workspace.slug}
                </span>
                <span className="text-end text-xs text-tertiary tabular-nums">
                  {workspace.projects.length}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* The action re-checks the role regardless (SPEC 5). */}
      {canManage ? (
        <PageDialog
          name="new-workspace"
          title="New workspace"
          description="A named group of projects in the sidebar."
        >
          <ActionForm
            action={createWorkspace}
            className="flex flex-col gap-5"
            aria-label="New workspace"
          >
            <input type="hidden" name="orgSlug" value={ctx.org.slug} />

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
              hint={`Shown after /orgs/${ctx.org.slug}/. Made from the name if you leave it blank.`}
            >
              <Input
                id="workspace-slug"
                name="slug"
                maxLength={40}
                pattern="[a-z0-9][a-z0-9-]{0,38}[a-z0-9]"
                title="2 to 40 lowercase letters, numbers or dashes"
                autoComplete="off"
                placeholder="platform"
                spellCheck={false}
              />
            </Field>

            <DialogActions>
              <SubmitButton pendingLabel="Creating...">
                Create workspace
              </SubmitButton>
            </DialogActions>
          </ActionForm>
        </PageDialog>
      ) : null}
    </>
  );
}
