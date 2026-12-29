import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Inter } from 'next/font/google';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight } from '@untitledui/icons';
import { isHosted } from '@/lib/hosted';
import { readSession } from '@/lib/session';
import '@/styles/landing.css';
import {
  AgentArt,
  CommandArt,
  ConnectArt,
  CycleArt,
  DocumentArt,
  HeroArt,
  IssueArt,
  RecurringArt,
  StagesArt,
  TodayArt,
  ViewsArt,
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

/**
 * Search engines may list this page on flone.run. Everything else, and every
 * self-hosted copy, keeps the `noindex` from the root layout. The key has to be
 * absent there: Next reads `robots: undefined` as "drop the inherited value".
 */
export function generateMetadata(): Metadata {
  return {
    title: { absolute: 'Flone — the kanban system for teams and agents' },
    description:
      'Flone is a purpose-built kanban tool for small teams and the agents working alongside them: boards, cycles, daily challenges and a first-class MCP server.',
    ...(isHosted() && { robots: { index: true, follow: true } }),
  };
}

/** The display cut of the app's own typeface, for this page's headings only. */
const display = Inter({
  subsets: ['latin'],
  axes: ['opsz'],
  display: 'swap',
  variable: '--font-landing',
});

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
const DOCS = `${REPO}/blob/main/docs`;
const SELF_HOSTING = `${DOCS}/self-hosting.md`;
const MCP_DOCS = `${DOCS}/mcp.md`;
const CLI_DOCS = `${REPO}/blob/main/cli/README.md`;

/* Two widths, everywhere: FRAME is what a bordered grid fills, and INSET is
   where text starts, 32px inside it. On a phone the grids run edge to edge. */
const FRAME = 'mx-auto w-full max-w-[1440px] md:px-6 lg:px-12';
const INSET = 'px-6 md:px-8';

function NavLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={`${HIT} ${FOCUS} rounded-sm text-sm text-tertiary transition-colors hover:text-primary`}>
      {children}
    </Link>
  );
}

const PILL = `${FOCUS} relative inline-flex items-center gap-1.5 rounded-full font-medium whitespace-nowrap transition-[background-color,scale] active:scale-[0.97]`;

function PillLink({ href, large = false, children }: { href: string; large?: boolean; children: ReactNode }) {
  return (
    <Link
      href={href}
      className={`${PILL} bg-neutral-200 text-neutral-950 hover:bg-white ${
        large ? 'h-10 px-4 text-[15px]' : "h-8 px-3.5 text-sm before:absolute before:inset-x-0 before:-inset-y-1 before:content-['']"
      }`}
    >
      {children}
    </Link>
  );
}

/** The quieter half of a pair of buttons, for a page outside this one. */
function QuietLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className={`${PILL} h-10 bg-white/5 px-4 text-[15px] text-primary ring-1 ring-white/8 ring-inset hover:bg-white/10`}>
      {children}
    </a>
  );
}

/** The app's own mark, the three bars of `icon.svg`. */
function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="3 5 26 22" aria-hidden="true" fill="currentColor" className={className}>
      <rect x="3" y="5" width="6" height="22" rx="2" />
      <rect x="13" y="5" width="6" height="16" rx="2" />
      <rect x="23" y="5" width="6" height="11" rx="2" />
    </svg>
  );
}

/** A database, as the usual three discs. */
function Database({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 228" aria-hidden="true" fill="currentColor" className={className}>
      <ellipse cx="100" cy="32" rx="100" ry="32" />
      <path d="M0 58c18 18 57 26 100 26s82-8 100-26v44c0 18-45 32-100 32S0 120 0 102z" />
      <path d="M0 128c18 18 57 26 100 26s82-8 100-26v44c0 18-45 32-100 32S0 190 0 172z" />
    </svg>
  );
}

/** Decorative and unreachable: the caption under a picture says what it shows. */
function Picture({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div aria-hidden="true" inert className={className}>
      {children}
    </div>
  );
}

