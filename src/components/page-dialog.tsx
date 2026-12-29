'use client';

import { useContext, useId, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { X as CloseIcon } from '@untitledui/icons';
import { Button as AriaButton } from 'react-aria-components';

import { Dialog, Modal, ModalOverlay } from '@/components/application/modals/modal';
import { Button } from '@/components/base/buttons/button';
import { DismissContext } from '@/components/dismiss-context';
import { cx } from '@/lib/utils/cx';

/**
 * A form in a dialog, opened by name through the URL: `?dialog=new-project`.
 *
 * The URL holds the state because three unrelated places open the same dialog
 * -- the page bar, an empty state, and the sidebar on another page -- and a
 * link is the one thing all three can already use. It also means a reload or a
 * shared link lands on the open form.
 *
 * Opening from the page itself writes the URL with `history.replaceState`,
 * which Next mirrors into `useSearchParams` without a trip to the server.
 */

const PARAM = 'dialog';

function setDialog(name: string | null) {
  const url = new URL(window.location.href);
  if (name) url.searchParams.set(PARAM, name);
  else url.searchParams.delete(PARAM);
  window.history.replaceState(null, '', url);
}

const close = () => setDialog(null);

export function PageDialog({
  name,
  title,
  description,
  className,
  children,
}: {
  name: string;
  title: ReactNode;
  description?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const headingId = useId();
  const isOpen = useSearchParams().get(PARAM) === name;

  return (
    <ModalOverlay isOpen={isOpen} onOpenChange={close}>
      <Modal className={cx('w-full sm:max-w-lg', className)}>
        <Dialog aria-labelledby={headingId} className="flex flex-col gap-5 p-5">
          <header className="flex flex-col gap-1 pe-8">
            <h2 id={headingId} className="text-md font-semibold text-primary">
              {title}
            </h2>
            {description ? (
              <p className="text-sm text-pretty text-tertiary">{description}</p>
            ) : null}
          </header>
          <AriaButton
            aria-label="Close"
            onPress={close}
            className="absolute end-3 top-3 grid size-8 cursor-pointer place-items-center rounded-md text-tertiary outline-focus-ring transition-colors hover:bg-tertiary hover:text-primary focus-visible:outline-2"
          >
            <CloseIcon className="size-4" />
          </AriaButton>
          <DismissContext.Provider value={close}>{children}</DismissContext.Provider>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

/** Opens the `PageDialog` of that name. Styled by the caller. */
export function DialogTriggerButton({
  name,
  className,
  children,
}: {
  name: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button type="button" aria-haspopup="dialog" onClick={() => setDialog(name)} className={className}>
      {children}
    </button>
  );
}

/** The same trigger as a solid button, for an empty state. */
export function DialogTriggerSolid({ name, children }: { name: string; children: ReactNode }) {
  return (
    <Button size="sm" onPress={() => setDialog(name)}>
      {children}
    </Button>
  );
}

/**
 * The row of buttons a dialog form ends with: Cancel, then the submit.
 * `order-last` keeps it under the error `ActionForm` appends after its children.
 */
export function DialogActions({ children }: { children: ReactNode }) {
  const dismiss = useContext(DismissContext);
  return (
    <div className="order-last flex flex-wrap items-center justify-end gap-2">
      <Button color="tertiary" size="md" onPress={() => dismiss?.()}>
        Cancel
      </Button>
      {children}
    </div>
  );
}
