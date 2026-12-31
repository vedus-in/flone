import type { Metadata } from 'next';

import { PageBar, PageBody } from '@/components/page-bar';
import { Card, PageHeader, SubmitButton } from '@/components/ui';
import { loadPage, requireUser } from '@/lib/authz';
import { prisma } from '@/lib/db';
import { ActionForm } from '../action-form';
import { Storage } from './storage';
import { ThemeSelect } from './theme-select';
import { updateNotificationPreferences } from './actions';

export const metadata: Metadata = {
  title: 'Account',
};

/**
 * `/account` -- email preferences and storage.
 *
 * Its own page rather than a section of `/tokens`. That page is about MCP
 * credentials and its copy is about what a token can do; mail preferences would
 * be an unrelated second subject sharing a heading.
 *
 * A native `<input type="checkbox">`, not Untitled UI's `Toggle`: `ActionForm`
 * restores a rejected submit by writing back through `form.elements`, which
 * only reaches real form controls. A react-aria toggle keeps its own state and
 * would silently disagree with what the form actually submits -- the same
 * reason the org settings page uses a native `<select>`.
 */

const PREFERENCES = [
  {
    name: 'notifyAssigned',
    label: 'When an issue is assigned to me',
    hint: 'Sent when somebody else assigns you an issue. Assigning one to yourself never sends anything.',
  },
  {
    name: 'notifyComments',
    label: 'New comments on issues I am involved in',
    hint: 'Issues you created, are assigned to, or have already commented on.',
  },
  {
    name: 'notifyOrgMembership',
    label: 'When I am added to an organization',
    hint: 'One message when somebody adds you.',
  },
] as const;

export default async function AccountPage() {
  const session = await loadPage(() => requireUser());

  const user = await prisma.user.findUnique({
    where: { id: session.id },
    select: {
      email: true,
      notifyAssigned: true,
      notifyComments: true,
      notifyOrgMembership: true,
    },
  });

  const current = {
    notifyAssigned: user?.notifyAssigned ?? true,
    notifyComments: user?.notifyComments ?? true,
    notifyOrgMembership: user?.notifyOrgMembership ?? true,
  };

  return (
    <>
      <PageBar crumbs={[{ label: 'Account' }]} />
      <PageBody className="flex flex-col gap-8">
        <PageHeader
          title="Account"
          description={`Preferences and notification settings for ${user?.email ?? session.email}.`}
        />

        <section aria-labelledby="interface-heading">
          <Card className="flex-row flex-wrap items-center justify-between gap-4">
            <Card.Header>
              <Card.Title id="interface-heading">Interface theme</Card.Title>
              <Card.Description>Applies to this browser.</Card.Description>
            </Card.Header>
            <ThemeSelect />
          </Card>
        </section>

        <section aria-labelledby="notifications-heading">
          <Card>
            <Card.Header>
              <Card.Title id="notifications-heading">Email notifications</Card.Title>
              <Card.Description>
                Security messages, like a password change or a new access token, are always sent.
              </Card.Description>
            </Card.Header>

            <ActionForm
              action={updateNotificationPreferences}
              className="flex flex-col gap-5"
              aria-label="Email notification preferences"
            >
              <div className="flex flex-col gap-4">
                {PREFERENCES.map((preference) => (
                  <div key={preference.name} className="flex items-start gap-3">
                    <input
                      id={preference.name}
                      name={preference.name}
                      type="checkbox"
                      defaultChecked={current[preference.name]}
                      // The hint says which messages the box actually governs, so
                      // it is part of the choice rather than decoration beside it.
                      // Hand-wired because this row is not a `Field`: the label
                      // and hint sit in a column next to the box, not under it.
                      aria-describedby={`${preference.name}-hint`}
                      className="mt-0.5 size-4 shrink-0 rounded border-primary text-brand-solid outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2"
                    />
                    <div className="flex flex-col gap-0.5">
                      <label
                        htmlFor={preference.name}
                        className="text-sm font-medium text-primary"
                      >
                        {preference.label}
                      </label>
                      <p id={`${preference.name}-hint`} className="text-sm text-tertiary">
                        {preference.hint}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <SubmitButton pendingLabel="Saving...">Save preferences</SubmitButton>
              </div>
            </ActionForm>
          </Card>
        </section>

        <section aria-labelledby="storage-heading">
          <Storage userId={session.id} />
        </section>
      </PageBody>
    </>
  );
}
