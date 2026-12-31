'use client';

import { useState, useTransition } from 'react';

import { IconTrash } from '@/components/icons';
import { deleteAttachment } from '../attachment-actions';

export function DeleteFile({ id, filename }: { id: string; filename: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function remove() {
    if (!window.confirm(`Delete ${filename}? This cannot be undone.`)) return;
    startTransition(async () => {
      const result = await deleteAttachment(id);
      setError(result.ok ? null : result.error);
    });
  }

  return (
    <>
      {error ? (
        <span role="alert" className="text-xs text-error-primary">
          {error}
        </span>
      ) : null}
      <button
        type="button"
        onClick={remove}
        disabled={pending}
        aria-label={`Delete ${filename}`}
        title="Delete"
        className="grid size-8 shrink-0 place-items-center rounded-md text-tertiary transition-colors outline-focus-ring hover:bg-tertiary hover:text-error-primary focus-visible:outline-2 disabled:opacity-60"
      >
        <IconTrash className="size-4" />
      </button>
    </>
  );
}
