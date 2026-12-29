import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Geist, Geist_Mono, Inter } from 'next/font/google';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { isHosted } from '@/lib/hosted';
import { TOOLS } from '@/lib/mcp';
import { readSession } from '@/lib/session';
import '@/styles/landing.css';
import { Access } from './_landing/access';
import closing from './_landing/closing.avif';
import { Connect } from './_landing/connect';
import { Cycles } from './_landing/cycles';
import { Film } from './_landing/hero';
import heroTall from './_landing/hero-tall.avif';
import heroWide from './_landing/hero-wide.avif';
import { Keyboard } from './_landing/keyboard';
import { Menu } from './_landing/menu';
import { InView } from './_landing/motion';
import { Arrow, Mark } from './_landing/parts';
import { PricingPlans } from './_landing/pricing';
import { Sessions } from './_landing/sessions';
import sessions from './_landing/sessions.json';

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

/* This page's own type. Inter comes with its `opsz` axis, for the display cut. */
const display = Inter({ subsets: ['latin'], axes: ['opsz'], display: 'swap', variable: '--lp-display' });
const sans = Geist({ subsets: ['latin'], display: 'swap', variable: '--lp-sans' });
const mono = Geist_Mono({ subsets: ['latin'], display: 'swap', variable: '--lp-data' });

const REPO = 'https://github.com/vedus-in/flone';
const DOCS = `${REPO}/blob/main/docs`;
const SELF_HOSTING = `${DOCS}/self-hosting.md`;
const MCP_DOCS = `${DOCS}/mcp.md`;
const CLI_DOCS = `${REPO}/blob/main/cli/README.md`;

const MCP_CLIENTS = ['Claude Code', 'Claude', 'Cursor', 'Codex', 'Copilot', 'Windsurf'];

/** The parts of the app this page has not shown, and the tool an agent uses for each. */
const REST: Array<[name: string, what: string, tool: string]> = [
  ['Documents', 'Specs and runbooks beside the work, nested, with a public link when you want one', 'create_document'],
  ['Saved views', 'Filter the issue list once, name it, and share it with the project', 'create_view'],
  ['Daily Challenges', 'A private board for today, picked from every project you are in', 'add_challenge'],
  ['Recurring issues', 'Daily, weekday, weekly or monthly, already assigned when they appear', 'create_recurring_ticket'],
  ['Reminders', 'An email to you or your teammates, once, daily or weekly', 'create_reminder'],
  ['Sub-issues', 'Break an issue down and keep the pieces attached to it', 'update_ticket'],
  ['Labels', 'One set per project, on issues and in every filter', 'create_label'],
];

const CONTAINERS: Array<[name: string, image: string, job: string]> = [
  ['app', 'built from this repo', 'The web app and the MCP server, on port 3000'],
  ['db', 'postgres:16-alpine', 'Everything you write'],
  ['cron', 'curlimages/curl:8.11.1', 'Reminders and recurring issues, once a minute'],
];

const calls = sessions.flatMap(({ spans }) => spans.map(({ ms }) => ms)).sort((a, b) => a - b);
const MEDIAN_CALL = Math.round(calls[Math.floor(calls.length / 2)]);

function Section({
  id,
  title,
  children,
  aside,
}: {
  id?: string;
  title: string;
  aside: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className="lp-wrap scroll-mt-10 pt-28 lg:pt-44">
      <InView className="grid gap-x-12 gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-end">
        <h2 className="lp-headline max-w-[752px]">{title}</h2>
        <p className="text-base leading-6 text-pretty text-(--lp-mute) lg:pb-1.5">{aside}</p>
      </InView>
      <div className="mt-10 lg:mt-16">{children}</div>
    </section>
  );
}

/** One of three cards: what it says, then the thing itself. */
function Card({ title, text, delay, children }: { title: string; text: string; delay: number; children: ReactNode }) {
  return (
    <InView delay={delay} className="lp-card flex min-w-0 flex-col">
      <div className="border-b border-(--lp-line) p-5 pb-6">
        <h3 className="lp-title">{title}</h3>
        <p className="mt-1.5 text-base leading-6 text-pretty text-(--lp-mute)">{text}</p>
      </div>
      <div className="grow">{children}</div>
    </InView>
  );
}

