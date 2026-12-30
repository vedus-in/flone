import { PageToolbar, ViewTab } from '@/components/page-bar';
import { orgAgentsPath, orgProjectsPath, orgSettingsPath, type OrgRef } from '@/lib/authz';

/** An organization's settings: its people, its agents, and its structure. */
export function SettingsTabs({
  org,
  active,
}: {
  org: OrgRef;
  active: 'general' | 'agents' | 'projects';
}) {
  return (
    <PageToolbar>
      <nav aria-label="Settings" className="flex items-center gap-1.5">
        <ViewTab href={orgSettingsPath(org)} active={active === 'general'}>
          General
        </ViewTab>
        <ViewTab href={orgAgentsPath(org)} active={active === 'agents'}>
          Agents
        </ViewTab>
        <ViewTab href={orgProjectsPath(org)} active={active === 'projects'}>
          Workspaces &amp; projects
        </ViewTab>
      </nav>
    </PageToolbar>
  );
}
