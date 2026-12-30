import { redirect } from 'next/navigation';

import { loadPage, orgIssuesPath, requireOrgBySlug } from '@/lib/authz';

/**
 * An organization opens on its issues. The workspaces that used to be listed
 * here are arranged under Settings, because that is a thing you do once.
 *
 * Membership is proven first, so an address that is not yours is the same 404
 * here as everywhere else rather than a redirect that confirms it exists.
 */
export default async function OrganizationPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const ctx = await loadPage(() => requireOrgBySlug(orgSlug));
  redirect(orgIssuesPath(ctx.org));
}
