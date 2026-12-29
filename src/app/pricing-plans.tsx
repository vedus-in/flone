import Link from 'next/link';
import { Check } from '@untitledui/icons';
import { BASIC, TEAM, monthlyPrice, type Plan } from '@/lib/plans';

const EXAMPLE_SIZES = [2, 5, 10];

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
      className="flex flex-col rounded-2xl bg-white/[0.02] p-6 ring-1 ring-white/10 sm:p-8"
    >
      <h3 id={`plan-${plan.id}`} className="text-md font-semibold text-primary">
        {plan.name}
      </h3>
      <p className="mt-6 flex flex-wrap items-baseline gap-x-2">
        <span className="text-display-md font-semibold text-primary tabular-nums">{price}</span>
        <span className="text-sm text-tertiary">{unit}</span>
      </p>
      <p className="mt-2 text-sm text-pretty text-tertiary">{detail}</p>

      <ul className="mt-6 flex flex-col gap-2.5 border-t border-white/5 pt-6 text-sm text-secondary">
        {features.map((feature) => (
          <li key={feature} className="flex items-start gap-2.5">
            <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-tertiary" />
            {feature}
          </li>
        ))}
      </ul>

      <div className="mt-auto pt-6">
        <dl className="grid grid-cols-3 gap-2 border-t border-white/5 pt-6">
          {EXAMPLE_SIZES.map((people) => (
            <div key={people} className="flex flex-col gap-1">
              <dt className="text-xs text-tertiary">{people} people</dt>
              <dd className="text-sm font-medium text-primary tabular-nums">
                ${monthlyPrice(plan, people)}/mo
              </dd>
            </div>
          ))}
        </dl>

        <Link
          href="/register"
          aria-label={`Join the beta, ${plan.name} plan`}
          className="mt-8 flex h-10 items-center justify-center rounded-full bg-white text-sm font-medium text-neutral-950 transition-[background-color,scale] hover:bg-neutral-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring active:scale-[0.98]"
        >
          Join the beta
        </Link>
      </div>
    </article>
  );
}

/** The two plans on flone.run. Render it only when `isHosted()`. */
export function PricingPlans() {
  return (
    <div>
      <div className="grid gap-4 md:grid-cols-2">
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
      <p className="mt-6 text-sm text-pretty text-tertiary">
        Flone is in beta, so both plans are free for now. You do not need a card to sign up.
      </p>
    </div>
  );
}
