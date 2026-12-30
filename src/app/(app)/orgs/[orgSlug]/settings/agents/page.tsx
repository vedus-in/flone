import { Role } from '@prisma/client';
import { Plus } from '@untitledui/icons';
import Link from 'next/link';

import { CopyBlock } from '@/components/copy-block';
import { IconChevronRight, IconSettings } from '@/components/icons';
import { Assignee } from '@/components/issue-row';
import { PageBar, PageBody } from '@/components/page-bar';
import {
  MENU_DANGER_CLASS,
  MenuNote,
  NEW_ROW_CLASS,
  ROW_INPUT_CLASS,
  RowMenu,
  SettingsSelect,
} from '@/components/settings-ui';
import { Badge, Card, Label, SubmitButton } from '@/components/ui';
import { agentInstructions } from '@/lib/agent-text';
import { atLeast, loadPage, requireOrgBySlug } from '@/lib/authz';
import { prisma } from '@/lib/db';
import { ROLE_LABEL } from '@/lib/model';
import { cx } from '@/lib/utils/cx';

import { ActionForm } from '../../../../action-form';
import { changeMemberRole, removeMember } from '../actions';
import { SettingsTabs } from '../settings-tabs';
import { createAgent } from './actions';

const ROLES = [Role.MEMBER, Role.ADMIN];