/** Two short lines: what it is, then why you would want it. */
function Heading({ title, rest }: { title: string; rest?: string }) {
  return (
    <InView className={INSET}>
      <h2 className="lp-display text-[1.375rem] leading-7 text-primary md:text-[2rem] md:leading-10">
        {title}
        {rest ? <span className="block text-tertiary">{rest}</span> : null}
      </h2>
    </InView>
  );
}

function Section({ id, title, rest, children }: { id?: string; title: string; rest?: string; children: ReactNode }) {
  return (
    <section id={id} className={`${FRAME} scroll-mt-6 py-20 md:py-28 lg:py-32`}>
      <Heading title={title} rest={rest} />
      <div className="mt-12 md:mt-20">{children}</div>
    </section>
  );
}

/** Cells that share their borders. Edge to edge on a phone, framed above it. */
function Grid({ columns, children }: { columns: string; children: ReactNode }) {
  return (
    <div
      className={`grid divide-y divide-white/8 overflow-hidden border-y border-white/8 md:rounded-lg md:border-x ${columns}`}
    >
      {children}
    </div>
  );
}

function Cell({
  title,
  children,
  art,
  height,
  href,
  linkLabel,
}: {
  title: string;
  children: ReactNode;
  art: ReactNode;
  /** The picture's height; the caption adds its own below. */
  height: string;
  href?: string;
  linkLabel?: string;
}) {
  return (
    <article
      className={`group relative flex min-w-0 flex-col overflow-hidden ${href ? 'transition-colors duration-300 hover:bg-white/[0.02]' : ''}`}
    >
      <Picture className={`${height} overflow-hidden`}>{art}</Picture>
      <div className={`${INSET} flex grow items-end justify-between gap-6 pt-7 pb-8`}>
        <p className="max-w-[32rem] self-start text-md text-pretty text-tertiary md:text-[17px] md:leading-7">
          <strong className="font-medium text-secondary">{title}</strong> {children}
        </p>
        {href ? (
          <a
            href={href}
            aria-label={linkLabel}
            className={`${FOCUS} grid size-10 shrink-0 place-items-center rounded-full text-tertiary ring-1 ring-white/12 transition-colors ring-inset before:absolute before:inset-0 before:content-[''] group-hover:text-primary group-hover:ring-white/25`}
          >
            <ArrowRight aria-hidden="true" className="size-4" />
          </a>
        ) : null}
      </div>
    </article>
  );
}

/** The oversized shape behind a bright block's text. It gives a little on hover. */
const MOTIF =
  'absolute w-auto transition-transform duration-700 ease-out group-hover:-translate-y-2 motion-reduce:transition-none';

/** One of the two bright blocks: the page's only colour, and its loudest claim. */
function Bright({
  href,
  claim,
  proof,
  detail,
  className,
  children,
}: {
  href: string;
  claim: string;
  proof: string;
  detail: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      className={`${FOCUS} group relative flex min-h-[340px] flex-col justify-between overflow-hidden rounded-lg p-6 text-neutral-950 md:min-h-[400px] md:p-8 xl:min-h-[480px] ${className}`}
    >
      {children}
      <span className="relative max-w-[22rem] text-[1.625rem] leading-[1.15] font-normal tracking-[-0.022em] text-balance [font-family:var(--font-landing)] md:text-[2rem]">
        {claim}
      </span>
      <span className="relative flex items-end justify-between gap-6 text-[15px]">
        <span>
          <span className="block font-medium">{proof}</span>
          <span className="block text-neutral-950/75">{detail}</span>
        </span>
        <span className="grid size-10 shrink-0 place-items-center rounded-full ring-1 ring-neutral-950/25 transition-colors ring-inset group-hover:bg-neutral-950 group-hover:text-white">
          <ArrowRight aria-hidden="true" className="size-4" />
        </span>
      </span>
    </a>
  );
}

