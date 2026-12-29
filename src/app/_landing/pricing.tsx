import type { CSSProperties } from 'react';
import Link from 'next/link';
import { BASIC, TEAM, monthlyPrice, type Plan } from '@/lib/plans';
import { InView } from './motion';
import { Arrow, Dot } from './parts';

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
    <article aria-labelledby={`plan-${plan.id}`} className="flex h-full flex-col">
      <div className="p-5 lg:p-6">
        <h3 id={`plan-${plan.id}`} className="lp-title">
          {plan.name}
        </h3>
        <p className="mt-6 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          <span className="lp-figure">{price}</span>
          <span className="lp-mono text-(--lp-mute)">{unit}</span>
        </p>
        <p className="mt-4 text-base leading-6 text-pretty text-(--lp-mute)">{detail}</p>
        <ul className="mt-6 flex flex-col gap-2 text-base leading-6">
          {features.map((feature) => (
            <li key={feature} className="flex items-center gap-3">
              <Dot status="good" />
              {feature}
            </li>
          ))}
        </ul>
      </div>

      <InView as="scene" className="mt-auto">
        <dl className="lp-mono border-t border-(--lp-line)">
          {EXAMPLE_SIZES.map((people, index) => (
            <div
              key={people}
              className="grid h-13 grid-cols-[5.5rem_minmax(0,1fr)_4.5rem] items-center gap-4 border-b border-white/6 px-5 lg:px-6"
            >
              <dt className="text-(--lp-mute)">{people} people</dt>
              <dd className="col-start-3 row-start-1 text-right">${monthlyPrice(plan, people)}/mo</dd>
              <dd aria-hidden="true" className="lp-track col-start-2 row-start-1">
                <span
                  className="lp-bar lp-fill left-0"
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

      <div className="p-5 lg:p-6">
        <Link href="/register" aria-label={`Join the beta, ${plan.name} plan`} className="lp-btn w-full">
          Join the beta <Arrow />
        </Link>
      </div>
    </article>
  );
}

/** The two plans on flone.run. Render it only when `isHosted()`. */
export function PricingPlans() {
  return (
    <InView>
      <div className="lp-cells bg-(--lp-card) md:grid-cols-2">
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
      <div className="mt-5 grid gap-x-12 gap-y-3 text-base leading-6 text-pretty text-(--lp-mute) md:grid-cols-2 md:gap-x-0 md:*:px-5 lg:*:px-6">
        <p>Agents work through a person’s token, so they do not count as extra people.</p>
        <p>Flone is in beta, so both plans are free for now. You do not need a card to sign up.</p>
      </div>
    </InView>
  );
}
