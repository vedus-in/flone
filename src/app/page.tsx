import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowUpRight } from '@untitledui/icons';
import { isHosted } from '@/lib/hosted';
import { readSession } from '@/lib/session';
import '@/styles/landing.css';
import {
  AgentsVisual,
  FigCubes,
  FigPanels,
  FigStack,
  HeroAppMockup,
  PlanVisual,
  TrackVisual,
} from './landing-mockups';
import { InView } from './landing-motion';
import { PricingPlans } from './pricing-plans';

/**
 * SPEC 5 amendment -- `/` is the public landing page. The signed-in dispatcher
 * that used to live here moved to `/orgs`; anyone with a session is bounced
 * there, so every legacy `redirect('/')` (login, verify, reset) still lands in
 * the app after exactly one extra hop.
 *
 * `readSession()` rather than `requireUser()` for the same reason as the auth
 * layout: the interesting case is the absence of a session, which must not
 * throw. The `.catch` goes further: a visitor carrying a stale cookie during a
 * DB outage still gets the marketing page, not the error boundary — the one
 * page with no reason to hard-depend on the database. Signed-in users with a
 * broken DB fail at `/orgs` exactly as before. Reading the session makes the
 * route dynamic; `force-dynamic` is the same belt-and-braces the rest of the
 * session-aware tree wears.
 */
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: { absolute: 'Flone — the kanban system for teams and agents' },
  description:
    'Flone is a purpose-built kanban tool for small teams and the agents working alongside them: boards, cycles, daily challenges and a first-class MCP server.',
};

/* The hero arrives in four steps, 100ms apart. Everything below it waits for
   the scroll: see `InView`. */
const ENTER =
  'animate-in fade-in slide-in-from-bottom-2 duration-700 fill-mode-backwards motion-reduce:animate-none';

/* ≥40px hit area for small text links (skill principle 16). */
const HIT = "relative before:absolute before:-inset-x-1 before:-inset-y-2.5 before:content-['']";

/* No radius here: each caller sets its own, so `rounded-full` on the pill
   never fights a shared `rounded-sm` (conflicting utilities resolve by
   stylesheet order, not class order).

   No `outline-none` either: in Tailwind v4 it sets `--tw-outline-style: none`
   unconditionally, which the `focus-visible:outline-2` ramp then inherits —
   the ring gets width and color but `outline-style: none`, i.e. an invisible
   focus indicator. Browsers only draw the default outline on focus, and on
   focus these utilities fully replace it, so nothing is lost by omitting it. */
const FOCUS =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring';

const REPO = 'https://github.com/vedus-in/flone';
const SELF_HOSTING = `${REPO}/blob/main/docs/self-hosting.md`;

