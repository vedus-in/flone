import type { CSSProperties } from 'react';
import Link from 'next/link';
import { Check } from '@untitledui/icons';
import { BASIC, TEAM, monthlyPrice, type Plan } from '@/lib/plans';
import { InView } from './landing-motion';

const EXAMPLE_SIZES = [2, 5, 10];

/** Both cards' bars share one scale, so they can be read against each other. */
const HIGHEST = Math.max(
  ...[BASIC, TEAM].flatMap((plan) => EXAMPLE_SIZES.map((people) => monthlyPrice(plan, people))),
);

function PlanCard({
  plan,
  price,
  unit,
  detail,
  features,
}: {
  plan: Plan;
  price: string;
  unit: string;
  detail: string;
  features: string[];
}) {
  return (
    <article
      aria-labelledby={`plan-${plan.id}`}
      className="flex h-full flex-col px-6 py-8 md:p-8"
    >
      <h3 id={`plan-${plan.id}`} className="text-md font-semibold text-primary">
        {plan.name}
      </h3>
      <p className="mt-5 flex flex-wrap items-baseline gap-x-2">
        <span className="lp-display text-display-lg text-primary tabular-nums">{price}</span>
        <span className="text-sm text-tertiary">{unit}</span>
      </p>
      {/* Two lines tall on a tablet, where one plan's wraps and the other's does
          not, so the rules under them stay level. */}
      <p className="mt-2 text-sm text-pretty text-tertiary md:max-lg:min-h-10">{detail}</p>

      <ul className="mt-6 flex flex-col gap-2.5 border-t border-white/8 pt-6 text-sm text-secondary">
        {features.map((feature) => (
          <li key={feature} className="flex items-start gap-2.5">
            <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-tertiary" />
            {feature}
          </li>
        ))}
      </ul>

      <InView as="scene" className="mt-auto pt-6">
        <dl className="flex flex-col gap-3 border-t border-white/8 pt-6 text-sm tabular-nums">
          {EXAMPLE_SIZES.map((people, index) => (
            <div key={people} className="grid grid-cols-[5rem_1fr_4rem] items-center gap-3">
              <dt className="text-tertiary">{people} people</dt>
              <dd className="col-start-3 row-start-1 text-right font-medium text-primary">
                ${monthlyPrice(plan, people)}/mo
              </dd>
              <dd aria-hidden="true" className="col-start-2 row-start-1 h-1 rounded-full bg-white/8">
                <span
                  className="lp-grow block h-full origin-left rounded-full bg-fg-tertiary"
                  style={
                    {
                      width: `${(monthlyPrice(plan, people) / HIGHEST) * 100}%`,
                      '--at': `${200 + index * 120}ms`,
                    } as CSSProperties
                  }
                />
              </dd>
            </div>
          ))}
        </dl>
      </InView>

      <Link
        href="/register"
        aria-label={`Join the beta, ${plan.name} plan`}
        className="mt-8 flex h-10 items-center justify-center rounded-full bg-neutral-200 text-[15px] font-medium text-neutral-950 transition-[background-color,scale] hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring active:scale-[0.98]"
      >
        Join the beta
      </Link>
    </article>
  );
}

/** The two plans on flone.run. Render it only when `isHosted()`. */
export function PricingPlans() {
  return (
    <div>
      <div className="grid divide-y divide-white/8 overflow-hidden border-y border-white/8 md:grid-cols-2 md:divide-x md:divide-y-0 md:rounded-lg md:border-x">
        <PlanCard
          plan={BASIC}
          price="Free"
          unit="for one person"
          detail={`With two or more people, $${BASIC.perPerson} per person a month.`}
          features={['Boards, issues and cycles', 'Reminders and recurring issues', 'MCP server for your agents']}
        />
        <PlanCard
          plan={TEAM}
          price={`$${TEAM.base}`}
          unit={`a month for ${TEAM.included} people`}
          detail={`Each additional person is $${TEAM.perPerson} a month.`}
          features={['Everything in Basic', 'Priority support']}
        />
      </div>
      <div className="mt-6 grid gap-3 px-6 text-sm text-pretty text-tertiary md:grid-cols-2 md:gap-16 md:px-8">
        <p>Agents work through a person’s token, so they do not count as extra people.</p>
        <p>Flone is in beta, so both plans are free for now. You do not need a card to sign up.</p>
      </div>
    </div>
  );
}
