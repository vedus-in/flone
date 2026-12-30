'use client';

/**
 * Create a token, then hand over snippets that already contain it.
 *
 * The create form and the snippets share one `useActionState`, which is the
 * whole reason this is a single client component rather than `ActionForm` plus
 * server-rendered `<pre>`s: the raw token exists for exactly one render, and the
 * snippets have to be able to read it. Nothing is stored -- reload the page and
 * the placeholder is back, same as before.
 */

import { useActionState } from 'react';

import { CopyBlock } from '@/components/copy-block';
import { SubmitButton } from '@/components/submit-button';
import type { ActionResult } from '@/lib/result';

import { createMcpToken } from './actions';

const PLACEHOLDER = '<your-token>';

/**
 * `Card` is copied here as a class string rather than imported: `@/components/ui`
 * re-exports react-markdown and every other primitive, and importing it from a
 * client module drags all of that into this bundle. Same reasoning as the
 * hand-rolled banners in `../action-form.tsx`.
 */
const CARD = 'flex flex-col gap-4 rounded-lg border border-secondary bg-secondary_subtle p-5';

const CARD_TITLE = 'text-sm font-medium text-primary';

export function McpSetup({ endpoint }: { endpoint: string }) {
  const [result, formAction] = useActionState<ActionResult | null, FormData>(
    createMcpToken,
    null,
  );
  const token = result?.ok ? result.message : undefined;
  const secret = token ?? PLACEHOLDER;

  // One line, no backslash continuation: `\` is not a line continuation in
  // PowerShell or cmd, so the wrapped form only ever worked in a POSIX shell.
  const command = `claude mcp add --transport http flone ${endpoint} --header "Authorization: Bearer ${secret}"`;

  const config = `{
  "mcpServers": {
    "flone": {
      "type": "http",
      "url": "${endpoint}",
      "headers": { "Authorization": "Bearer ${secret}" }
    }
  }
}`;

  return (
    <>
      <section aria-labelledby="create-heading">
        <div className={CARD}>
          <div className="flex flex-col gap-1">
            <h2 id="create-heading" className={CARD_TITLE}>
              Create a token
            </h2>
            <p className="text-sm text-tertiary">
              A token has the same access as signing in: every organization you belong to, and
              everything you can do there. It is shown once, right here, and never again.
            </p>
          </div>

          <form action={formAction} aria-label="Create an MCP token">
            <SubmitButton pendingLabel="Creating...">
              {token ? 'Create another token' : 'Create token'}
            </SubmitButton>
          </form>

          {result && !result.ok ? (
            <p
              role="alert"
              className="rounded-md bg-error-primary px-3 py-2 text-sm text-error-primary"
            >
              {result.error}
            </p>
          ) : null}

          {token ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium text-primary">
                Copy your token now. It is gone when you leave this page.
              </p>
              <CopyBlock title="Your token" text={token} label="your token" wrap />
              <p className="text-xs text-tertiary">
                Both snippets below already have it filled in, so you can also copy one of those.
              </p>
            </div>
          ) : null}

          <p className="max-w-prose text-xs text-tertiary">
            It expires 30 days after its last use, and stays alive as long as it keeps being
            used. Revoke it below at any time.
          </p>
        </div>
      </section>

      <section aria-labelledby="connect-heading">
        <div className={CARD}>
          <div className="flex flex-col gap-1">
            <h2 id="connect-heading" className={CARD_TITLE}>
              Connect a client
            </h2>
            <p className="text-sm text-tertiary">
              {token
                ? 'Your token is already in both of these.'
                : 'Create a token above first, and it is filled in here for you.'}
            </p>
          </div>
          <CopyBlock
            title="Claude Code, in a terminal"
            text={command}
            label="the Claude Code command"
            wrap
          />
          <CopyBlock title="Any client with a config file" text={config} label="the config snippet" />
          <p className="max-w-prose text-xs text-tertiary">
            What it does is signed with your name. To sign it with a name of its own, create an
            agent in your organization&rsquo;s settings, under Agents.
          </p>
        </div>
      </section>
    </>
  );
}

export default McpSetup;