function Container({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-6xl px-6 ${className}`}>{children}</div>;
}

function NavLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={`${HIT} ${FOCUS} rounded-sm text-sm text-tertiary transition-colors hover:text-primary`}>
      {children}
    </Link>
  );
}

const PILL = `${FOCUS} relative inline-flex items-center gap-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-[background-color,scale] active:scale-[0.96]`;

function PillLink({ href, large = false, children }: { href: string; large?: boolean; children: ReactNode }) {
  return (
    <Link
      href={href}
      className={`${PILL} bg-white text-neutral-950 hover:bg-neutral-200 ${
        large ? 'h-10 px-5' : "h-8 px-4 before:absolute before:inset-x-0 before:-inset-y-1 before:content-['']"
      }`}
    >
      {children}
    </Link>
  );
}

/** The quieter half of a pair of buttons, for a page outside this one. */
function OutlineLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className={`${PILL} h-10 px-5 text-secondary ring-1 ring-white/15 ring-inset hover:bg-white/5`}>
      {children}
      <ArrowUpRight aria-hidden="true" className="size-3.5 text-tertiary" />
    </a>
  );
}

/** The app's own mark, the three bars of `icon.svg`, beside its name. */
function Wordmark({ muted = false }: { muted?: boolean }) {
  return (
    <Link
      href="/"
      className={`${FOCUS} relative flex w-fit items-center gap-2 rounded-md before:absolute before:inset-x-0 before:-inset-y-2 before:content-[''] ${
        muted ? 'text-tertiary' : 'text-primary'
      }`}
    >
      <svg viewBox="3 5 26 22" aria-hidden="true" fill="currentColor" className="h-4 w-auto">
        <rect x="3" y="5" width="6" height="22" rx="2" />
        <rect x="13" y="5" width="6" height="16" rx="2" />
        <rect x="23" y="5" width="6" height="11" rx="2" />
      </svg>
      <span className="text-md font-semibold tracking-tight">Flone</span>
    </Link>
  );
}

/** Decorative and unreachable: the prose beside a mockup says what it shows. */
function Mockup({ children }: { children: ReactNode }) {
  return (
    <div aria-hidden="true" inert>
      {children}
    </div>
  );
}

/** One numbered section: heading left, description right, and what it shows.
    The two halves and their 16px gap are the same split the paired panels
    below use, so the text on the right starts on the right panel's edge. */
function Chapter({
  id,
  index,
  title,
  description,
  children,
}: {
  id: string;
  index: string;
  title: string;
  description: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-16">
      <Container>
        <div className="border-t border-white/8 py-20 sm:py-24">
          <InView className="grid gap-6 lg:grid-cols-2 lg:gap-4">
            <h2 className="max-w-md text-display-sm font-semibold text-balance text-primary sm:text-display-md">
              {title}
            </h2>
            <div className="max-w-md lg:pt-1.5">
              <p className="text-lg text-pretty text-tertiary">{description}</p>
              <p className="mt-5 font-mono text-sm text-tertiary">{index}</p>
            </div>
          </InView>
          <div className="mt-12 sm:mt-16">{children}</div>
        </div>
      </Container>
    </section>
  );
}

/** The numbered sub-feature index a chapter closes with. */
function ChapterIndex({ items }: { items: Array<[string, string]> }) {
  return (
    <InView className="mt-10 grid max-w-md grid-cols-2 gap-x-6 gap-y-2.5 sm:gap-x-12 lg:ml-[calc(50%+8px)]">
      {items.map(([n, label]) => (
        <span key={n} className="flex items-baseline gap-3 text-sm">
          <span className="font-mono text-xs text-tertiary tabular-nums">{n}</span>
          <span className="text-secondary">{label}</span>
        </span>
      ))}
    </InView>
  );
}

function Pillar({
  fig,
  title,
  children,
  illustration,
}: {
  fig: string;
  title: string;
  children: ReactNode;
  illustration: ReactNode;
}) {
  return (
    <div className="flex flex-col border-t border-white/8 pt-5">
      <span className="font-mono text-[11px] tracking-widest text-tertiary uppercase">{fig}</span>
      <div aria-hidden="true" className="mt-6 mb-8 flex h-36 items-end sm:mt-10">
        {illustration}
      </div>
      {/* h2, not h3: these are the first headings after the page h1, and the
          statement above them is a paragraph — an h3 here skips a level. */}
      <h2 className="text-md font-semibold text-primary">{title}</h2>
      <p className="mt-2 text-sm text-pretty text-tertiary">{children}</p>
    </div>
  );
}

function Key({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-block rounded-xs border border-secondary bg-secondary px-1 font-sans text-[11px] leading-4 text-secondary">
      {children}
    </kbd>
  );
}

const MCP_CLIENTS = ['Claude Code', 'Claude', 'Cursor', 'Codex', 'Copilot', 'Windsurf'];

export default async function LandingPage() {
  const session = await readSession().catch(() => null);
  if (session) redirect('/orgs');

  const hosted = isHosted();
  const signUp = hosted ? 'Join the beta' : 'Sign up';
  const start = hosted ? signUp : 'Start your board';

  return (
    // Always dark, whatever theme was picked in the app: `data-landing` is what
    // `landing.css` uses to carry that to the canvas outside this element.
    <div data-landing className="dark-mode flex min-h-dvh flex-col bg-app text-primary">
      <header className="sticky top-0 z-50 border-b border-white/8 bg-app/80 backdrop-blur-md">
        {/* Equal side columns, so the section links sit on the page's centre
            line however wide the two sides are. */}
        <Container className="grid h-16 grid-cols-[1fr_auto] items-center md:grid-cols-[1fr_auto_1fr]">
          <Wordmark />
          <nav aria-label="Sections" className="hidden items-center gap-8 md:flex">
            <NavLink href="#track">Track</NavLink>
            <NavLink href="#plan">Plan</NavLink>
            <NavLink href="#agents">Agents</NavLink>
            {hosted ? <NavLink href="#pricing">Pricing</NavLink> : null}
          </nav>
          <nav aria-label="Account" className="flex items-center gap-5 justify-self-end">
            <NavLink href="/login">Log in</NavLink>
            <PillLink href="/register">{signUp}</PillLink>
          </nav>
        </Container>
      </header>

      <main className="flex-1">
        {/* Hero: headline, one line of positioning, where to start, then the
            product itself. */}
        <section className="pt-16 sm:pt-20">
          <Container>
            <h1
              className={`max-w-2xl text-display-md font-semibold text-balance text-primary sm:text-display-lg lg:text-display-xl ${ENTER}`}
            >
              The kanban system for teams and agents
            </h1>
            <p className={`mt-5 max-w-lg text-lg text-pretty text-tertiary ${ENTER} delay-100`}>
              Purpose-built for planning and shipping. Small enough to stay honest, open enough for
              the agents you work with.
            </p>
            <div className={`mt-8 flex flex-wrap items-center gap-3 ${ENTER} delay-200`}>
              <PillLink href="/register" large>
                {start}
              </PillLink>
              <OutlineLink href={REPO}>View on GitHub</OutlineLink>
            </div>
            <div className={`mt-12 sm:mt-14 ${ENTER} delay-300`}>
              <Mockup>
                <HeroAppMockup />
              </Mockup>
            </div>
          </Container>
        </section>

        {/* Compatibility row — the one claim we can make instead of a logo
            cloud: the MCP server speaks to every client. */}
        <section className="py-16 sm:py-20">
          <Container>
            <InView className="text-center">
              <p className="font-mono text-[11px] tracking-widest text-tertiary uppercase">
                Works with any MCP client
              </p>
              <ul className="mx-auto mt-5 flex max-w-72 flex-wrap items-center justify-center gap-x-8 gap-y-3 text-md font-medium text-secondary sm:max-w-none sm:gap-x-10">
                {MCP_CLIENTS.map((client) => (
                  <li key={client}>{client}</li>
                ))}
              </ul>
            </InView>
          </Container>
        </section>

        {/* Two-tone statement + pillars. */}
        <section className="pt-12 pb-20 sm:pt-16 sm:pb-24">
          <Container>
            <InView>
              <p className="max-w-4xl text-display-xs font-semibold text-balance sm:text-display-sm">
                <span className="text-primary">A deliberately small tracker. </span>
                <span className="text-tertiary">
                  Built for compact teams working alongside agents, Flone keeps planning honest and
                  shipping quick: boards, cycles and documents, with very little to administer.
                </span>
              </p>
            </InView>
            <InView as="scene" className="mt-14 grid gap-12 sm:mt-20 sm:grid-cols-3 sm:gap-8">
              <Pillar fig="Fig 0.1" title="Purpose-built" illustration={<FigStack />}>
                Shaped by how small teams actually ship: boards, issues and cycles. No plugin
                marketplace, and no story points.
              </Pillar>
              <Pillar fig="Fig 0.2" title="Powered by agents" illustration={<FigCubes />}>
                Humans and agents work the same issues through the same rules, from filing a bug to
                moving the card to Done.
              </Pillar>
              <Pillar fig="Fig 0.3" title="Designed for speed" illustration={<FigPanels />}>
                Server-rendered and keyboard-first. <Key>C</Key> files an issue, <Key>⌘K</Key> goes
                anywhere, <Key>J</Key> and <Key>K</Key> walk the list.
              </Pillar>
            </InView>
          </Container>
        </section>

        <Chapter
          id="track"
          index="1.0 Track"
          title="Make the day’s work obvious"
          description="Boards that stay current, issues that carry their own context, and a personal Daily Challenges board that gathers today’s work from any project in your organization."
        >
          <InView>
            <Mockup>
              <TrackVisual />
            </Mockup>
          </InView>
          <ChapterIndex
            items={[
              ['1.1', 'Boards'],
              ['1.2', 'Issues'],
              ['1.3', 'Saved views'],
              ['1.4', 'Daily Challenges'],
            ]}
          />
        </Chapter>

        <Chapter
          id="plan"
          index="2.0 Plan"
          title="Define the cycle ahead"
          description="Timeboxed cycles with a progress chart that draws itself. When a cycle ends, whatever is still open rolls into the next one, so nothing slips out of sight."
        >
          <InView>
            <Mockup>
              <PlanVisual />
            </Mockup>
          </InView>
          <ChapterIndex
            items={[
              ['2.1', 'Cycles'],
              ['2.2', 'Progress'],
              ['2.3', 'Recurring issues'],
              ['2.4', 'Reminders'],
            ]}
          />
        </Chapter>

        <Chapter
          id="agents"
          index="3.0 Agents"
          title="Move work forward across teams and agents"
          description="Hand Claude, or any MCP client, a token and let it file, move, comment on and search issues alongside your team. A token carries your own access, so an agent can never do more than you can."
        >
          <InView>
            <Mockup>
              <AgentsVisual />
            </Mockup>
          </InView>
          <ChapterIndex
            items={[
              ['3.1', 'MCP server'],
              ['3.2', 'Access tokens'],
              ['3.3', 'Command line'],
              ['3.4', 'Comments'],
            ]}
          />
        </Chapter>

        {/* 4.0 Pricing, on flone.run only: a self-hosted copy has no prices. */}
        {hosted ? (
          <Chapter
            id="pricing"
            index="4.0 Pricing"
            title="Free on your own, simple with a team"
            description="Two plans, priced by the number of people. Agents work through a person’s token, so they do not count as extra people."
          >
            <PricingPlans />
          </Chapter>
        ) : null}

        {/* Closing CTA */}
        <section>
          <Container>
            <InView className="border-t border-white/8 py-20 sm:py-24">
              <h2 className="text-display-md font-semibold text-balance text-primary sm:text-display-lg">
                Plan less. Ship more.
              </h2>
              <p className="mt-4 max-w-md text-lg text-pretty text-tertiary">
                Create an organization, invite the team, and hand your agents a token when you’re
                ready.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <PillLink href="/register" large>
                  {start}
                </PillLink>
                <OutlineLink href={SELF_HOSTING}>Host it yourself</OutlineLink>
              </div>
            </InView>
          </Container>
        </section>
      </main>

      <footer className="border-t border-white/8">
        <Container className="flex flex-col gap-6 py-8 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <Wordmark muted />
            <span className="text-sm text-tertiary">Open source under AGPL-3.0</span>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-6 gap-y-4 sm:gap-x-8">
            <NavLink href={REPO}>GitHub</NavLink>
            <NavLink href={SELF_HOSTING}>Self-hosting</NavLink>
            <NavLink href="/login">Log in</NavLink>
            <NavLink href="/register">{signUp}</NavLink>
          </nav>
        </Container>
      </footer>
    </div>
  );
}
