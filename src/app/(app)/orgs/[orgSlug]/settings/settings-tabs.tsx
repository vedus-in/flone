import { PageToolbar, ViewTab } from '@/components/page-bar';
import { orgProjectsPath, orgSettingsPath, type OrgRef } from '@/lib/authz';

/** The two halves of an organization's settings: its people, and its structure. */
export function SettingsTabs({ org, active }: { org: OrgRef; active: 'general' | 'projects' }) {
  return (
    <PageToolbar>
      <nav aria-label="Settings" className="flex items-center gap-1.5">
        <ViewTab href={orgSettingsPath(org)} active={active === 'general'}>
          General
        </ViewTab>
        <ViewTab href={orgProjectsPath(org)} active={active === 'projects'}>
          Workspaces &amp; projects
        </ViewTab>
      </nav>
    </PageToolbar>
  );
}
