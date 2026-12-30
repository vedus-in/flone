import { redirect } from 'next/navigation';

import { loadPage, orgIssuesPath, requireOrgBySlug } from '@/lib/authz';

/** Daily Challenges became the Focus tab. Kept so old bookmarks still land there. */
export default async function ChallengesPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const ctx = await loadPage(() => requireOrgBySlug(orgSlug));
  redirect(`${orgIssuesPath(ctx.org)}?tab=focus`);
}
