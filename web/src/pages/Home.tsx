import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Footer, Icon, Masthead } from '../lib/ui.tsx';
import type { IconName } from '../lib/ui.tsx';

type Portal = { to: string; title: string; who: string; text: string; icon: IconName };

const GROUPS: { title: string; note: string; items: Portal[] }[] = [
  {
    title: 'Agency staff',
    note: 'Each office signs in to its own system and sees only its own part of the record.',
    items: [
      { to: '/hospital', title: 'Hospital', who: 'Nurse / midwife', text: 'Record a birth once, at the bedside.', icon: 'hospital' },
      { to: '/commune', title: 'Commune office', who: 'Civil registrar', text: 'Review the prefilled record and approve it.', icon: 'commune' },
      { to: '/nsaf', title: 'NSAF benefits', who: 'Benefits officer', text: 'Family Package queue — pays after registration.', icon: 'wallet' },
      { to: '/health', title: 'Health', who: 'Vaccination officer', text: 'Newborns and the vaccines now due.', icon: 'health' },
    ],
  },
  {
    title: 'Families and the public',
    note: 'No paperwork to carry. Anyone can check a certificate without signing in.',
    items: [
      { to: '/parent', title: 'Parent portal', who: 'Mother or father', text: 'Certificate, benefits and who viewed the record.', icon: 'phone' },
      { to: '/verify', title: 'Verify a certificate', who: 'Schools, banks, anyone', text: 'Scan or paste the QR code.', icon: 'qr' },
    ],
  },
  {
    title: 'Oversight',
    note: 'Proof that data moves only where a written policy allows.',
    items: [
      { to: '/exchange', title: 'Exchange console', who: 'Exchange operator', text: 'Live flow, access policy, tamper-evident log.', icon: 'exchange' },
      { to: '/dashboard', title: 'Statistics', who: 'Planners, public', text: 'Registration rates by commune — counts only.', icon: 'chart' },
    ],
  },
];

const STEPS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'hospital', title: 'Birth recorded', text: 'Nurse enters it once; the mother’s ID is checked.' },
  { icon: 'exchange', title: 'Exchange', text: 'Each agency gets only the fields its policy allows.' },
  { icon: 'commune', title: 'Registered', text: 'Registrar approves; a signed certificate is issued.' },
  { icon: 'wallet', title: 'Benefits', text: 'NSAF pays the Family Package once registered.' },
  { icon: 'phone', title: 'Family', text: 'Certificate on the phone, with an access log.' },
];

export default function Home() {
  useEffect(() => {
    document.title = 'Born Registered — prototype';
  }, []);
  return (
    <div className="flex min-h-screen flex-col">
      <Masthead />
      <section className="pattern border-b border-slate-200 bg-navy text-white">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-14 lg:grid-cols-[3fr_2fr] lg:items-center">
          <div>
            <p className="eyebrow text-gold">Birth registration · CamDX-style data exchange</p>
            <h1 className="mt-3 text-4xl font-bold tracking-tight sm:text-5xl">Every baby leaves the hospital already registered.</h1>
            <p className="mt-4 max-w-xl text-lg text-blue-100">
              The hospital records the birth once. Each agency receives only what it needs, the commune approves, and the family gets a verifiable certificate on their phone — no forms, no trips, no retyping.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link to="/hospital" className="inline-flex items-center gap-2 rounded-md bg-white px-5 py-2.5 text-sm font-semibold text-navy shadow-sm hover:bg-blue-50">
                Start at the hospital <Icon name="arrow" className="h-4 w-4" strokeWidth={2.4} />
              </Link>
              <Link to="/exchange" className="inline-flex items-center gap-2 rounded-md border border-white/30 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/10">
                Watch the exchange
              </Link>
            </div>
          </div>
          <ul className="grid gap-3 text-sm">
            {[
              ['shield', 'Deny by default', 'No system can call another unless a written policy allows it.'],
              ['eye', 'Minimum data', 'Fields are filtered twice — by the provider and at the exchange.'],
              ['file', 'Tamper-evident log', 'Who asked, for what purpose, when — never the data itself.'],
            ].map(([icon, title, text]) => (
              <li key={title} className="flex gap-3 rounded-lg bg-white/[0.07] p-4 ring-1 ring-white/15">
                <Icon name={icon as IconName} className="h-5 w-5 shrink-0 text-gold" />
                <span>
                  <span className="block font-semibold">{title}</span>
                  <span className="text-blue-100">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="border-b border-slate-200 bg-white">
        <ol className="mx-auto grid max-w-6xl gap-px px-4 py-8 sm:grid-cols-5">
          {STEPS.map((s, i) => (
            <li key={s.title} className="relative flex flex-col items-start gap-2 p-3 sm:items-center sm:text-center">
              {i < STEPS.length - 1 && <span className="absolute top-8 left-1/2 hidden h-px w-full bg-slate-200 sm:block" />}
              <span className="relative z-10 flex h-10 w-10 items-center justify-center rounded-full bg-accent text-white ring-4 ring-white">
                <Icon name={s.icon} className="h-5 w-5" />
              </span>
              <span className="text-[11px] font-bold text-accent">STEP {i + 1}</span>
              <span className="font-semibold">{s.title}</span>
              <span className="text-xs text-slate-500">{s.text}</span>
            </li>
          ))}
        </ol>
      </section>

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-10 px-4 py-10">
        {GROUPS.map((g) => (
          <section key={g.title}>
            <div className="mb-4 flex flex-wrap items-end justify-between gap-2 border-b border-slate-200 pb-2">
              <h2 className="text-lg font-bold text-slate-900">{g.title}</h2>
              <p className="text-sm text-slate-500">{g.note}</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {g.items.map((p) => (
                <Link key={p.to} to={p.to} className="group flex flex-col rounded-lg border border-slate-200 bg-white p-5 shadow-xs transition hover:-translate-y-0.5 hover:border-accent hover:shadow-md">
                  <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-accent-soft text-accent transition group-hover:bg-accent group-hover:text-white">
                    <Icon name={p.icon} className="h-6 w-6" />
                  </span>
                  <span className="eyebrow mt-4 text-slate-400">{p.who}</span>
                  <span className="mt-0.5 font-semibold text-slate-900">{p.title}</span>
                  <span className="mt-1 flex-1 text-sm text-slate-500">{p.text}</span>
                  <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-accent">
                    Open <Icon name="arrow" className="h-4 w-4 transition group-hover:translate-x-0.5" strokeWidth={2.4} />
                  </span>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </main>
      <Footer />
    </div>
  );
}
