import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../api.ts';
import { useI18n } from '../i18n/index.tsx';
import type { TranslationKey } from '../i18n/index.tsx';
import { cx } from './cx.ts';
import { useAction, useDemo, useScrollToTopOnChange } from './hooks.ts';
import { AgencyCrest, ArchitectureCrest, Icon } from './icons.tsx';
import type { AgencyKey, IconName } from './icons.tsx';
import { LanguageSwitcher, PrototypeBanner } from './layout.tsx';
import { Alert, Button, Prefilled } from './primitives.tsx';

export type StaffSession = { display_name: string; scope_label: string; scope_label_km?: string; scope: string; csrf: string };
type Account = { username: string; label: string };

export type AgencyNavItem = {
  id: string;
  label: string;
  icon: IconName;
  count?: number;
  /** The count is still loading: show a placeholder, never a misleading 0. */
  loading?: boolean;
};

const SYSTEM_SWITCHER: { to: string; titleKey: TranslationKey; emblem: AgencyKey | 'exchange' }[] = [
  { to: '/hospital', titleKey: 'hospital.agency', emblem: 'hospital' },
  { to: '/commune', titleKey: 'commune.agency', emblem: 'registry' },
  { to: '/nsaf', titleKey: 'nsaf.agency', emblem: 'nsaf' },
  { to: '/health', titleKey: 'health.agency', emblem: 'immunization' },
  { to: '/exchange', titleKey: 'exchange.agency', emblem: 'exchange' },
];

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');

function SystemEmblem({ agencyKey, size = 'md' }: { agencyKey: AgencyKey | 'exchange'; size?: 'xs' | 'sm' | 'md' }) {
  if (agencyKey === 'exchange') {
    const exchangeCls = size === 'xs' ? 'h-6 w-6 p-1' : size === 'sm' ? 'h-10 w-10 p-1.5' : 'h-14 w-14 p-2';
    return <ArchitectureCrest kind="camdx" className={exchangeCls} />;
  }
  const agencyCls = size === 'xs' ? 'h-6 w-6' : size === 'sm' ? 'h-10 w-10' : 'h-14 w-14';
  return <AgencyCrest agency={agencyKey} className={agencyCls} />;
}

/**
 * Standalone Apple macOS/iPadOS Workstation Shell for agency backend portals.
 * Intentionally separate from the Born Registered public Navbar and Footer.
 */
