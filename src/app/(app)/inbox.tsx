'use client';

/**
 * The inbox: what the viewer's agents have done, one row per issue.
 *
 * It opens over the page from the bell beside search, the way the command menu
 * does, so checking it never loses your place. The shell renders the bell twice
 * (the sidebar and the phone's drawer) and this panel once, which is why the bell
 * asks for it with an event.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Dialog, Modal, ModalOverlay } from 'react-aria-components';

import { IconBell } from '@/components/icons';
import { Assignee } from '@/components/issue-row';
import type { InboxItem } from '@/lib/inbox';
import { INBOX_CHANGED_EVENT, OPEN_INBOX_EVENT } from '@/lib/shell-events';
import { cx } from '@/lib/utils/cx';

import { markInboxRead } from './inbox-actions';

const POLL_MS = 60_000;
const LOAD_FAILED = 'Could not load your inbox.';

async function fetchInbox(items: boolean): Promise<{ unread: number; items?: InboxItem[] }> {
  const response = await fetch(items ? '/api/inbox?items' : '/api/inbox', { cache: 'no-store' });
  if (!response.ok) throw new Error(LOAD_FAILED);
  return response.json();
}

/**
 * The unread count. Starts from what the server rendered, then follows along: on
 * every page, every minute while the tab is on screen, and on coming back to it.
 */
export function useUnread(initial: number): number {
  const [unread, setUnread] = useState(initial);
  const pathname = usePathname();

  useEffect(() => setUnread(initial), [initial]);

  useEffect(() => {
    // Only the newest answer counts: one asked for before something was read
    // would put the badge back.
    let latest = 0;
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      const asked = (latest += 1);
      fetchInbox(false).then(
        (inbox) => asked === latest && setUnread(inbox.unread),
        // Offline, or signed out in another tab. The last count stays up and
        // the next tick asks again.
        () => undefined,
      );
    };
    refresh();
    const timer = window.setInterval(refresh, POLL_MS);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener(INBOX_CHANGED_EVENT, refresh);
    return () => {
      latest = -1;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener(INBOX_CHANGED_EVENT, refresh);
    };
  }, [pathname]);

  return unread;
}

export function InboxBell({ unread, onOpen }: { unread: number; onOpen: () => void }) {
  const label = unread > 0 ? `Inbox, ${unread} unread` : 'Inbox';
  return (
    <button
      type="button"
      onClick={() => {
        onOpen();
        window.dispatchEvent(new Event(OPEN_INBOX_EVENT));
      }}
      aria-label={label}
      title={`${label} (G then N)`}
      className="relative grid size-7 shrink-0 place-items-center rounded-md text-tertiary transition-colors outline-focus-ring hover:bg-secondary hover:text-primary focus-visible:outline-2"
    >
      <IconBell className="size-[15px]" />
      {unread > 0 ? (
        <span
          aria-hidden="true"
          className="absolute -end-0.5 -top-0.5 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-brand-solid px-1 text-[0.5625rem] leading-none font-semibold text-white tabular-nums"
        >
          {unread > 99 ? '99+' : unread}
        </span>
      ) : null}
    </button>
  );
}

