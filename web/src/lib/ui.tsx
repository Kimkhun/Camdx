import QRCode from 'qrcode';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, FormEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, api } from './api.ts';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

// ───────────────────────── Icons (drawn here, no icon library) ─────────────────────────
const PATHS = {
  hospital: 'M4 21V6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v15M2 21h20M12 8v6M9 11h6M9.5 21v-3.5h5V21',
  commune: 'M3 21h18M4 10h16M12 3l8 5H4l8-5zM6 10v8M10 10v8M14 10v8M18 10v8',
  wallet: 'M3 7a2 2 0 0 1 2-2h12v4M3 7v10a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2zM16 14h.5',
  health: 'M12 20s-7-4.4-7-9.6A4 4 0 0 1 12 8a4 4 0 0 1 7 2.4C19 15.6 12 20 12 20zM9 12h2v-2h2v2h2v2h-2v2h-2v-2H9z',
  phone: 'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2v2M18 14h2v2',
  exchange: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM5 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM19 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM5 17a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM19 17a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM6.5 6.5l3.3 3.3M17.5 6.5l-3.3 3.3M6.5 17.5l3.3-3.3M17.5 17.5l-3.3-3.3',
  chart: 'M4 20V11M10 20V5M16 20v-6M2 20h20',
  lock: 'M6 11h12v10H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11M12 15v2',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3zM8.5 12l2.5 2.5 4.5-5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  x: 'M6 6l12 12M18 6L6 18',
  logout: 'M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 21a7.5 7.5 0 0 1 15 0',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  file: 'M6 2h9l5 5v15H6zM14 2v6h6M9 13h6M9 17h6',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  alert: 'M12 3.5l9.5 17h-19L12 3.5zM12 10v4.5M12 17.5h.01',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v6M12 7.5h.01',
  key: 'M14.5 3a6.5 6.5 0 1 1-5.9 9.2L3 18v3h3v-2h2v-2h2l1.3-1.3A6.5 6.5 0 0 1 14.5 3zM16 8h.01',
  baby: 'M12 3a4 4 0 0 1 4 4v1a4 4 0 0 1-8 0V7a4 4 0 0 1 4-4zM6 21v-2a6 6 0 0 1 12 0v2M10.5 8h.01M13.5 8h.01',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 10.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
  paste: 'M9 4h6v3H9zM7 5H5v16h14V5h-2M9 12h6M9 16h4',
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name, className = 'h-5 w-5', strokeWidth = 1.8 }: { name: IconName; className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

// ───────────────────────── Demo settings ─────────────────────────
// The web server answers /demo.json. Only when DEMO_MODE=true does it include the demo password,
// so sign-in forms can be filled in during a pitch. With DEMO_MODE off, nothing is filled in.
type DemoConfig = { demo: boolean; password?: string };
let demoConfig: Promise<DemoConfig> | undefined;
export function useDemo() {
  const [config, setConfig] = useState<DemoConfig>({ demo: false });
  useEffect(() => {
    demoConfig ??= fetch('/demo.json', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : { demo: false }))
      .catch(() => ({ demo: false }));
    void demoConfig.then(setConfig);
  }, []);
  return config;
}

// ───────────────────────── Frame ─────────────────────────
export function MockBadge() {
  return (
    <div className="pointer-events-none fixed right-3 bottom-3 z-50 inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50/95 px-3 py-1 text-xs font-semibold text-amber-900 shadow-sm backdrop-blur">
      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
      Prototype – mock data
    </div>
  );
}

/** The thin strip above every page, like the "beta" banner on a government site. */
export function PrototypeBanner() {
  return (
    <div className="bg-navy-dark text-[11.5px] text-blue-100">
      <div className="mx-auto flex max-w-[1500px] items-center gap-2 px-4 py-1.5">
        <span className="shrink-0 rounded-sm bg-gold px-1.5 py-px text-[10px] font-bold tracking-wider whitespace-nowrap text-navy-dark uppercase">Prototype – mock data</span>
        <span className="truncate">CamDX Hackathon 2026 demonstration · not a government service · every record is fictional</span>
      </div>
    </div>
  );
}