export function AgencyShell({
  base,
  agencyKey,
  systemName,
  systemSub,
  accounts,
  navItems,
  activeNav,
  onNavChange,
  toolbarAction,
  children,
}: {
  base: string;
  agencyKey: AgencyKey | 'exchange';
  systemName: string;
  systemSub: string;
  accounts: Account[];
  navItems: AgencyNavItem[];
  activeNav: string;
  onNavChange: (id: string) => void;
  toolbarAction?: ReactNode;
  children: (session: StaffSession) => ReactNode;
}) {
  const { t, label } = useI18n();
  const { pathname } = useLocation();
  const [session, setSession] = useState<StaffSession | null>();
  const [username, setUsername] = useState(accounts[0].username);
  const [password, setPassword] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileDrawer, setMobileDrawer] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const switcherRef = useRef<HTMLDivElement>(null);
  const demo = useDemo();
  const { busy, error, run, setError } = useAction();

  useEffect(() => {
    if (demo.password) setPassword((p) => p || demo.password!);
  }, [demo.password]);

  useEffect(() => {
    api<StaffSession>(`${base}/me`).then(setSession, () => setSession(null));
    const out = () => {
      setSession(null);
      setError(t('common.sessionExpired'));
    };
    window.addEventListener('br:signed-out', out);
    return () => window.removeEventListener('br:signed-out', out);
  }, [base, setError, t]);

  useEffect(() => {
    document.title = systemName;
  }, [systemName]);

  useScrollToTopOnChange(activeNav);
  useScrollToTopOnChange(Boolean(session), (wasSignedIn, isSignedIn) => !wasSignedIn && isSignedIn);

  useEffect(() => {
    if (!switcherOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(e.target as Node)) setSwitcherOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [switcherOpen]);

  const signIn = (e: FormEvent) => {
    e.preventDefault();
    void run('login', async () => setSession(await api<StaffSession>(`${base}/login`, { body: { username, password } })));
  };

  if (session === undefined) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f5f5f7] text-sm text-[#596579]">
        {t('common.loading')}
      </div>
    );
  }

  /* Calm Apple-style centered authentication gate */
  if (!session) {
    return (
      <div className="flex min-h-screen flex-col bg-[#f5f5f7]">
        <PrototypeBanner />
        <div className="flex items-center justify-between px-4 py-3 sm:px-6">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-semibold text-[#4A5568] hover:bg-black/[0.04] hover:text-[#1d1d1f]"
          >
            ← {t('shell.publicPortal')}
          </Link>
          <LanguageSwitcher />
        </div>

        <main className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center px-4 pb-14">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-xs sm:p-8">
            <div className="mb-6 flex flex-col items-center text-center">
              <SystemEmblem agencyKey={agencyKey} />
              <p className="mt-3 text-xs font-semibold tracking-wider text-primary-600 uppercase">{systemSub}</p>
              <h1 className="mt-1 text-2xl font-bold text-[#1d1d1f]">{systemName}</h1>
            </div>

            <form onSubmit={signIn} className="space-y-4">
              <fieldset>
                <legend className="label">{t('common.account')}</legend>
                <div className="mt-2 space-y-2">
                  {accounts.map((a) => (
                    <label
                      key={a.username}
                      className={cx(
                        'flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 transition',
                        username === a.username
                          ? 'border-primary-500 bg-primary-50/70 ring-1 ring-primary-500'
                          : 'border-[#E2E8F0] hover:border-[#CBD5E0] hover:bg-[#f8f9fb]',
                      )}
                    >
                      <input
                        type="radio"
                        name="account"
                        className="sr-only"
                        checked={username === a.username}
                        onChange={() => setUsername(a.username)}
                      />
                      <span
                        className={cx(
                          'flex h-8 w-8 shrink-0 items-center justify-center rounded-full',
                          username === a.username ? 'bg-primary-500 text-white' : 'bg-[#EDF2F7] text-[#4A5568]',
                        )}
                      >
                        <Icon name="user" className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-mono text-sm font-semibold text-[#1d1d1f]">{a.username}</span>
                        <span className="block text-xs text-[#596579]">{a.label}</span>
                      </span>
                      {username === a.username && <Icon name="check" className="h-4 w-4 text-primary-500" />}
                    </label>
                  ))}
                </div>
              </fieldset>

              <label className="label">
                {t('common.password')} {demo.password && password === demo.password && <Prefilled />}
                <input
                  className="field"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </label>

              {error && <Alert tone="red">{error}</Alert>}

              <Button type="submit" busy={busy === 'login'} icon="arrow" className="w-full rounded-xl">
                {t('common.signIn')}
              </Button>
            </form>
          </div>
        </main>
      </div>
    );
  }

  const activeItem = navItems.find((n) => n.id === activeNav) ?? navItems[0];
  const scopeLabel = agencyKey === 'nsaf' && session.scope === 'national'
    ? t('nsaf.nationalScope')
    : label(session.scope_label, session.scope_label_km);

  const sidebarContent = (
    <div className="flex h-full flex-col p-3">
      {/* Elevated Brand & Workspace Identity Card */}
      <div className="flex items-center gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-3 shadow-2xs">
        <SystemEmblem agencyKey={agencyKey} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold tracking-tight text-[#1d1d1f]">{systemName}</p>
          <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs font-medium text-[#596579]">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />
            <span className="truncate">{agencyKey === 'exchange' ? systemSub : scopeLabel}</span>
          </p>
        </div>
      </div>

      {/* Grouped Navigation Items */}
      <nav className="mt-5 flex-1 space-y-1.5" aria-label={systemName}>
        <p className="px-2.5 pb-1 text-[11px] font-bold tracking-[0.08em] text-[#64748b] uppercase">
          {t('shell.workspace')}
        </p>
        {navItems.map((item) => {
          const active = item.id === activeNav;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavChange(item.id);
                setMobileDrawer(false);
              }}
              className={cx(
                'group flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-semibold transition-all duration-200 ease-in-out active:scale-[0.99]',
                active
                  ? 'bg-gradient-to-r from-[#014f99] to-[#025eab] text-white shadow-sm'
                  : 'text-[#333333] hover:bg-white hover:text-[#1d1d1f] hover:shadow-2xs',
              )}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <span
                  className={cx(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors duration-200 ease-in-out',
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-white text-primary-600 ring-1 ring-[#E2E8F0]/90 group-hover:ring-primary-200',
                  )}
                >
                  <Icon name={item.icon} className="h-4 w-4" />
                </span>
                <span className="truncate">{item.label}</span>
              </span>
              {item.loading && (
                <span
                  role="status"
                  aria-label={t('common.loading')}
                  className={cx('h-4 w-7 animate-pulse rounded-full', active ? 'bg-white/30' : 'bg-[#e6ebf2]')}
                />
              )}
              {!item.loading && item.count !== undefined && (
                <span
                  className={cx(
                    'rounded-full px-2 py-0.5 text-xs font-bold tabular-nums',
                    active ? 'bg-white/20 text-white' : 'bg-[#e6ebf2] text-[#4A5568]',
                  )}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Elevated Bottom Operator & System Switcher Card */}
      <div className="mt-4 space-y-2.5 rounded-2xl border border-[#E2E8F0] bg-white p-2.5 shadow-2xs">
        <div className="flex items-center justify-between gap-2 px-1 pt-0.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#014f99] to-[#025eab] text-xs font-bold text-white shadow-2xs">
              {initials(session.display_name)}
            </span>
            <span className="truncate text-xs font-bold text-[#1d1d1f]">{label(session.display_name)}</span>
          </div>
          <button
            type="button"
            title={t('common.signOut')}
            aria-label={t('common.signOut')}
            onClick={() =>
              void run('logout', async () => {
                await api(`${base}/logout`, { csrf: session.csrf, method: 'POST' });
                setSession(null);
              })
            }
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#596579] transition-colors duration-150 ease-in-out hover:bg-red-50 hover:text-red-700"
          >
            <Icon name="logout" className="h-4 w-4" />
          </button>
        </div>

        <div ref={switcherRef} className="relative border-t border-[#E2E8F0]/80 pt-2">
          <button
            type="button"
            onClick={() => setSwitcherOpen((o) => !o)}
            className="flex min-h-[36px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl bg-[#f5f6f8] px-3 py-1.5 text-xs font-semibold text-[#333333] transition-colors duration-150 ease-in-out hover:bg-[#edf1f7] hover:text-[#1d1d1f]"
          >
            <span className="flex items-center gap-2">
              <Icon name="swap" className="h-4 w-4 text-primary-600" />
              {t('shell.switchSystem')}
            </span>
            <Icon
              name="chevronDown"
              className={cx('h-4 w-4 text-[#596579] transition-transform duration-200 ease-in-out', switcherOpen && 'rotate-180')}
            />
          </button>

          {switcherOpen && (
            <div className="pop-in-up absolute right-0 bottom-full left-0 z-50 mb-2 rounded-2xl border border-[#E2E8F0] bg-white p-1.5 shadow-xl">
              {SYSTEM_SWITCHER.map((s) => {
                const activeSys = pathname === s.to;
                return (
                  <Link
                    key={s.to}
                    to={s.to}
                    onClick={() => setSwitcherOpen(false)}
                    className={cx(
                      'flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors duration-150 ease-in-out hover:bg-[#f2f5f9]',
                      activeSys ? 'bg-primary-50 text-primary-700' : 'text-[#333333]',
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <SystemEmblem agencyKey={s.emblem} size="xs" />
                      <span className="truncate">{t(s.titleKey)}</span>
                    </span>
                    {activeSys && <Icon name="check" className="h-3.5 w-3.5 shrink-0 text-primary-600" />}
                  </Link>
                );
              })}
              <div className="my-1 border-t border-[#E2E8F0]" />
              <Link
                to="/"
                onClick={() => setSwitcherOpen(false)}
                className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-[#4A5568] transition-colors duration-150 ease-in-out hover:bg-[#f2f5f9]"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#f2f4f7] text-[#596579]">
                  <Icon name="qr" className="h-3.5 w-3.5" />
                </span>
                {t('shell.publicPortal')}
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#f5f5f7]">
      {/* Desktop Collapsible Apple Sidebar */}
      {sidebarOpen && (
        <aside className="hidden w-[264px] shrink-0 border-r border-[#E2E8F0] bg-[#f4f6f9] lg:block">
          <div className="sticky top-0 h-screen">{sidebarContent}</div>
        </aside>
      )}

      {/* Mobile Slide-Over Sidebar Drawer */}
      {mobileDrawer && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            aria-hidden="true"
            className="fade-in fixed inset-0 bg-black/35"
            onClick={() => setMobileDrawer(false)}
          />
          <aside className="drawer-in relative z-10 h-full w-72 max-w-[85vw] border-r border-[#E2E8F0] bg-[#f4f6f9] shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        <PrototypeBanner />
        {/* Single Integrated Sticky macOS-style Toolbar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white/95 px-4 backdrop-blur-md lg:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileDrawer(true)}
              aria-label={t('common.openMenu')}
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-[#4A5568] transition-colors duration-150 ease-in-out hover:bg-[#EDF2F7] lg:hidden"
            >
              <Icon name="menu" className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setSidebarOpen((o) => !o)}
              aria-label={t('shell.toggleSidebar')}
              title={t('shell.toggleSidebar')}
              className="hidden h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-[#4A5568] transition-colors duration-150 ease-in-out hover:bg-[#EDF2F7] lg:flex"
            >
              <Icon name="sidebar" className="h-5 w-5" />
            </button>
            <h1 className="truncate text-lg font-bold text-[#1d1d1f]">{activeItem?.label ?? systemName}</h1>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {toolbarAction}
            <LanguageSwitcher />
          </div>
        </header>

        <main className="mx-auto w-full min-w-0 max-w-[1200px] flex-1 p-4 sm:p-6 lg:p-8">
          <div key={activeNav} className="page-enter min-w-0 w-full space-y-5">
            {children(session)}
          </div>
        </main>
      </div>
    </div>
  );
}
