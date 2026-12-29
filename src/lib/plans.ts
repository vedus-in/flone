/**
 * What flone.run will charge once billing exists. Nothing reads these numbers
 * to enforce a limit or take a payment: during the beta every account is free.
 *
 * Prices are whole US dollars per organization per month.
 */
export type Plan = {
  id: 'basic' | 'team';
  name: string;
  /** People covered by `base`. */
  included: number;
  base: number;
  perPerson: number;
  /** Whether going past `included` charges for everyone or only the extra people. */
  charges: 'everyone' | 'extra';
};

export const BASIC: Plan = { id: 'basic', name: 'Basic', included: 1, base: 0, perPerson: 3, charges: 'everyone' };
export const TEAM: Plan = { id: 'team', name: 'Team', included: 5, base: 20, perPerson: 4, charges: 'extra' };

export function monthlyPrice(plan: Plan, people: number): number {
  if (people <= plan.included) return plan.base;
  return plan.charges === 'everyone'
    ? people * plan.perPerson
    : plan.base + (people - plan.included) * plan.perPerson;
}