const PLATFORM = [
  {
    title: 'MCP server',
    body: 'Connect Claude, Cursor or any other MCP client. Every tool goes through the same permission checks as the web app.',
    href: MCP_DOCS,
  },
  {
    title: 'Command line',
    body: 'Boards, issues and comments from your terminal, as an interactive board or a line in a script.',
    href: CLI_DOCS,
  },
  {
    title: 'Self-hosting',
    body: 'Docker Compose on your own server, or one click on Railway. Email through any SMTP server.',
    href: SELF_HOSTING,
  },
];

const MCP_CLIENTS = ['Claude Code', 'Claude', 'Cursor', 'Codex', 'Copilot', 'Windsurf'];

export default async function LandingPage() {
  const session = await readSession().catch(() => null);
  if (session) redirect('/orgs');

  const hosted = isHosted();
  const signUp = hosted ? 'Join the beta' : 'Sign up';
  const start = hosted ? signUp : 'Start your board';

  const footer: Array<{ title: string; links: Array<[label: string, href: string]> }> = [
    {
      title: 'Product',
      links: [
        ['Issues', '#product'],
        ['Agents', '#agents'],
        ['Cycles', '#plan'],
        ['Daily Challenges', '#today'],
        ...(hosted ? ([['Pricing', '#pricing']] as Array<[string, string]>) : []),
      ],
    },
    {
      title: 'Docs',
      links: [
        ['Self-hosting', SELF_HOSTING],
        ['MCP access', MCP_DOCS],
        ['Command line', CLI_DOCS],
        ['Development', `${DOCS}/development.md`],
      ],
    },
    {
      title: 'Project',
      links: [
        ['GitHub', REPO],
        ['Report an issue', `${REPO}/issues`],
        ['Security', `${REPO}/blob/main/SECURITY.md`],
        ['License', `${REPO}/blob/main/LICENSE`],
      ],
    },
    {
      title: 'Account',
      links: [
        ['Log in', '/login'],
        [signUp, '/register'],
      ],
    },
  ];

  return (
    // Always dark, whatever theme was picked in the app: `data-landing` is what
    // `landing.css` uses to carry that to the canvas outside this element.
    <div data-landing className={`dark-mode ${display.variable} flex min-h-dvh flex-col bg-app text-primary`}>
      <header className="sticky top-0 z-50 border-b border-white/8 bg-app/80 backdrop-blur-xl">
        <div className={FRAME}>
          <div className={`${INSET} flex h-16 items-center justify-between lg:h-[72px]`}>
            <Link href="/" className={`${HIT} ${FOCUS} flex items-center gap-2.5 rounded-md text-primary`}>
              <Mark className="h-[17px] w-auto" />
              <span className="lp-display text-lg">Flone</span>
            </Link>
            <div className="flex items-center gap-5 md:gap-7">
              <nav aria-label="Sections" className="flex items-center gap-7 max-md:hidden">
                <NavLink href="#product">Product</NavLink>
                <NavLink href="#agents">Agents</NavLink>
                <NavLink href="#plan">Planning</NavLink>
                {hosted ? <NavLink href="#pricing">Pricing</NavLink> : null}
                <span className="flex max-lg:hidden">
                  <NavLink href={REPO}>GitHub</NavLink>
                </span>
              </nav>
              <span aria-hidden="true" className="h-4 w-px bg-white/12 max-md:hidden" />
              <nav aria-label="Account" className="flex items-center gap-5">
                <NavLink href="/login">Log in</NavLink>
                <PillLink href="/register">{signUp}</PillLink>
              </nav>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 overflow-x-clip">
        <section className={`${FRAME} pt-20 md:pt-24`}>
          <div className={INSET}>
            <h1 className={`lp-display text-[2rem] leading-[1.1] text-primary md:text-[2.75rem] lg:text-[3.25rem] lg:leading-[1.04] ${ENTER}`}>
              The kanban system
              <br />
              for teams and agents
            </h1>
            <p className={`mt-5 max-w-md text-[17px] md:max-w-none leading-7 text-pretty text-tertiary ${ENTER} delay-100`}>
              A small, open source tracker. Your team works in it, and so do your AI agents.
            </p>
            <div className={`mt-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-5 ${ENTER} delay-200`}>
              <div className="flex flex-wrap items-center gap-3">
                <PillLink href="/register" large>
                  {start}
                </PillLink>
                <QuietLink href={SELF_HOSTING}>Host it yourself</QuietLink>
              </div>
              <a
                href={REPO}
                className={`${FOCUS} group flex h-9 items-center gap-2 rounded-full pe-3.5 ps-1.5 text-sm text-tertiary ring-1 ring-white/10 transition-colors ring-inset hover:text-primary`}
              >
                <span className="rounded-full bg-white/8 px-2.5 py-1 text-xs font-medium text-primary">Open source</span>
                View on GitHub
                <ArrowRight aria-hidden="true" className="size-3.5 transition-transform group-hover:translate-x-0.5" />
              </a>
            </div>
          </div>
          <div className={`mt-14 px-3 md:mt-16 ${ENTER} delay-300`}>
            <Picture>
              <HeroArt />
            </Picture>
          </div>
        </section>

        {/* The one row of names we can honestly show: not customers, but the
            clients the MCP server is documented to work with. */}
        <section className="border-b border-white/8 pt-16 pb-16 md:pt-24 md:pb-24">
          <div className={FRAME}>
            <InView className={INSET}>
              <p className="font-mono text-xs tracking-wide text-tertiary uppercase">Works with any MCP client</p>
              <ul className="lp-display mt-8 grid grid-cols-[repeat(3,auto)] justify-between gap-x-4 gap-y-6 text-lg text-primary max-sm:text-md sm:flex sm:justify-between md:text-xl">
                {MCP_CLIENTS.map((client) => (
                  <li key={client}>{client}</li>
                ))}
              </ul>
            </InView>
          </div>
        </section>

        <Section id="product" title="One place for the work." rest="People and agents share every part of it.">
          <Picture className="max-md:hidden">
            <StagesArt />
          </Picture>
          <Grid columns="lg:grid-cols-3 lg:divide-x lg:divide-y-0">
            <Cell title="Issues." art={<IssueArt />} height="h-[330px]">
              Markdown, checklists and comments. Press C to file one.
            </Cell>
            <Cell title="Documents." art={<DocumentArt />} height="h-[330px]">
              Specs and runbooks beside the work, nested however you like.
            </Cell>
            <Cell title="Saved views." art={<ViewsArt />} height="h-[330px]">
              Filter the list once, name it, and share it with the project.
            </Cell>
          </Grid>
        </Section>

        <Section id="agents" title="Agents that work the board." rest="Same issues, same rules, your access.">
          <Grid columns="xl:grid-cols-[2fr_1fr] xl:divide-x xl:divide-y-0">
            <Cell
              title="Hand over the busywork."
              art={<AgentArt />}
              height="h-[430px] md:h-[530px]"
              href={MCP_DOCS}
              linkLabel="Read about MCP access"
            >
              Agents file, move and comment on the same issues you do. They can never do more than you can.
            </Cell>
            <Cell title="One command to connect." art={<ConnectArt />} height="h-[430px] md:h-[360px] xl:h-[530px]">
              Paste it with a token you can revoke any time.
            </Cell>
          </Grid>
        </Section>

        <section className={`${FRAME} pb-8 md:pb-12`}>
          <InView className="grid gap-2 px-3 md:grid-cols-2 xl:grid-cols-[2fr_1fr]">
            <Bright
              href={REPO}
              claim="Flone is open source, all of it. Read it, change it, make it yours."
              proof="GNU AGPL v3"
              detail="Every line is on GitHub"
              className="bg-[#e4effc]"
            >
              <Mark className={`${MOTIF} -right-8 bottom-20 h-[30%] text-white/70 xl:-top-8 xl:-right-10 xl:bottom-auto xl:h-[72%]`} />
            </Bright>
            <Bright
              href={SELF_HOSTING}
              claim="Your server, your database, your data."
              proof="One app and one Postgres"
              detail="Up with Docker Compose"
              className="bg-[#f0bf00]"
            >
              <Database className={`${MOTIF} -right-24 -bottom-20 h-[72%] text-white/30`} />
            </Bright>
          </InView>
        </section>

        <Section id="plan" title="Plan in cycles." rest="What is left over rolls into the next one.">
          <Grid columns="xl:grid-cols-[2fr_1fr] xl:divide-x xl:divide-y-0">
            <Cell title="Cycles." art={<CycleArt />} height="h-[430px] md:h-[470px]">
              A steady rhythm for the team, with a progress chart that draws itself as issues are finished.
            </Cell>
            <Cell title="Recurring issues." art={<RecurringArt />} height="h-[430px] md:h-[470px]">
              Weekly checks file themselves, already assigned.
            </Cell>
          </Grid>
        </Section>

        <Section id="today" title="Start with today." rest="Then get on with it.">
          <Grid columns="xl:grid-cols-[1fr_2fr] xl:divide-x xl:divide-y-0">
            <Cell title="Keyboard first." art={<CommandArt />} height="h-[390px] xl:h-[470px]">
              ⌘K goes anywhere, and the rest is a key or two.
            </Cell>
            <Cell title="Daily Challenges." art={<TodayArt />} height="h-[520px] md:h-[470px]">
              A board for the day, filled with issues from any project in your organization.
            </Cell>
          </Grid>
        </Section>

        <Section title="Make it part of your setup.">
          <InView className="grid divide-y divide-white/8 max-lg:px-6 md:max-lg:px-8 lg:grid-cols-3 lg:divide-x lg:divide-y-0">
            {PLATFORM.map(({ title, body, href }) => (
              <div key={title} className="flex flex-col items-start py-8 lg:px-8 lg:py-0">
                <h3 className="text-[15px] leading-6 font-medium text-secondary">{title}</h3>
                <p className="mt-1 max-w-[21rem] text-[15px] leading-6 text-pretty text-tertiary">{body}</p>
                <a
                  href={href}
                  aria-label={`Learn more about ${title}`}
                  className={`${HIT} ${FOCUS} group mt-5 flex items-center gap-2 rounded-sm text-[15px] text-tertiary transition-colors hover:text-primary lg:mt-auto lg:pt-6`}
                >
                  Learn more
                  <ArrowRight aria-hidden="true" className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                </a>
              </div>
            ))}
          </InView>
        </Section>

        {/* On flone.run only: a self-hosted copy has no prices. */}
        {hosted ? (
          <Section
            id="pricing"
            title="Free on your own, simple with a team."
            rest="Two plans, priced by the number of people."
          >
            <PricingPlans />
          </Section>
        ) : null}

        <section className={`${FRAME} py-28 md:py-40`}>
          <InView className="flex flex-col items-center px-6 text-center">
            <h2 className="lp-display text-[2.5rem] leading-none text-primary md:text-[4.5rem]">
              Plan less.
              <br />
              Ship more.
            </h2>
            <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
              <PillLink href="/register" large>
                {start}
              </PillLink>
              <QuietLink href={SELF_HOSTING}>Host it yourself</QuietLink>
            </div>
          </InView>
        </section>
      </main>

      <footer className="border-t border-white/8">
        <div className={FRAME}>
          <div className={`${INSET} grid grid-cols-2 gap-x-6 gap-y-10 py-14 md:grid-cols-[1.5fr_1fr_1fr_1fr_1fr] md:py-16`}>
            <div className="max-md:col-span-2">
              <Mark className="h-[17px] w-auto text-primary" />
              <p className="mt-5 max-w-44 text-sm text-pretty text-tertiary">Open source under AGPL-3.0</p>
            </div>
            {footer.map(({ title, links }) => (
              <nav key={title} aria-label={title}>
                <h3 className="text-sm font-medium text-primary">{title}</h3>
                <ul className="mt-4 flex flex-col gap-3">
                  {links.map(([label, href]) => (
                    <li key={label} className="flex">
                      <Link
                        href={href}
                        className={`${FOCUS} relative rounded-sm text-sm text-tertiary transition-colors before:absolute before:-inset-x-1 before:-inset-y-1.5 before:content-[''] hover:text-primary`}
                      >
                        {label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}
