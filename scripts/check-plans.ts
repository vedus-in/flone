/**
 * Asserts the published prices, at the sizes where the rule changes. The two
 * plans count people differently -- Basic charges everyone from the second
 * person, Team only the people past the fifth -- and swapping them still
 * produces plausible numbers on the pricing page.
 */
import assert from 'node:assert/strict';

import { BASIC, TEAM, monthlyPrice } from '../src/lib/plans.ts';

const EXPECTED: Array<[people: number, basic: number, team: number]> = [
  [1, 0, 20],
  [2, 6, 20],
  [5, 15, 20],
  [6, 18, 24],
  [10, 30, 40],
];

for (const [people, basic, team] of EXPECTED) {
  assert.equal(monthlyPrice(BASIC, people), basic, `Basic for ${people}`);
  assert.equal(monthlyPrice(TEAM, people), team, `Team for ${people}`);
}

console.log(`check-plans: ${EXPECTED.length * 2} prices ok`);
