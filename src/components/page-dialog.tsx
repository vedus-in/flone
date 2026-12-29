'use client';

import { useCallback, useContext, useEffect, useId, useState, type ReactNode } from 'react';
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
 * The URL asks for it because three unrelated places open the same dialog -- the
 * page bar, an empty state, and the sidebar on another page -- and a link is the
 * one thing all three can already use.
 *
 * It only ASKS. The dialog takes the name back out of the URL as it opens: most
 * of these forms end in a redirect, and Back from there would otherwise land on
 * an entry that opens the form again, empty.
 *
 * `history.replaceState` rather than the router, because Next mirrors it into
 * `useSearchParams` without a trip to the server.
 */

const PARAM = 'dialog';

function setDialog(name: string | null) {
  const url = new URL(window.location.href);
  if (name) url.searchParams.set(PARAM, name);
  else url.searchParams.delete(PARAM);
  window.history.replaceState(null, '', url);
}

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
  const requested = useSearchParams().get(PARAM) === name;
  const [isOpen, setIsOpen] = useState(false);
  const close = useCallback(() => setIsOpen(false), []);

  useEffect(() => {
    if (!requested) return;
    setIsOpen(true);
    setDialog(null);
  }, [requested]);

  return (
    <ModalOverlay isOpen={isOpen} onOpenChange={setIsOpen}>
      <Modal className={cx('w-full sm:max-w-lg', className)}>
        <Dialog aria-labelledby={headingId} className="flex flex-col gap-5 rounded-[inherit] p-5">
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
  // Set when the button is inside a menu, which has to get out of the way.
  const dismissMenu = useContext(DismissContext);
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={() => {
        dismissMenu?.();
        setDialog(name);
      }}
      className={className}
    >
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
 *
 * It sticks to the bottom edge, so a form taller than the window still shows how
 * to finish it; the negative offsets cancel the dialog's own padding.
 * `order-last` keeps it under the error `ActionForm` appends after its children.
 */
export function DialogActions({ children }: { children: ReactNode }) {
  const dismiss = useContext(DismissContext);
  return (
    <div className="sticky -bottom-5 z-10 order-last -mx-5 -mb-5 flex flex-wrap items-center justify-end gap-2 border-t border-secondary_alt bg-elevated px-5 py-3">
      <Button color="tertiary" size="md" onPress={() => dismiss?.()}>
        Cancel
      </Button>
      {children}
    </div>
  );
}