export function Emblem({ className = 'h-9 w-9' }: { className?: string }) {
  return <img src="/icon.svg" alt="" className={className} />;
}

export function Logo({ small, light }: { small?: boolean; light?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <Emblem className={small ? 'h-7 w-7' : 'h-9 w-9'} />
      <span className="leading-tight">
        <span className={cx('block font-bold tracking-tight', small ? 'text-[15px]' : 'text-base', light ? 'text-white' : 'text-navy')}>Born Registered</span>
        <span className={cx('block text-[11px]', light ? 'text-blue-200' : 'text-slate-500')}>Birth registration exchange</span>
      </span>
    </Link>
  );
}

/** Navy header used on every page. */
export function Masthead({ wide, children }: { wide?: boolean; children?: ReactNode }) {
  return (
    <header>
      <PrototypeBanner />
      <div className="border-b-[3px] border-gold bg-navy">
        <div className={cx('mx-auto flex flex-wrap items-center justify-between gap-3 px-4 py-3', wide ? 'max-w-[1500px]' : 'max-w-6xl')}>
          <Logo light />
          {children}
        </div>
      </div>
    </header>
  );
}

export function Footer({ wide }: { wide?: boolean }) {
  return (
    <footer className="mt-10 border-t border-slate-200 bg-white">
      <div className={cx('mx-auto flex flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-slate-500', wide ? 'max-w-[1500px]' : 'max-w-6xl')}>
        <div className="flex items-center gap-2">
          <Emblem className="h-5 w-5" />
          <span>Born Registered · prototype for the CamDX Hackathon 2026 · mock data only</span>
        </div>
        <nav className="flex gap-4">
          <Link to="/" className="hover:text-accent">All services</Link>
          <Link to="/verify" className="hover:text-accent">Verify a certificate</Link>
          <Link to="/dashboard" className="hover:text-accent">Statistics</Link>
        </nav>
      </div>
    </footer>
  );
}

/** Frame for public pages (verifier, statistics). */
export function PublicPage({ title, description, icon, children, width = 'max-w-6xl' }: { title: string; description: ReactNode; icon: IconName; children: ReactNode; width?: string }) {
  useEffect(() => {
    document.title = `${title} — Born Registered`;
  }, [title]);
  return (
    <div className="flex min-h-screen flex-col">
      <Masthead />
      <div className="border-b border-slate-200 bg-white">
        <div className={cx('mx-auto flex items-start gap-4 px-4 py-6', width)}>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
            <Icon name={icon} className="h-6 w-6" />
          </span>
          <div>
            <p className="eyebrow text-slate-400">Public service</p>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">{description}</p>
          </div>
        </div>
      </div>
      <main className={cx('mx-auto w-full flex-1 space-y-4 px-4 py-6', width)}>{children}</main>
      <Footer />
    </div>
  );
}

// ───────────────────────── Building blocks ─────────────────────────
export function Button({ variant = 'primary', busy, icon, className, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'success'; busy?: boolean; icon?: IconName }) {
  const styles = {
    primary: 'bg-accent text-white shadow-sm hover:bg-accent-dark',
    success: 'bg-emerald-700 text-white shadow-sm hover:bg-emerald-800',
    secondary: 'border border-slate-300 bg-white text-slate-800 shadow-xs hover:border-slate-400 hover:bg-slate-50',
    danger: 'border border-red-300 bg-white text-red-700 hover:bg-red-50',
    ghost: 'text-accent hover:bg-accent-soft',
  };
  return (
    <button
      type="button"
      {...props}
      disabled={props.disabled || busy}
      className={cx('inline-flex items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50', styles[variant], className)}
    >
      {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : icon && <Icon name={icon} className="h-4 w-4" strokeWidth={2.2} />}
      {children}
    </button>
  );
}