export default async function AgentsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const ctx = await loadPage(() => requireOrgBySlug(orgSlug));
  const canManage = atLeast(ctx.role, Role.ADMIN);

  const agents = await prisma.membership.findMany({
    where: {
      organizationId: ctx.org.id,
      organization: { memberships: { some: { userId: ctx.user.id } } },
      user: { agentId: { not: null } },
    },
    orderBy: [{ user: { name: 'asc' } }, { id: 'asc' }],
    select: {
      id: true,
      role: true,
      user: {
        select: {
          name: true,
          agentId: true,
          agentOwnerId: true,
          agentOwner: { select: { name: true } },
        },
      },
    },
  });

  return (
    <>
      <PageBar
        crumbs={[
          { label: 'Settings', icon: <IconSettings className="size-3.5 text-tertiary" /> },
        ]}
      />
      <SettingsTabs org={ctx.org} active="agents" />
      <PageBody className="flex flex-col gap-8">
        <Card aria-labelledby="agents-heading">
          <Card.Header>
            <Card.Title id="agents-heading">Agents</Card.Title>
            <Card.Description>
              Give each project or codebase its own agent. What it does in Flone is signed with its
              name instead of yours, and shows up in your inbox.
            </Card.Description>
          </Card.Header>

          <div className="flex flex-col gap-2">
            {agents.map(({ id, role, user }) => {
              const isMine = user.agentOwnerId === ctx.user.id;
              const roleFieldId = `role-${id}`;
              return (
                <div
                  key={id}
                  id={user.agentId ?? undefined}
                  className="flex flex-col rounded-lg border border-secondary bg-secondary_subtle"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 sm:flex-nowrap">
                    <div className="flex min-w-0 items-center gap-3">
                      <Assignee name={user.name} size="md" />
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate text-sm font-medium text-primary">
                          {user.name}
                        </span>
                        <span className="truncate text-xs text-tertiary">
                          {isMine ? (
                            <code>{user.agentId}</code>
                          ) : (
                            `Works for ${user.agentOwner?.name ?? 'nobody'}`
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2 max-sm:w-full max-sm:justify-between max-sm:ps-9">
                      {canManage ? (
                        <>
                          <ActionForm
                            action={changeMemberRole}
                            autosave
                            className="flex flex-col gap-2"
                            aria-label={`Change role for ${user.name}`}
                          >
                            <input type="hidden" name="orgSlug" value={ctx.org.slug} />
                            <input type="hidden" name="membershipId" value={id} />
                            <Label htmlFor={roleFieldId} className="visually-hidden">
                              Role for {user.name}
                            </Label>
                            <SettingsSelect
                              id={roleFieldId}
                              name="role"
                              defaultValue={role}
                              className="w-32"
                            >
                              {ROLES.map((option) => (
                                <option key={option} value={option}>
                                  {ROLE_LABEL[option]}
                                </option>
                              ))}
                            </SettingsSelect>
                          </ActionForm>
                          <RowMenu label={`More actions for ${user.name}`}>
                            <MenuNote>
                              {user.name} stops working straight away. The issues and comments it
                              wrote stay, under its name.
                            </MenuNote>
                            <ActionForm
                              action={removeMember}
                              className="flex flex-col gap-2"
                              aria-label={`Remove ${user.name}`}
                            >
                              <input type="hidden" name="orgSlug" value={ctx.org.slug} />
                              <input type="hidden" name="membershipId" value={id} />
                              <button type="submit" className={MENU_DANGER_CLASS}>
                                Remove agent
                              </button>
                            </ActionForm>
                          </RowMenu>
                        </>
                      ) : (
                        <Badge>{ROLE_LABEL[role]}</Badge>
                      )}
                    </div>
                  </div>

                  {isMine && user.agentId ? (
                    <details className="group border-t border-secondary" open={agents.length === 1}>
                      <summary className="flex cursor-pointer list-none items-center gap-1 rounded-b-lg px-3 py-2 text-xs font-medium text-secondary outline-focus-ring hover:text-primary focus-visible:outline-2">
                        <IconChevronRight className="size-3 transition-transform duration-100 group-open:rotate-90" />
                        Put {user.name} to work
                      </summary>
                      <div className="flex flex-col gap-3 px-3 pb-3">
                        <CopyBlock
                          title="Paste into the project’s CLAUDE.md or AGENTS.md"
                          label={`the instructions for ${user.name}`}
                          text={agentInstructions({
                            name: user.name,
                            agentId: user.agentId,
                            ownerName: ctx.user.name,
                          })}
                          wrap
                        />
                        <CopyBlock
                          title="Or add this header, if the connection is only used there"
                          label={`the header for ${user.name}`}
                          text={`X-Flone-Agent: ${user.agentId}`}
                          wrap
                        />
                      </div>
                    </details>
                  ) : null}
                </div>
              );
            })}

            {canManage ? (
              <ActionForm
                action={createAgent}
                className={NEW_ROW_CLASS}
                resetOnSuccess
                aria-label="Create an agent"
              >
                <input type="hidden" name="orgSlug" value={ctx.org.slug} />
                <span
                  aria-hidden="true"
                  className="me-1 grid size-6 shrink-0 place-items-center rounded-full border border-dashed border-secondary text-tertiary"
                >
                  <Plus className="size-3.5" />
                </span>
                <Label htmlFor="agent-name" className="visually-hidden">
                  Name
                </Label>
                <input
                  id="agent-name"
                  name="name"
                  required
                  maxLength={40}
                  autoComplete="off"
                  placeholder="Name, like the project it works on"
                  className={cx(ROW_INPUT_CLASS, 'min-w-48 flex-1')}
                />
                <Label htmlFor="agent-role" className="visually-hidden">
                  Role
                </Label>
                <SettingsSelect
                  id="agent-role"
                  name="role"
                  defaultValue={Role.MEMBER}
                  className="w-32 max-sm:ms-9"
                >
                  {ROLES.map((option) => (
                    <option key={option} value={option}>
                      {ROLE_LABEL[option]}
                    </option>
                  ))}
                </SettingsSelect>
                <SubmitButton pendingLabel="Creating...">Create agent</SubmitButton>
              </ActionForm>
            ) : agents.length === 0 ? (
              <p className="text-sm text-tertiary">
                No agents yet. An admin or owner can create one.
              </p>
            ) : null}
          </div>

          <Card.Description className="text-xs">
            A member works on issues, comments and documents. An admin also manages projects,
            boards, labels and members. An agent sees the projects its owner sees, and works through
            its owner’s{' '}
            <Link href="/tokens" className="text-brand-secondary hover:underline">
              MCP token
            </Link>
            , so its ID is safe to keep in a repository.
          </Card.Description>
        </Card>
      </PageBody>
    </>
  );
}