function Metric({ value, unit, children }: { value: number; unit: string; children: ReactNode }) {
  return (
    <div className="flex flex-col p-5 lg:p-6">
      <dt className="order-2 mt-4 text-base leading-6 text-pretty text-(--lp-mute)">{children}</dt>
      <dd className="flex items-baseline gap-2">
        <span className="lp-figure">{value}</span>
        <span className="lp-mono text-base text-(--lp-mute)">{unit}</span>
      </dd>
    </div>
  );
}

function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      className="relative text-white underline decoration-(--lp-line) underline-offset-4 transition-colors hover:decoration-white"
    >
      {children}
    </a>
  );
}

/** The film's first frame, cut for a wide screen or a tall one. */
function Still() {
  return (
    <picture>
      <source media="(max-aspect-ratio: 4/5)" srcSet={heroTall.src} />
      <img src={heroWide.src} alt="" fetchPriority="high" className="lp-shot lp-shot-hero" />
    </picture>
  );
}

export default async function LandingPage() {
  const session = await readSession().catch(() => null);
  if (session) redirect('/orgs');

  const hosted = isHosted();
  const signUp = hosted ? 'Join the beta' : 'Sign up';
  const start = hosted ? signUp : 'Start your board';

  const links: Array<[label: string, href: string]> = [
    ['Agents', '#agents'],
    ['Keyboard', '#keyboard'],
    ['Self-hosting', '#self-hosting'],
    ...(hosted ? ([['Pricing', '#pricing']] as Array<[string, string]>) : []),
    ['GitHub', REPO],
  ];

  const footer: Array<{ title: string; links: Array<[label: string, href: string]> }> = [
    { title: 'Product', links: links.slice(0, -1) },
    {
      title: 'Docs',
      links: [
        ['Self-hosting guide', SELF_HOSTING],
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
    <div data-landing className={`dark-mode ${display.variable} ${sans.variable} ${mono.variable} min-h-dvh overflow-x-clip antialiased`}>
      <header className="absolute inset-x-0 top-6 z-10 md:top-[38px]">
        <div className="lp-wrap flex items-center justify-between lg:grid lg:grid-cols-[1fr_auto_1fr]">
          <Link href="/" className="flex items-center gap-3 justify-self-start [font-family:var(--lp-display)] text-xl leading-7 font-medium tracking-[-0.02em]">
            <Mark className="h-[18px] w-auto" />
            Flone
          </Link>
          <nav aria-label="Sections" className="flex items-center gap-8 max-lg:hidden">
            {links.map(([label, href]) => (
              <a key={href} href={href} className="relative text-base leading-6 whitespace-nowrap transition-colors before:absolute before:-inset-x-2 before:-inset-y-2 before:content-[''] hover:text-(--lp-mute)">
                {label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-6 justify-self-end max-lg:hidden">
            <Link href="/login" className="relative text-base leading-6 whitespace-nowrap transition-colors before:absolute before:-inset-2 before:content-[''] hover:text-(--lp-mute)">
              Log in
            </Link>
            <Link href="/register" className="lp-btn">
              {signUp} <Arrow />
            </Link>
          </div>
          <Menu links={[...links, ['Log in', '/login']]} action={start} />
        </div>
      </header>

      <main>
        <section className="relative isolate flex min-h-[max(100svh,42rem)] flex-col justify-end overflow-hidden">
          <div className="absolute inset-0 -z-10">
            <Still />
          </div>
          <Film>
            <h1 className="lp-headline max-w-[752px]">People and agents, moving the same cards.</h1>
            <p className="mt-4 lg:mt-5 max-w-[33rem] text-base leading-6 text-pretty text-(--lp-soft)">
              Flone is an open-source kanban tracker for small teams. Your AI agents get the same board you do, with
              your permissions and nothing more.
            </p>
            <div className="mt-6 flex flex-wrap gap-3 lg:mt-8">
              <Link href="/register" className="lp-btn lp-btn-large">
                {start} <Arrow />
              </Link>
              <a href={SELF_HOSTING} className="lp-btn lp-btn-large lp-btn-quiet">
                Host it yourself
              </a>
            </div>
          </Film>
        </section>

        {/* Not customers: the clients `docs/mcp.md` has instructions for. */}
        <section aria-label="Works with" className="lp-wrap pt-6 lg:pt-14">
          <ul className="lp-cells lp-mono grid-cols-2 text-white md:grid-cols-3 xl:grid-cols-[1.35fr_repeat(6,1fr)]">
            <li className="flex min-h-16 items-center px-5 text-(--lp-mute) max-xl:col-span-full">Works with any MCP client</li>
            {MCP_CLIENTS.map((client) => (
              <li key={client} className="flex min-h-16 items-center px-5 whitespace-nowrap">
                {client}
              </li>
            ))}
          </ul>
        </section>

        <Section
          id="agents"
          title="Ask for the work, not for the clicks."
          aside={
            <>
              Six requests, and every call an agent made to Flone to carry them out. These are real calls, timed
              against a production build. The agent’s own thinking time is left out.
            </>
          }
        >
          <InView>
            <Sessions sessions={sessions} />
          </InView>
        </Section>

        <section className="lp-wrap mt-4 grid gap-4 lg:grid-cols-3">
          <h2 className="sr-only">How Flone keeps a board in order</h2>
          <Card title="One set of rules" text="A token can do what its owner can. Pick a role and see which calls go through." delay={0}>
            <Access />
          </Card>
          <Card title="Cycles that tidy up" text="When a cycle ends, whatever is unfinished moves to the current one." delay={90}>
            <Cycles />
          </Card>
          <Card title="Connected in one edit" text="Add the server, paste a token, and revoke it whenever you like." delay={180}>
            <Connect url={hosted ? 'https://flone.run/api/mcp' : 'http://localhost:3000/api/mcp'} />
          </Card>
        </section>

        <section id="keyboard" className="lp-wrap scroll-mt-10 pt-28 lg:pt-44">
          <InView className="grid gap-x-12 gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-end">
            <h2 className="lp-headline max-w-[752px]">Every shortcut is one key or two.</h2>
            <p className="text-base leading-6 text-pretty text-(--lp-mute) lg:pb-1.5">
              This keyboard works. Press a key on yours, or tap one here. G lights up everywhere you can go.
            </p>
          </InView>
          <InView className="mt-10 lg:mt-16">
            <Keyboard />
          </InView>
        </section>

        <Section
          title="The rest of the board."
          aside="You can use all of it from the app, and so can an agent. The last column is the tool it calls."
        >
          <InView>
            <div role="table" aria-label="More of Flone" className="lp-mono border-y border-(--lp-line)">
              <div role="row" className="grid h-11 grid-cols-[14rem_minmax(0,1fr)_16rem] items-center gap-6 border-b border-(--lp-line) text-(--lp-mute) max-lg:hidden">
                <span role="columnheader">PART</span>
                <span role="columnheader">WHAT IT DOES</span>
                <span role="columnheader">TOOL</span>
              </div>
              {REST.map(([name, what, tool]) => (
                <div
                  key={name}
                  role="row"
                  className="grid gap-x-6 gap-y-1.5 py-4 not-last:border-b not-last:border-white/8 lg:min-h-15 lg:grid-cols-[14rem_minmax(0,1fr)_16rem] lg:items-center lg:py-2"
                >
                  <span role="cell" className="[font-family:var(--lp-display)] text-xl leading-7 tracking-[-0.02em] text-white">
                    {name}
                  </span>
                  <span role="cell" className="text-pretty text-(--lp-mute)">
                    {what}
                  </span>
                  <span role="cell" className="text-(--lp-now)">
                    {tool}
                  </span>
                </div>
              ))}
            </div>
          </InView>
        </Section>

        <Section
          id="self-hosting"
          title="Run it on your own machine."
          aside={
            <>
              One Compose file, no license key and nothing switched off. The{' '}
              <TextLink href={SELF_HOSTING}>guide</TextLink> covers email, HTTPS and backups, and there is a one-click
              deploy for Railway.
            </>
          }
        >
          <InView className="grid gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <div className="lp-card flex min-w-0 flex-col">
              <p className="lp-mono flex h-11 items-center border-b border-(--lp-line) px-5 text-(--lp-mute)">flone/</p>
              <pre className="lp-mono lp-scroll grow overflow-x-auto p-5 leading-7">
                <code>
                  <span className="text-(--lp-mute)"># set a password, a URL and an SMTP server</span>
                  {'\n'}cp .env.docker.example .env{'\n\n'}
                  <span className="text-(--lp-mute)"># start everything</span>
                  {'\n'}docker compose up -d
                </code>
              </pre>
            </div>
            <div role="table" aria-label="What Compose starts" className="lp-card lp-mono min-w-0">
              <div role="row" className="grid h-11 grid-cols-[4rem_14rem_minmax(0,1fr)] items-center gap-5 border-b border-(--lp-line) px-5 text-(--lp-mute) max-md:hidden">
                <span role="columnheader">NAME</span>
                <span role="columnheader">IMAGE</span>
                <span role="columnheader">JOB</span>
              </div>
              {CONTAINERS.map(([name, image, job]) => (
                <div
                  key={name}
                  role="row"
                  className="grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-x-5 gap-y-1 px-5 py-4 not-last:border-b not-last:border-white/6 md:grid-cols-[4rem_14rem_minmax(0,1fr)]"
                >
                  <span role="cell" className="text-white">
                    {name}
                  </span>
                  <span role="cell" className="text-(--lp-soft)">
                    {image}
                  </span>
                  <span role="cell" className="text-pretty text-(--lp-mute) max-md:col-start-2">
                    {job}
                  </span>
                </div>
              ))}
            </div>
          </InView>

          <InView className="mt-4">
            <dl className="lp-cells sm:grid-cols-2 xl:grid-cols-4">
              <Metric value={TOOLS.length} unit="tools">
                On the MCP server, all behind the web app’s own permission checks
              </Metric>
              <Metric value={MEDIAN_CALL} unit="ms">
                For the middle one of the {calls.length} calls recorded above
              </Metric>
              <Metric value={CONTAINERS.length} unit="containers">
                And your data is in just one of them, a plain Postgres
              </Metric>
              <Metric value={100} unit="%">
                Of the code is public, <TextLink href={`${REPO}/blob/main/LICENSE`}>under the AGPL</TextLink>
              </Metric>
            </dl>
          </InView>
        </Section>

        {/* On flone.run only: a self-hosted copy has no prices. */}
        {hosted ? (
          <Section
            id="pricing"
            title="Free on your own, simple with a team."
            aside="Two plans, priced by the number of people."
          >
            <PricingPlans />
          </Section>
        ) : null}

        <section className="relative isolate mt-28 flex min-h-[max(80svh,36rem)] flex-col justify-end overflow-hidden lg:mt-44 lg:min-h-[max(100svh,42rem)]">
          <div className="absolute inset-0 -z-10">
            <img src={closing.src} alt="" loading="lazy" decoding="async" className="lp-shot object-[80%_40%]" />
            <div className="absolute inset-x-0 top-0 h-1/3 bg-linear-to-b from-black to-transparent" />
            <div className="lp-scrim h-[70%]" />
          </div>
          <div className="lp-wrap flex flex-wrap items-end justify-between gap-x-12 gap-y-8 pb-14">
            <h2 className="lp-headline max-w-[752px]">Move something today.</h2>
            <div className="flex flex-wrap gap-3">
              <Link href="/register" className="lp-btn lp-btn-large">
                {start} <Arrow />
              </Link>
              <a href={REPO} className="lp-btn lp-btn-large lp-btn-quiet">
                Read the code
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-(--lp-line)">
        <div className="lp-wrap grid grid-cols-2 gap-x-6 gap-y-10 py-14 md:grid-cols-4 lg:grid-cols-[1fr_repeat(4,minmax(0,11rem))]">
          <div className="max-lg:col-span-full">
            <Mark className="h-[18px] w-auto" />
            <p className="lp-mono mt-5 text-(--lp-mute)">Open source, AGPL-3.0</p>
          </div>
          {footer.map(({ title, links: entries }) => (
            <nav key={title} aria-label={title}>
              <h2 className="lp-mono text-(--lp-mute)">{title}</h2>
              <ul className="mt-4 flex flex-col gap-2.5">
                {entries.map(([label, href]) => (
                  <li key={label} className="flex">
                    <Link href={href} className="relative text-base leading-6 transition-colors before:absolute before:-inset-x-1 before:-inset-y-[5px] before:content-[''] hover:text-(--lp-mute)">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
      </footer>
    </div>
  );
}