export function Card({ title, icon, action, children, className, flush }: { title?: ReactNode; icon?: IconName; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cx('overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs', className)}>
      {(title || action) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-5 py-3">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-slate-900">
            {icon && <Icon name={icon} className="h-[18px] w-[18px] text-accent" />}
            {title}
          </h2>
          {action}
        </header>
      )}
      <div className={flush ? '' : 'p-5'}>{children}</div>
    </section>
  );
}

const tones = {
  blue: 'bg-accent-soft text-accent-dark ring-blue-200',
  green: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-900 ring-amber-200',
  red: 'bg-red-50 text-red-800 ring-red-200',
  gray: 'bg-slate-100 text-slate-600 ring-slate-200',
};
const dots = { blue: 'bg-accent', green: 'bg-emerald-600', amber: 'bg-amber-500', red: 'bg-red-600', gray: 'bg-slate-400' };
const bars = { blue: 'border-l-accent', green: 'border-l-emerald-600', amber: 'border-l-amber-500', red: 'border-l-red-600', gray: 'border-l-slate-300' };
export type Tone = keyof typeof tones;

export function Pill({ tone = 'gray', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ring-inset', tones[tone])}>
      <span className={cx('h-1.5 w-1.5 rounded-full', dots[tone])} />
      {children}
    </span>
  );
}

export function Alert({ tone = 'blue', title, children }: { tone?: Tone; title?: ReactNode; children?: ReactNode }) {
  const icon: IconName = tone === 'green' ? 'check' : tone === 'red' ? 'alert' : tone === 'amber' ? 'alert' : 'info';
  return (
    <div role={tone === 'red' ? 'alert' : 'status'} className={cx('rise flex gap-2.5 rounded-md border-l-4 px-3.5 py-2.5 text-sm ring-1 ring-inset', tones[tone], bars[tone])}>
      <Icon name={icon} className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.2} />
      <div>
        {title && <p className="font-semibold">{title}</p>}
        {children}
      </div>
    </div>
  );
}

export function Stat({ label, value, tone = 'gray', active, onClick }: { label: string; value: ReactNode; tone?: Tone; active?: boolean; onClick?: () => void }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cx('rounded-lg border border-l-4 bg-white px-4 py-3 text-left shadow-xs transition', bars[tone], active ? 'border-accent ring-2 ring-accent/20' : 'border-slate-200', onClick && 'hover:border-slate-300 hover:shadow-sm')}
    >
      <div className="text-2xl font-bold text-slate-900 tabular-nums">{value}</div>
      <div className="text-xs font-medium text-slate-500">{label}</div>
    </Tag>
  );
}

export const Empty = ({ children, icon = 'file' }: { children: ReactNode; icon?: IconName }) => (
  <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-slate-500">
    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-400">
      <Icon name={icon} />
    </span>
    {children}
  </div>
);

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-max border-collapse">
        <thead className="border-b border-slate-200 bg-slate-50">
          <tr>
            {head.map((h, i) => (
              <th key={`${h}-${i}`} className="th">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

/** Small "Filled in for the demo" marker shown next to prefilled fields. */
export const Prefilled = () => (
  <span className="ml-1.5 rounded-sm bg-amber-100 px-1 py-px align-middle text-[10px] font-semibold tracking-wide text-amber-800 uppercase">demo</span>
);

/** Loads data now and then every `ms` milliseconds, so screens update during the demo. */
export function usePoll<T>(load: () => Promise<T>, ms: number, deps: unknown[] = []) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const loader = useRef(load);
  loader.current = load;
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const mine = ++generation.current;
    try {
      const result = await loader.current();
      if (mine === generation.current) {
        setData(result);
        setError('');
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) window.dispatchEvent(new Event('br:signed-out'));
      else if (mine === generation.current) setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    setData(undefined);
    void refresh();
    if (!ms) return;
    const timer = setInterval(refresh, ms);
    return () => clearInterval(timer);
  }, [ms, refresh, ...deps]);
  return { data, error, refresh };
}

/** Runs a button action with a busy flag and an error message. */
export function useAction() {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const run = useCallback(async (name: string, action: () => Promise<unknown>) => {
    setBusy(name);
    setError('');
    try {
      await action();
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) window.dispatchEvent(new Event('br:signed-out'));
      setError((e as Error).message);
      return false;
    } finally {
      setBusy('');
    }
  }, []);
  return { busy, error, run, setError };
}

