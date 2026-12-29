import { notFound } from 'next/navigation';
import { Role } from '@prisma/client';
import { prisma } from '@/lib/db';
import { atLeast, loadPage, orgPath, requireWorkspaceBySlug, visibleProject, workspacePath } from '@/lib/authz';
import { PageBar, PageBody } from '@/components/page-bar';
import { DangerZone } from '@/components/settings-ui';
import { Card, Field, Input, PageHeader, SubmitButton } from '@/components/ui';
import { ActionForm } from '../../../../action-form';
import { deleteWorkspace, renameWorkspace } from '../actions';

/**
 * Workspace settings: the name, and the door marked danger.
 *
 * ADMIN+ only. A MEMBER who reaches this URL gets a 404 rather than a 403 --
 * the same posture as every other authorization failure in the app, so nothing
 * here confirms what it is guarding.
 *
 * There is no slug field. The slug is the URL segment for this workspace AND
 * for every project inside it, so it is immutable for the same reason
 * `Project.key` is: rewriting it would break every link anyone has saved.
 */

type Params = { orgSlug: string; workspaceSlug: string };

export default async function WorkspaceSettingsPage({ params }: { params: Promise<Params> }) {
  const { orgSlug, workspaceSlug } = await params;
  const ctx = await loadPage(() => requireWorkspaceBySlug(orgSlug, workspaceSlug));

  if (!atLeast(ctx.role, Role.ADMIN)) notFound();
  const canDelete = atLeast(ctx.role, Role.OWNER);

  // The count the VIEWER can see. It never disagrees with the one that matters:
  // deleting a workspace is OWNER-only, and an owner can see every project in
  // the organization. An admin shown a smaller number cannot act on it either
  // way, and the delete itself counts unfiltered.
  const projectCount = await prisma.project.count({
    where: visibleProject(ctx.user.id, { workspaceId: ctx.workspace.id }),
  });

  return (
    <>
      <PageBar
        crumbs={[
          { label: 'Workspaces', href: orgPath(ctx.org) },
          { label: ctx.workspace.name, href: workspacePath(ctx.org, ctx.workspace) },
          { label: 'Settings' },
        ]}
      />
      <PageBody className="flex flex-col gap-8">
        <PageHeader
          title="Workspace settings"
          description={`${ctx.workspace.name} in ${ctx.org.name}.`}
        />

        <Card>
          <Card.Header>
            <Card.Title id="name-heading">Workspace name</Card.Title>
            <Card.Description>
              The URL stays{' '}
              <code className="rounded bg-secondary px-1 py-0.5 text-xs">
                /orgs/{ctx.org.slug}/{ctx.workspace.slug}
              </code>{' '}
              so existing links keep working.
            </Card.Description>
          </Card.Header>

          <ActionForm
            action={renameWorkspace}
            autosave
            saveHint="Saves automatically"
            className="flex flex-col gap-3"
            aria-label="Rename workspace"
          >
            <input type="hidden" name="orgSlug" value={ctx.org.slug} />
            <input type="hidden" name="workspaceSlug" value={ctx.workspace.slug} />
            <Input
              id="workspace-name"
              name="name"
              required
              maxLength={60}
              autoComplete="off"
              aria-labelledby="name-heading"
              defaultValue={ctx.workspace.name}
            />
          </ActionForm>
        </Card>

        {canDelete ? (
          <DangerZone
            title="Danger zone"
            description="Deleting a workspace removes the grouping only. It has to be empty first, so no project is ever deleted with it."
            buttonLabel="Delete this workspace..."
          >
            {projectCount > 0 ? (
              <p className="max-w-prose text-sm text-tertiary">
                {projectCount === 1
                  ? 'This workspace still holds 1 project.'
                  : `This workspace still holds ${projectCount} projects.`}{' '}
                Move {projectCount === 1 ? 'it' : 'them'} to another workspace, or delete{' '}
                {projectCount === 1 ? 'it' : 'them'}, first.
              </p>
            ) : (
              <ActionForm
                action={deleteWorkspace}
                className="flex flex-col gap-4"
                aria-label="Delete workspace"
              >
                <input type="hidden" name="orgSlug" value={ctx.org.slug} />
                <input type="hidden" name="workspaceSlug" value={ctx.workspace.slug} />
                <Field
                  htmlFor="workspace-confirm-name"
                  label={`Type ${ctx.workspace.name} to confirm`}
                  className="max-w-sm"
                >
                  <Input
                    id="workspace-confirm-name"
                    name="confirmName"
                    required
                    maxLength={60}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </Field>
                <div className="flex">
                  <SubmitButton color="primary-destructive" pendingLabel="Deleting...">
                    Delete workspace
                  </SubmitButton>
                </div>
              </ActionForm>
            )}
          </DangerZone>
        ) : null}
      </PageBody>
    </>
  );
}
