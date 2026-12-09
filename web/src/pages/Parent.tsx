import { useCallback, useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api, date, dateTime } from '../lib/api.ts';
import type { IconName } from '../lib/ui.tsx';
import { Alert, Button, CopyButton, Emblem, Icon, Pill, Prefilled, Qr, cx, useAction, useDemo, usePoll } from '../lib/ui.tsx';

// Khmer wording is a first draft: have a native speaker proofread it before the demo.
const TEXT = {
  en: {
    signIn: 'Sign in with CamDigiKey',
    mock: 'MOCK sign-in screen. This is not the real CamDigiKey.',
    nationalId: 'National ID number',
    continue: 'Continue',
    code: 'Enter the 6-digit code',
    demoCode: 'Demo mode: your code is',
    verify: 'Verify',
    back: 'Back',
    hello: 'Hello',
    signOut: 'Sign out',
    none: 'No birth is linked to your ID yet. This page updates by itself.',
    registeredAt: 'is registered at',
    certificate: 'Birth certificate',
    born: 'Born',
    mother: 'Mother',
    father: 'Father',
    issued: 'Issued',
    revoked: 'This certificate was revoked. Please contact the commune office.',
    waiting: 'Waiting for the commune to approve',
    needsDocs: 'The commune needs a document',
    needName: "Your baby has no name yet. Add it so the commune can register the birth.",
    babyName: "Baby's full name",
    confirmName: 'Confirm name',
    package: 'NSAF Family Package',
    viewed: 'Who viewed this record',
    refresh: 'Refresh',
    unnamed: 'Your newborn',
    copy: 'Copy code',
    flagged: 'Eligible – payment after registration',
    ready_for_payment: 'Eligible – delivery payment ready',
    paid: 'Eligible – delivery payment paid (demo)',
    not_eligible: 'Not eligible',
    stopped: 'Payments stopped',
    unknown: 'Not checked yet',
    unavailable: 'Cannot reach NSAF right now',
  },
  km: {
    signIn: 'ចូលដោយ CamDigiKey',
    mock: 'អេក្រង់ចូលសាកល្បង។ នេះមិនមែនជា CamDigiKey ពិតទេ។',
    nationalId: 'លេខអត្តសញ្ញាណប័ណ្ណ',
    continue: 'បន្ត',
    code: 'បញ្ចូលលេខកូដ ៦ ខ្ទង់',
    demoCode: 'របៀបសាកល្បង៖ លេខកូដរបស់អ្នកគឺ',
    verify: 'ផ្ទៀងផ្ទាត់',
    back: 'ត្រឡប់ក្រោយ',
    hello: 'សួស្តី',
    signOut: 'ចាកចេញ',
    none: 'មិនទាន់មានកំណើតណាភ្ជាប់នឹងអត្តសញ្ញាណប័ណ្ណរបស់អ្នកទេ។ ទំព័រនេះធ្វើបច្ចុប្បន្នភាពដោយស្វ័យប្រវត្តិ។',
    registeredAt: 'ត្រូវបានចុះបញ្ជីនៅ',
    certificate: 'សំបុត្រកំណើត',
    born: 'កើតថ្ងៃ',
    mother: 'ម្តាយ',
    father: 'ឪពុក',
    issued: 'ចេញថ្ងៃ',
    revoked: 'សំបុត្រនេះត្រូវបានដកហូត។ សូមទាក់ទងសាលាឃុំ/សង្កាត់។',
    waiting: 'កំពុងរង់ចាំការអនុម័តពីឃុំ/សង្កាត់',
    needsDocs: 'ឃុំ/សង្កាត់ត្រូវការឯកសារ',
    needName: 'កូនរបស់អ្នកមិនទាន់មានឈ្មោះទេ។ សូមបញ្ចូលឈ្មោះ ដើម្បីឱ្យឃុំ/សង្កាត់ចុះបញ្ជីកំណើត។',
    babyName: 'ឈ្មោះពេញរបស់ទារក',
    confirmName: 'បញ្ជាក់ឈ្មោះ',
    package: 'កញ្ចប់គ្រួសារ ប.ស.ស',
    viewed: 'អ្នកណាបានមើលកំណត់ត្រានេះ',
    refresh: 'ផ្ទុកឡើងវិញ',
    unnamed: 'ទារកទើបកើតរបស់អ្នក',
    copy: 'ចម្លងលេខកូដ',
    flagged: 'មានសិទ្ធិ – ទូទាត់បន្ទាប់ពីចុះបញ្ជី',
    ready_for_payment: 'មានសិទ្ធិ – ប្រាក់ឧបត្ថម្ភពេលសម្រាលរួចរាល់',
    paid: 'មានសិទ្ធិ – បានទូទាត់រួច (សាកល្បង)',
    not_eligible: 'មិនមានសិទ្ធិ',
    stopped: 'បានផ្អាកការទូទាត់',
    unknown: 'មិនទាន់បានពិនិត្យ',
    unavailable: 'មិនអាចភ្ជាប់ទៅ ប.ស.ស បានទេ',
  },
};
type Words = (typeof TEXT)['en'];