export type StaffSession = { display_name: string; scope_label: string; scope: string; csrf: string };
type Account = { username: string; label: string };

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');

/** Sign-in gate plus page frame for a staff portal. */
export function StaffPortal({ base, title, agency, subtitle, icon, accounts, facts = [], wide, children }: {
  base: string;
  title: string;
  agency: string;
  subtitle: string;
  icon: IconName;
  accounts: Account[];
  facts?: string[];
  wide?: boolean;
  children: (session: StaffSession) => ReactNode;
}) {
  const [session, setSession] = useState<StaffSession | null>();
  const [username, setUsername] = useState(accounts[0].username);
  const [password, setPassword] = useState('');
  const demo = useDemo();
  const { busy, error, run, setError } = useAction();

  useEffect(() => {
    if (demo.password) setPassword((p) => p || demo.password!);
  }, [demo.password]);

  useEffect(() => {
    api<StaffSession>(`${base}/me`).then(setSession, () => setSession(null));
    const out = () => {
      setSession(null);
      setError('Your session ended after 15 minutes. Please sign in again.');
    };
    window.addEventListener('br:signed-out', out);
    return () => window.removeEventListener('br:signed-out', out);
  }, [base, setError]);

  useEffect(() => {
    document.title = `${title} — Born Registered`;
  }, [title]);

  const signIn = (e: FormEvent) => {
    e.preventDefault();
    void run('login', async () => setSession(await api<StaffSession>(`${base}/login`, { body: { username, password } })));
  };

  if (session === undefined) return <MockBadge />;

  if (!session) {
    return (
      <div className="flex min-h-screen flex-col">
        <PrototypeBanner />
        <div className="grid flex-1 lg:grid-cols-[5fr_6fr]">
          <aside className="pattern relative hidden flex-col justify-between border-r-4 border-gold bg-navy p-10 text-white lg:flex">
            <Logo light />
            <div className="max-w-md">
              <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20">
                <Icon name={icon} className="h-7 w-7" />
              </span>
              <p className="eyebrow mt-6 text-gold">{agency}</p>
              <h1 className="mt-1 text-3xl font-bold tracking-tight">{title}</h1>
              <p className="mt-3 text-blue-100">{subtitle}</p>
              <ul className="mt-8 space-y-3 text-sm text-blue-100">
                {[...facts, 'Sessions end after 15 minutes of use', 'Every request is checked on the server and logged'].map((f) => (
                  <li key={f} className="flex gap-2.5">
                    <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-gold" strokeWidth={2.4} />
                    {f}
                  </li>
                ))}
              </ul>
            </div>
            <p className="text-xs text-blue-200/70">Prototype for the CamDX Hackathon 2026. Not connected to any real government system.</p>
          </aside>

          <main className="flex flex-col items-center justify-center gap-6 p-6">
            <div className="lg:hidden">
              <Logo />
            </div>
            <div className="w-full max-w-md">
              <div className="mb-5 lg:hidden">
                <p className="eyebrow text-accent">{agency}</p>
                <h1 className="text-2xl font-bold">{title}</h1>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-7 shadow-sm">
                <div className="mb-5 flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent-soft text-accent">
                    <Icon name="lock" />
                  </span>
                  <div>
                    <h2 className="text-lg font-semibold">Staff sign-in</h2>
                    <p className="text-xs text-slate-500">Authorised personnel only</p>
                  </div>
                </div>
                <form onSubmit={signIn} className="space-y-4">
                  <fieldset>
                    <legend className="label">Account</legend>
                    <div className="mt-1.5 space-y-2">
                      {accounts.map((a) => (
                        <label key={a.username} className={cx('flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2.5 transition', username === a.username ? 'border-accent bg-accent-soft ring-1 ring-accent' : 'border-slate-300 hover:border-slate-400')}>
                          <input type="radio" name="account" className="sr-only" checked={username === a.username} onChange={() => setUsername(a.username)} />
                          <span className={cx('flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold', username === a.username ? 'bg-accent text-white' : 'bg-slate-100 text-slate-500')}>
                            <Icon name="user" className="h-4 w-4" />
                          </span>
                          <span className="flex-1">
                            <span className="block font-mono text-sm font-semibold">{a.username}</span>
                            <span className="block text-xs text-slate-500">{a.label}</span>
                          </span>
                          {username === a.username && <Icon name="check" className="h-4 w-4 text-accent" strokeWidth={2.6} />}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <label className="label">
                    Password {demo.password && password === demo.password && <Prefilled />}
                    <input className="field" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                  </label>
                  {error && <Alert tone="red">{error}</Alert>}
                  <Button type="submit" busy={busy === 'login'} icon="arrow" className="w-full py-2.5">
                    Sign in
                  </Button>
                </form>
                <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
                  {demo.password ? 'Demo mode: the password is filled in for you. Turn DEMO_MODE off and it never is.' : 'Password: DEMO_PASSWORD in your .env file.'}
                </p>
              </div>
              <Link to="/" className="mt-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-accent">
                ← All services
              </Link>
            </div>
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Masthead wide={wide}>
        <div className="flex items-center gap-3">
          <div className="hidden text-right sm:block">
            <p className="text-sm font-semibold text-white">{session.display_name}</p>
            <p className="text-[11px] text-blue-200">{session.scope_label}</p>
          </div>
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-sm font-bold text-white ring-1 ring-white/25">{initials(session.display_name)}</span>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-md border border-white/25 px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-white/10"
            onClick={() => void run('logout', async () => {
              await api(`${base}/logout`, { csrf: session.csrf, method: 'POST' });
              setSession(null);
            })}
          >
            <Icon name="logout" className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </Masthead>
      <div className="border-b border-slate-200 bg-white">
        <div className={cx('mx-auto flex flex-wrap items-center gap-3 px-4 py-4', wide ? 'max-w-[1500px]' : 'max-w-6xl')}>
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent-soft text-accent">
            <Icon name={icon} className="h-[22px] w-[22px]" />
          </span>
          <div className="flex-1">
            <p className="eyebrow text-slate-400">{agency}</p>
            <h1 className="text-xl font-bold tracking-tight">{title}</h1>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
            <Icon name="shield" className="h-3.5 w-3.5" strokeWidth={2.2} /> Access limited to: {session.scope_label}
          </span>
        </div>
      </div>
      <main className={cx('mx-auto w-full flex-1 space-y-5 px-4 py-6', wide ? 'max-w-[1500px]' : 'max-w-6xl')}>{children(session)}</main>
      <Footer wide={wide} />
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="flex gap-1 border-b border-slate-200" role="tablist">
      {options.map(([key, label]) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={value === key}
          onClick={() => onChange(key)}
          className={cx('-mb-px border-b-2 px-4 py-2.5 text-sm font-semibold transition', value === key ? 'border-accent text-accent' : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800')}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function Qr({ value, size = 180 }: { value: string; size?: number }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    void QRCode.toDataURL(value, { width: size * 2, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#061c42' } }).then(setSrc);
  }, [value, size]);
  return src ? <img src={src} width={size} height={size} alt="Certificate QR code" /> : <div style={{ width: size, height: size }} />;
}

export function CopyButton({ value, children = 'Copy code' }: { value: string; children?: ReactNode }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      window.prompt('Copy this code', value); // clipboard is blocked on plain-HTTP phone access
    }
    setDone(true);
    setTimeout(() => setDone(false), 1500);
  };
  return (
    <Button variant="secondary" icon={done ? 'check' : 'copy'} onClick={copy}>
      {done ? '✓' : children}
    </Button>
  );
}
