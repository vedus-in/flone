'use client';

import { useState, type CSSProperties } from 'react';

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
            className={`lp-mono relative grid h-11 cursor-pointer place-items-center transition-colors not-last:border-r not-last:border-(--lp-line) has-focus-visible:outline-2 has-focus-visible:-outline-offset-4 has-focus-visible:outline-(--lp-mute) ${
              index === role ? 'bg-(--lp-text) text-(--lp-card)' : 'text-(--lp-mute) hover:text-(--lp-text)'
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
        {CHECKS.map(([tool, least], index) => (
          <li key={tool} className="flex min-h-12 grow items-center gap-2.5 px-5 xl:gap-4 not-last:border-b not-last:border-(--lp-hair)">
            <span className={`grow truncate transition-colors ${role >= least ? '' : 'text-(--lp-mute)'}`}>{tool}</span>
            <span className="text-(--lp-mute)">{role >= least ? 'pass' : 'refused'}</span>
            <svg
              viewBox="0 0 20 20"
              aria-hidden="true"
              fill="none"
              strokeWidth="2.25"
              strokeLinecap="round"
              strokeLinejoin="round"
              data-on={role >= least ? '' : undefined}
              className="lp-tick"
              style={{ '--delay': `${index * 45}ms` } as CSSProperties}
            >
              <circle cx="10" cy="10" r="10" />
              <path d={role >= least ? 'M5.8 10.4l2.9 2.9 5.5-6' : 'M6.5 10h7'} />
            </svg>
          </li>
        ))}
      </ul>
    </div>
  );
}
