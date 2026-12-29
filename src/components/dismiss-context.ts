'use client';

import { createContext } from 'react';

/**
 * How a form closes the thing it was opened in.
 *
 * A page passes server-rendered forms into dialogs and menus as `children`, so
 * neither can hand the form a callback. The surface provides this instead, and
 * an `ActionForm` with `dismissOnSuccess` calls it once its action succeeds.
 */
export const DismissContext = createContext<(() => void) | null>(null);