const PACKAGE: Record<string, 'green' | 'amber' | 'gray' | 'red' | 'blue'> = {
  flagged: 'amber',
  ready_for_payment: 'blue',
  paid: 'green',
  not_eligible: 'gray',
  stopped: 'red',
  unknown: 'gray',
  unavailable: 'gray',
};

const PURPOSE: Record<string, string> = {
  CIVIL_REGISTRATION: 'Civil registration',
  FAMILY_PACKAGE_ELIGIBILITY: 'Family Package check',
  VACCINATION_SCHEDULE: 'Vaccination planning',
};

const DEMO_PARENTS = [
  ['000100004521', 'Chan Sreymom (live demo)'],
  ['000100001009', 'Pich Sovanna (registered)'],
  ['000100001014', 'Mao Sreyleak (no name yet)'],
  ['000100001016', 'Ung Theary (twins)'],
];

function Section({ title, icon, action, children }: { title: string; icon?: IconName; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl bg-white p-4 shadow-xs ring-1 ring-slate-200">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          {icon && <Icon name={icon} className="h-4 w-4 text-accent" />}
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function SignIn({ t, onDone }: { t: Words; onDone: (s: { display_name: string; csrf: string }) => void }) {
  const demo = useDemo();
  const [id, setId] = useState('');
  const [challenge, setChallenge] = useState<{ challenge_id: string; demo_otp?: string }>();
  const [otp, setOtp] = useState('');
  const { busy, error, run } = useAction();

  // Demo mode: the live-demo mother's ID is filled in, and the code shown on screen is typed for you.
  useEffect(() => {
    if (demo.demo) setId((v) => v || DEMO_PARENTS[0][0]);
  }, [demo.demo]);

  const start = (e: FormEvent) => {
    e.preventDefault();
    void run('start', async () => {
      const c = await api('/api/registry/parent/start', { body: { national_id: id } });
      setChallenge(c);
      if (c.demo_otp) setOtp(c.demo_otp);
    });
  };
  const verify = (e: FormEvent) => {
    e.preventDefault();
    void run('verify', async () => onDone(await api('/api/registry/parent/verify', { body: { challenge_id: challenge!.challenge_id, otp } })));
  };

  return (
    <div className="space-y-4">
      <div className="pattern overflow-hidden rounded-xl bg-navy p-6 text-center text-white">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/25">
          <Icon name="key" className="h-7 w-7 text-gold" />
        </div>
        <h1 className="text-lg font-bold">{t.signIn}</h1>
        <p className="mx-auto mt-2 inline-block rounded-sm bg-amber-400/90 px-2 py-0.5 text-[11px] font-bold text-navy-dark">{t.mock}</p>
      </div>
      {!challenge ? (
        <form onSubmit={start} className="space-y-3 rounded-xl bg-white p-4 shadow-xs ring-1 ring-slate-200">
          <label className="label">
            {t.nationalId} {demo.demo && id === DEMO_PARENTS[0][0] && <Prefilled />}
            <input className="field font-mono text-lg tracking-wider" inputMode="numeric" autoComplete="off" required pattern="\d{9,12}" value={id} onChange={(e) => setId(e.target.value.replace(/\D/g, '').slice(0, 12))} />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {DEMO_PARENTS.map(([value, label]) => (
              <button key={value} type="button" onClick={() => setId(value)} className={cx('rounded-full border px-2.5 py-1 text-xs transition', id === value ? 'border-accent bg-accent text-white' : 'border-slate-200 text-slate-600 hover:border-accent hover:text-accent')}>
                {label}
              </button>
            ))}
          </div>
          {error && <Alert tone="red">{error}</Alert>}
          <Button type="submit" icon="arrow" busy={busy === 'start'} className="w-full py-3">
            {t.continue}
          </Button>
        </form>
      ) : (
        <form onSubmit={verify} className="space-y-3 rounded-xl bg-white p-4 shadow-xs ring-1 ring-slate-200">
          {challenge.demo_otp && (
            <Alert tone="amber">
              {t.demoCode} <strong className="font-mono text-lg tracking-widest">{challenge.demo_otp}</strong>
            </Alert>
          )}
          <label className="label">
            {t.code}
            <input className="field text-center font-mono text-2xl tracking-[0.5em]" inputMode="numeric" autoComplete="one-time-code" required pattern="\d{6}" autoFocus value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} />
          </label>
          {error && <Alert tone="red">{error}</Alert>}
          <Button type="submit" busy={busy === 'verify'} className="w-full py-3">
            {t.verify}
          </Button>
          <Button variant="ghost" className="w-full" onClick={() => setChallenge(undefined)}>
            {t.back}
          </Button>
        </form>
      )}
    </div>
  );
}

function Child({ child, t, csrf, onChange }: { child: any; t: Words; csrf: string; onChange: () => void }) {
  // These two go through the exchange to other agencies, so they refresh more slowly.
  const pack = usePoll<any>(() => api(`/api/registry/parent/children/${child.id}/family-package`), 8000, [child.id, child.status]);
  const access = usePoll<any>(() => api(`/api/registry/parent/children/${child.id}/access-log`), 15000, [child.id, child.status]);
  const [name, setName] = useState('');
  const [all, setAll] = useState(false);
  const { busy, error, run } = useAction();
  const cert = child.certificate;
  const payment = pack.data?.payment_status as keyof typeof PACKAGE | undefined;
  const entries: any[] = access.data?.items ?? [];

  return (
    <div className="space-y-3">
      {cert && !cert.revoked && (
        <div className="rise flex items-center gap-3 rounded-xl bg-emerald-700 p-4 text-white shadow-sm">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/20">
            <Icon name="check" className="h-5 w-5" strokeWidth={2.8} />
          </span>
          <p className="text-sm">
            <strong>{child.baby_name}</strong> {t.registeredAt} <strong>{child.commune_name}</strong>.
          </p>
        </div>
      )}

      {cert ? (
        <section className="pattern-light overflow-hidden rounded-xl border-2 border-double border-gold/70 bg-white shadow-sm">
          <div className="flex items-center gap-3 border-b-[3px] border-gold bg-navy px-4 py-3 text-white">
            <Emblem className="h-8 w-8" />
            <div>
              <p className="eyebrow text-gold">{t.certificate} · mock</p>
              <p className="text-xl font-bold">{child.baby_name}</p>
            </div>
          </div>
          <div className="flex flex-col items-center gap-3 p-5">
            {cert.revoked && <Alert tone="red">{t.revoked}</Alert>}
            <div className={cx('rounded-lg bg-white p-2 ring-1 ring-slate-200', cert.revoked && 'opacity-20')}>
              <Qr value={cert.qr} size={200} />
            </div>
            <p className="font-mono text-sm tracking-wide text-slate-600">{cert.number}</p>
            <dl className="grid w-full grid-cols-2 gap-x-3 gap-y-2.5 border-t border-gold/30 pt-3 text-sm">
              {[[t.born, date(child.date_of_birth)], [t.issued, date(cert.issued_on)], [t.mother, child.mother_name], [t.father, child.father_name ?? '—']].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{k}</dt>
                  <dd className="font-semibold text-navy">{v}</dd>
                </div>
              ))}
            </dl>
            <CopyButton value={cert.qr}>{t.copy}</CopyButton>
          </div>
        </section>
      ) : (
        <Section title={child.baby_name ?? t.unnamed} icon="baby">
          <p className="text-sm text-slate-600">
            {t.born} {date(child.date_of_birth)} · {child.facility_name}
          </p>
          <div className="mt-2">
            {child.status === 'waiting_for_name' ? (
              <form
                className="space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run('name', async () => {
                    await api(`/api/registry/parent/children/${child.id}/name`, { csrf, body: { name } });
                    onChange();
                  });
                }}
              >
                <Alert tone="amber">{t.needName}</Alert>
                <label className="label">
                  {t.babyName}
                  <input className="field" required minLength={2} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
                </label>
                {error && <Alert tone="red">{error}</Alert>}
                <Button type="submit" busy={busy === 'name'} className="w-full">
                  {t.confirmName}
                </Button>
              </form>
            ) : child.status === 'needs_documents' ? (
              <Alert tone="amber">
                {t.needsDocs}: {child.status_reason}
              </Alert>
            ) : (
              <Pill tone="blue">⏳ {t.waiting}</Pill>
            )}
          </div>
        </Section>
      )}

      <Section title={t.package} icon="wallet">
        <Pill tone={payment ? PACKAGE[payment] : 'gray'}>{payment ? (t[payment as keyof Words] ?? payment) : '…'}</Pill>
      </Section>

      <Section
        title={t.viewed}
        icon="eye"
        action={
          <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-accent" onClick={() => void access.refresh()}>
            <Icon name="refresh" className="h-3.5 w-3.5" /> {t.refresh}
          </button>
        }
      >
        <ol className="relative ml-2 border-l border-slate-200">
          {(all ? entries : entries.slice(0, 5)).map((e, i) => (
            <li key={`${e.accessed_at}-${i}`} className="rise mb-3 ml-4">
              <span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border-2 border-white bg-accent" />
              <p className="text-sm font-semibold">{e.actor}</p>
              <p className="text-sm text-slate-600">{e.action}</p>
              <p className="text-xs text-slate-400">
                {dateTime(e.accessed_at)} · {PURPOSE[e.purpose] ?? e.purpose}
              </p>
            </li>
          ))}
        </ol>
        {entries.length > 5 && (
          <button type="button" className="text-xs font-semibold text-accent" onClick={() => setAll(!all)}>
            {all ? 'Show less' : `Show all ${entries.length}`}
          </button>
        )}
        {access.data?.unavailable?.length > 0 && <p className="text-xs text-amber-700">Could not reach: {access.data.unavailable.join(', ')}</p>}
      </Section>
    </div>
  );
}

