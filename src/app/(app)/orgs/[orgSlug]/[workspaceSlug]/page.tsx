import { notFound, permanentRedirect, redirect } from 'next/navigation';

import {
  findProjectByKeyInOrg,
  findWorkspaceBySlug,
  loadPage,
  orgProjectsPath,
  projectPath,
} from '@/lib/authz';

/**
 * A workspace has no page of its own: it is a heading in the sidebar and a
 * section of Settings, which is where this address leads.
 */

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

  redirect(`${orgProjectsPath(ctx.org)}#${encodeURIComponent(ctx.workspace.slug)}`);
}
