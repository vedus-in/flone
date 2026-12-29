'use client';

import { useState } from 'react';
import { Chip } from './parts';

const ROLES = ['Member', 'Admin', 'Owner'] as const;

/* The least a person has to be for each tool: the rule its description in
   `src/lib/mcp.ts` states and its handler enforces. */
const CHECKS: Array<[tool: string, least: number]> = [
  ['move_ticket', 0],
  ['create_comment', 0],
  ['create_document', 0],
  ['create_board', 1],
  ['add_member', 1],
  ['delete_project', 1],
  ['delete_organization', 2],
];

/** Which calls go through for a token, by the role of the person who made it. */
export function Access() {
  const [role, setRole] = useState(0);

  return (
    <div className="flex h-full flex-col">
      <div role="radiogroup" aria-label="Role of the token’s owner" className="grid grid-cols-3 border-b border-(--lp-line)">
        {ROLES.map((name, index) => (
          <label
            key={name}
            className={`lp-mono relative grid h-11 cursor-pointer place-items-center transition-colors not-last:border-r not-last:border-(--lp-line) has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-(--lp-now) ${
              index === role ? 'bg-white text-(--lp-ink)' : 'text-(--lp-mute) hover:text-white'
            }`}
          >
            <input
              type="radio"
              name="landing-role"
              value={name}
              checked={index === role}
              onChange={() => setRole(index)}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
            {name}
          </label>
        ))}
      </div>
      <ul className="lp-mono flex grow flex-col">
        {CHECKS.map(([tool, least]) => (
          <li key={tool} className="flex min-h-11 grow items-center justify-between gap-4 px-5 not-last:border-b not-last:border-white/6">
            <span className={`truncate transition-colors ${role >= least ? 'text-white' : 'text-(--lp-mute)'}`}>{tool}</span>
            <Chip status={role >= least ? 'good' : 'plain'}>{role >= least ? 'pass' : 'refused'}</Chip>
          </li>
        ))}
      </ul>
    </div>
  );
}
