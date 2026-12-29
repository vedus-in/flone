import { headers } from 'next/headers';

import { loadPage, requireUser } from '@/lib/authz';
import { prisma } from '@/lib/db';
import { PageBar, PageBody } from '@/components/page-bar';
import { SettingsRow } from '@/components/settings-ui';
import { Badge, Card, PageHeader, SubmitButton } from '@/components/ui';
import { ActionForm } from '../action-form';
import { McpSetup } from './mcp-setup';
import { revokeSession } from './actions';

/**
 * MCP access: mint a token, see what is live, revoke anything.
 *
 * The token is a session token, so this page doubles as the account's session
 * list: a browser sign-in and an MCP client are the same kind of credential and
 * are revoked the same way.
 */

const STAMP = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'UTC',
  timeZoneName: 'short',
});

export default async function TokensPage() {
  const user = await loadPage(() => requireUser());

  const sessions = await prisma.session.findMany({
    where: { userId: user.id, expiresAt: { gt: new Date() } },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    select: { id: true, createdAt: true, expiresAt: true },
  });

  // Display only: echoed into the config snippet below so it can be copied
  // verbatim. Nothing is decided from it.
  const requestHeaders = await headers();
  const host = requestHeaders.get('host') ?? 'localhost:3000';
  const proto =
    requestHeaders.get('x-forwarded-proto') ??
    (process.env.NODE_ENV === 'production' ? 'https' : 'http');
  const endpoint = `${proto}://${host}/api/mcp`;

  return (
    <>
      <PageBar crumbs={[{ label: 'MCP access' }]} />
      <PageBody className="flex flex-col gap-8">
        <PageHeader
          title="MCP access"
          description="Let an AI assistant read and update your issues through the Model Context Protocol."
        />

        <McpSetup endpoint={endpoint} />

        <section aria-labelledby="sessions-heading">
          <Card>
            <Card.Header>
              <Card.Title id="sessions-heading">Active sessions and tokens</Card.Title>
              <Card.Description>
                A token looks the same as a browser sign-in here. Revoke anything you do not
                recognise. The newest is first.
              </Card.Description>
            </Card.Header>

            <ul className="flex flex-col gap-2">
              {sessions.map((session) => {
                const isCurrent = session.id === user.sessionId;
                const created = STAMP.format(session.createdAt);
                return (
                  <li key={session.id}>
                    <SettingsRow className="flex-nowrap justify-between gap-3">
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="flex flex-wrap items-center gap-2 text-sm text-primary tabular-nums">
                          Created {created}
                          {isCurrent ? <Badge tone="accent">This browser</Badge> : null}
                        </span>
                        <span className="text-xs text-tertiary tabular-nums">
                          Expires {STAMP.format(session.expiresAt)}
                        </span>
                      </div>
                      <ActionForm
                        action={revokeSession}
                        className="flex shrink-0"
                        aria-label={`Revoke the session created ${created}`}
                      >
                        <input type="hidden" name="sessionId" value={session.id} />
                        <SubmitButton
                          color="secondary-destructive"
                          size="sm"
                          pendingLabel="Revoking..."
                        >
                          {isCurrent ? 'Sign out' : 'Revoke'}
                        </SubmitButton>
                      </ActionForm>
                    </SettingsRow>
                  </li>
                );
              })}
            </ul>
          </Card>
        </section>
      </PageBody>
    </>
  );
}
