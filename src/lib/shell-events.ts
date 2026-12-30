import type { Priority, WorkflowStateType } from '@prisma/client';

/**
 * Window events the app shell and the pages use to reach each other.
 *
 * The shell is one client component and every page is a separate tree under
 * it, so the few cross-cutting gestures -- open the drawer, open the command
 * menu, start a new issue -- travel as DOM events rather than through a context
 * every page would have to be wrapped in.
 */

export const OPEN_NAV_EVENT = 'flone:open-nav';
export const OPEN_COMMAND_MENU_EVENT = 'flone:open-command-menu';
export const OPEN_INBOX_EVENT = 'flone:open-inbox';
/** Something was read, so the unread count is out of date. */
export const INBOX_CHANGED_EVENT = 'flone:inbox-changed';
/** Handled by the shell's one `IssueComposer`, on every page. */
export const COMPOSE_EVENT = 'flone:compose';

/** What a new issue starts out as. Anything left out gets the usual default. */
export type ComposeDetail = {
  projectId?: string;
  /** One of the project's own states... */
  stateId?: string;
  /** ...or, from a view that spans projects, whichever of its states fits. */
  stateType?: WorkflowStateType;
  priority?: Priority;
  assigneeId?: string;
  boardId?: string;
  cycleId?: string;
  /** Put it on the author's own Focus list as well. */
  focus?: boolean;
};

/**
 * What the page on screen would file a new issue as: this board, this cycle,
 * this filter. A page registers it, so `C` and the sidebar's button start in the
 * same place the page's own "New issue" does.
 */
let pageDefaults: ComposeDetail = {};

export function setComposeDefaults(defaults: ComposeDetail): () => void {
  pageDefaults = defaults;
  return () => {
    // A page that has already been replaced must not clear its successor's.
    if (pageDefaults === defaults) pageDefaults = {};
  };
}

/** Opens the composer, on the page's defaults with `detail` laid over them. */
export function requestCompose(detail: ComposeDetail = {}): void {
  const elsewhere = detail.projectId !== undefined && detail.projectId !== pageDefaults.projectId;
  window.dispatchEvent(
    new CustomEvent<ComposeDetail>(COMPOSE_EVENT, {
      // A state, a board or a cycle belongs to one project, so those do not
      // survive being asked for a different one. The rest still applies.
      detail: {
        ...pageDefaults,
        ...(elsewhere ? { stateId: undefined, boardId: undefined, cycleId: undefined } : {}),
        ...detail,
      },
    }),
  );
}
