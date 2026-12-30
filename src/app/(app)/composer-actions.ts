'use server';

import type { WorkflowStateType } from '@prisma/client';

import { requireProject, requireUser, runAction } from '@/lib/authz';
import { INVALID_INPUT } from '@/lib/action-input';
import { fail, ok, type ActionResult } from '@/lib/result';
import { defaultComposeState } from '@/lib/states';
import { cuid } from '@/lib/validation';
import { loadWorkspace } from '@/lib/workspace';

/** Everything one project offers a new issue. */
export type ComposerOptions = {
  states: Array<{ id: string; name: string; type: WorkflowStateType; color: string }>;
  defaultStateId: string;
  boards: Array<{ id: string; name: string; color: string }>;
  cycles: Array<{ id: string; number: number; name: string | null }>;
  labels: Array<{ id: string; name: string; color: string }>;
  members: Array<{ id: string; name: string }>;
};

/**
 * What the composer's pickers show for a project, read when it is picked rather
 * than sent with every page: the composer opens over any page, on any project.
 */
export async function loadComposerOptions(
  projectId: string,
): Promise<{ options: ComposerOptions | null; error: string | null }> {
  const loaded: { options: ComposerOptions | null } = { options: null };

  const result: ActionResult = await runAction(async () => {
    await requireUser();

    const parsed = cuid.safeParse(projectId);
    if (!parsed.success) return fail(INVALID_INPUT);

    const ctx = await requireProject(parsed.data);
    const { states, boards, cycles, labels, members } = await loadWorkspace(ctx);
    loaded.options = {
      states: states.map(({ id, name, type, color }) => ({ id, name, type, color })),
      defaultStateId: defaultComposeState(states)?.id ?? '',
      boards,
      cycles: cycles.map(({ id, number, name }) => ({ id, number, name })),
      labels,
      members,
    };
    return ok();
  });

  return { options: loaded.options, error: result.ok ? null : result.error };
}