function Home({ t, csrf }: { t: Words; csrf: string }) {
  const { data, error, refresh } = usePoll<any>(() => api('/api/registry/parent/children'), 2500);
  const [selected, setSelected] = useState('');
  const items: any[] = data?.items ?? [];
  const child = items.find((c) => c.id === selected) ?? items[0];
  if (error) return <Alert tone="red">{error}</Alert>;
  if (!data) return null;
  if (!child) return <Section title={t.certificate} icon="file"><p className="text-sm text-slate-500">{t.none}</p></Section>;
  return (
    <>
      {items.length > 1 && (
        <div className="flex gap-2 overflow-x-auto">
          {items.map((c) => (
            <button key={c.id} type="button" onClick={() => setSelected(c.id)} className={cx('rounded-full px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap', c.id === child.id ? 'bg-navy text-white' : 'bg-white ring-1 ring-slate-200')}>
              {c.baby_name ?? t.unnamed}
            </button>
          ))}
        </div>
      )}
      <Child key={child.id} child={child} t={t} csrf={csrf} onChange={refresh} />
    </>
  );
}

export default function Parent() {
  const [session, setSession] = useState<{ display_name: string; csrf: string } | null>();
  const [lang, setLang] = useState<'en' | 'km'>(() => (localStorage.getItem('br-lang') === 'km' ? 'km' : 'en'));
  const t = TEXT[lang];
  const load = useCallback(() => api('/api/registry/parent/me').then(setSession, () => setSession(null)), []);

  useEffect(() => {
    document.title = 'Parent — Born Registered';
    void load();
    const out = () => setSession(null);
    window.addEventListener('br:signed-out', out);
    return () => window.removeEventListener('br:signed-out', out);
  }, [load]);

  const change = (l: 'en' | 'km') => {
    localStorage.setItem('br-lang', l);
    setLang(l);
  };

  return (
    <div className="mx-auto min-h-screen max-w-[440px] bg-canvas pb-16 sm:border-x sm:border-slate-200 sm:shadow-sm" lang={lang}>
      <header className="sticky top-0 z-10 border-b-[3px] border-gold bg-navy">
        <div className="bg-navy-dark px-4 py-1 text-center text-[10.5px] text-blue-100">
          <span className="mr-1.5 rounded-sm bg-gold px-1 font-bold text-navy-dark">PROTOTYPE – MOCK DATA</span>
          Not a government service
        </div>
        <div className="flex items-center justify-between px-4 py-3">
          <Link to="/" className="flex items-center gap-2">
            <Emblem className="h-7 w-7" />
            <span className="text-[15px] font-bold text-white">Born Registered</span>
          </Link>
          <div className="flex items-center gap-2">
            <div className="flex overflow-hidden rounded-md ring-1 ring-white/30">
              {(['en', 'km'] as const).map((l) => (
                <button key={l} type="button" onClick={() => change(l)} className={cx('px-2.5 py-1 text-xs font-semibold', lang === l ? 'bg-white text-navy' : 'text-blue-100 hover:bg-white/10')}>
                  {l === 'en' ? 'EN' : 'ខ្មែរ'}
                </button>
              ))}
            </div>
            {session && (
              <button
                type="button"
                aria-label={t.signOut}
                title={t.signOut}
                className="rounded-md p-1.5 text-blue-100 hover:bg-white/10"
                onClick={() => void api('/api/registry/parent/logout', { csrf: session.csrf, method: 'POST' }).finally(() => setSession(null))}
              >
                <Icon name="logout" className="h-[18px] w-[18px]" />
              </button>
            )}
          </div>
        </div>
      </header>
      <main className="space-y-3 p-4">
        {session === null && <SignIn t={t} onDone={setSession} />}
        {session && (
          <>
            <div className="flex items-center gap-3 rounded-xl bg-white p-3 shadow-xs ring-1 ring-slate-200">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent-soft text-accent">
                <Icon name="user" />
              </span>
              <p className="text-sm text-slate-600">
                {t.hello},<br />
                <strong className="text-base text-slate-900">{session.display_name}</strong>
              </p>
            </div>
            <Home t={t} csrf={session.csrf} />
          </>
        )}
      </main>
    </div>
  );
}