export function InboxPanel({
  unread,
  agentsHref,
}: {
  /** All of it, not only the rows listed here. */
  unread: number;
  agentsHref: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const latest = useRef(0);

  const load = useCallback(() => {
    const asked = (latest.current += 1);
    setError(null);
    fetchInbox(true).then(
      (inbox) => asked === latest.current && setItems(inbox.items ?? []),
      () => asked === latest.current && setError(LOAD_FAILED),
    );
  }, []);

  useEffect(() => {
    const show = () => {
      setOpen(true);
      load();
    };
    window.addEventListener(OPEN_INBOX_EVENT, show);
    return () => window.removeEventListener(OPEN_INBOX_EVENT, show);
  }, [load]);

  async function markRead(id?: string) {
    const result = await markInboxRead(id);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    load();
    window.dispatchEvent(new Event(INBOX_CHANGED_EVENT));
  }

  return (
    <ModalOverlay
      isOpen={open}
      onOpenChange={setOpen}
      isDismissable
      className={({ isEntering, isExiting }) =>
        cx(
          'fixed inset-0 z-50 max-lg:bg-overlay',
          isEntering && 'duration-150 ease-out animate-in fade-in',
          isExiting && 'duration-100 ease-in animate-out fade-out',
        )
      }
    >
      <Modal className="absolute inset-x-2 top-2 overflow-hidden rounded-xl border border-secondary_alt bg-elevated shadow-2xl outline-hidden lg:inset-x-auto lg:start-3 lg:top-13 lg:w-[420px]">
        <Dialog aria-label="Inbox" className="flex max-h-[min(560px,80dvh)] flex-col outline-hidden">
          <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-secondary ps-4 pe-2">
            <h2 className="text-sm font-semibold text-primary">Inbox</h2>
            {unread > 0 ? (
              <button
                type="button"
                onClick={() => void markRead()}
                className="rounded-md px-2 py-1 text-xs font-medium text-tertiary transition-colors outline-focus-ring hover:bg-elevated_hover hover:text-primary focus-visible:outline-2"
              >
                Mark all as read
              </button>
            ) : null}
          </div>

          {error ? (
            <p role="alert" className="px-4 py-3 text-sm text-error-primary">
              {error}
            </p>
          ) : null}

          {items === null ? (
            error ? null : <p className="px-4 py-8 text-center text-sm text-tertiary">Loading…</p>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center gap-1 px-8 py-10 text-center">
              <p className="text-sm font-medium text-primary">Nothing here yet</p>
              <p className="text-sm text-tertiary">
                What your agents do shows up here.{' '}
                {agentsHref ? (
                  <Link
                    href={agentsHref}
                    onClick={() => setOpen(false)}
                    className="text-brand-secondary hover:underline"
                  >
                    Set up an agent
                  </Link>
                ) : null}
              </p>
            </div>
          ) : (
            <ul className="flex flex-col overflow-y-auto p-1.5">
              {items.map((item) => (
                <li key={item.id}>
                  <InboxRow
                    item={item}
                    onOpen={() => {
                      setOpen(false);
                      if (item.unread > 0) void markRead(item.id);
                    }}
                  />
                </li>
              ))}
            </ul>
          )}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

function InboxRow({ item, onOpen }: { item: InboxItem; onOpen: () => void }) {
  const isUnread = item.unread > 0;
  const content = (
    <>
      <span aria-hidden="true" className="mt-px flex shrink-0">
        <Assignee name={item.agent} size="md" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        {item.issueKey ? (
          <span
            className={cx(
              'truncate text-sm',
              isUnread ? 'font-medium text-primary' : 'text-secondary',
            )}
          >
            <span className="font-normal text-tertiary tabular-nums">{item.issueKey}</span>{' '}
            {item.issueTitle}
          </span>
        ) : null}
        <span
          className={cx(
            'text-sm wrap-anywhere',
            isUnread && !item.issueKey ? 'text-primary' : 'text-tertiary',
          )}
        >
          <span className="font-medium">{item.agent}</span> {item.text}
          {item.unread > 1 ? ` and ${item.unread - 1} more` : null}
        </span>
        {item.body ? (
          <span className="line-clamp-2 text-xs text-tertiary wrap-anywhere">{item.body}</span>
        ) : null}
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1.5 pt-0.5">
        <span className="text-xs text-tertiary">{item.age}</span>
        {isUnread ? (
          <span role="img" aria-label="Unread" className="size-1.5 rounded-full bg-brand-solid" />
        ) : null}
      </span>
    </>
  );

  const className =
    'flex w-full items-start gap-3 rounded-lg px-2.5 py-2 text-start no-underline transition-colors outline-focus-ring hover:bg-elevated_hover focus-visible:outline-2 focus-visible:-outline-offset-2';
  return item.href ? (
    <Link href={item.href} onClick={onOpen} className={className}>
      {content}
    </Link>
  ) : (
    <button type="button" onClick={onOpen} className={className}>
      {content}
    </button>
  );
}

/**
 * On the issue page: reading the issue is reading what was said about it, up to
 * `latestId`, the newest unread row there was when the page was rendered.
 */
export function MarkIssueRead({ latestId }: { latestId: string }) {
  useEffect(() => {
    void markInboxRead(latestId).then((result) => {
      // Refused, it stays unread and the next visit tries again. Nothing on this
      // page depends on it, so there is nothing to interrupt the reader with.
      if (result.ok) window.dispatchEvent(new Event(INBOX_CHANGED_EVENT));
    });
  }, [latestId]);
  return null;
}
