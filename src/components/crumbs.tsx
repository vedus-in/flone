import { projectPath, type OrgRef, type ProjectRef } from '@/lib/authz';

import { ProjectGlyph, type Crumb } from './page-bar';

/**
 * The crumb every page under a project starts with. Built from the path helpers
 * in `@/lib/authz`, so this module is server-only by inheritance -- pages call
 * it, client components never do.
 */

export function projectCrumb(org: OrgRef, project: ProjectRef): Crumb {
  return {
    label: project.name,
    href: projectPath(org, project),
    icon: <ProjectGlyph projectKey={project.key} />,
  };
}
