import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useI18n } from '../i18n/index.tsx';
import type { TranslationKey } from '../i18n/index.tsx';
import { cx } from './cx.ts';
import { AgencyCrest, ArchitectureCrest, FlagEn, FlagKm, Icon } from './icons.tsx';
import type { AgencyKey, IconName } from './icons.tsx';

/** Shown on every page: this is a prototype, not a government service. */
export function PrototypeBanner() {
  const { t } = useI18n();
  return (
    <div role="note" className="border-b border-amber-300 bg-amber-50 px-4 py-1.5 text-center text-xs font-semibold text-amber-900">
      {t('banner.text')}
      {' · '}
      <Link to="/sources" className="underline underline-offset-2 hover:text-amber-700">
        {t('banner.sources')}
      </Link>
    </div>
  );
}

/** A small "Legal basis ⓘ" link to the source behind a rule. */
export function LegalBasis({ refs, className }: { refs: { source: string; where: string }; className?: string }) {
  const { t } = useI18n();
  const ref = `${refs.where} (${refs.source})`;
  return (
    <Link
      to={`/sources#${refs.source}`}
      title={t('legal.basisTitle', { ref })}
      aria-label={t('legal.basisTitle', { ref })}
      className={cx('inline-flex shrink-0 items-center gap-0.5 text-[11px] font-semibold whitespace-nowrap text-primary-600 underline-offset-2 hover:underline', className)}
    >
      {t('legal.basis')} <span aria-hidden="true">ⓘ</span>
    </Link>
  );
}

export function BrandWordmark({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <img
      src="/images/born-registered-logo.webp"
      alt={`${t('common.brandName')} ${t('common.brandSub')}`}
      width={832}
      height={149}
      className={cx('h-auto max-w-full', className)}
    />
  );
}

export function BrandLogo({ small }: { small?: boolean }) {
  return (
    <Link to="/" className="inline-flex min-w-0 shrink items-center rounded-md focus-visible:outline-none">
      <BrandWordmark className={small ? 'w-40' : 'w-36 sm:w-52 lg:w-64'} />
    </Link>
  );
}

/** Circular Cambodia / UK flag toggle matching verify.gov.kh. */
export function LanguageSwitcher() {
  const { lang, setLang, t } = useI18n();
  return (
    <div className="flex shrink-0 items-center gap-1" role="group" aria-label="Language">
      <button
        type="button"
        onClick={() => setLang('km')}
        aria-label={t('common.langKmLabel')}
        aria-pressed={lang === 'km'}
        className={cx(
          'inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-md transition md:h-8 md:w-8',
          lang === 'km'
            ? 'border border-[#E2E8F0] bg-white shadow-2xs'
            : 'border border-transparent hover:bg-[#EDF2F7]',
        )}
      >
        <FlagKm />
      </button>
      <button
        type="button"
        onClick={() => setLang('en')}
        aria-label={t('common.langEnLabel')}
        aria-pressed={lang === 'en'}
        className={cx(
          'inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-md transition md:h-8 md:w-8',
          lang === 'en'
            ? 'border border-[#E2E8F0] bg-white shadow-2xs'
            : 'border border-transparent hover:bg-[#EDF2F7]',
        )}
      >
        <FlagEn />
      </button>
    </div>
  );
}

const PORTAL_MENU: { groupKey: TranslationKey; items: { to: string; titleKey: TranslationKey; icon: IconName }[] }[] = [
  {
    groupKey: 'nav.citizensGroup',
    items: [
      { to: '/verify', titleKey: 'portal.verify.title', icon: 'qr' },
      { to: '/parent', titleKey: 'portal.parent.title', icon: 'phone' },
      { to: '/dashboard', titleKey: 'portal.dashboard.title', icon: 'chart' },
    ],
  },
  {
    groupKey: 'nav.staffGroup',
    items: [
      { to: '/hospital', titleKey: 'portal.hospital.title', icon: 'hospital' },
      { to: '/commune', titleKey: 'portal.commune.title', icon: 'commune' },
      { to: '/nsaf', titleKey: 'portal.nsaf.title', icon: 'wallet' },
      { to: '/health', titleKey: 'portal.health.title', icon: 'health' },
      { to: '/exchange', titleKey: 'portal.exchange.title', icon: 'exchange' },
    ],
  },
];

/** Clean white navbar matching verify.gov.kh directly at the top of the viewport. */
export function Navbar({ rightSlot }: { rightSlot?: ReactNode }) {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const [portalsOpen, setPortalsOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const portalsRef = useRef<HTMLDivElement>(null);
  const mobileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPortalsOpen(false);
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (portalsRef.current && !portalsRef.current.contains(e.target as Node)) setPortalsOpen(false);
      if (mobileRef.current && !mobileRef.current.contains(e.target as Node)) setMobileOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPortalsOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const navLinkCls = (target: string) =>
    cx(
      'text-base font-semibold leading-6 transition hover:text-primary-500',
      pathname === target ? 'text-primary-500 underline underline-offset-4' : 'text-[#4A5568]',
    );

  return (
    <header className="sticky top-0 z-40">
      <PrototypeBanner />
      <nav className="relative border-b border-[#E2E8F0] bg-white/95 shadow-2xs backdrop-blur-md" aria-label="Main navigation">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3.5">
          <BrandLogo />
          <div className="flex-1" />

          <div className="hidden items-center gap-8 md:flex">
            <div ref={portalsRef} className="relative">
              <button
                type="button"
                aria-expanded={portalsOpen}
                onClick={() => setPortalsOpen((o) => !o)}
                className="inline-flex cursor-pointer items-center gap-1 text-base font-semibold text-[#4A5568] transition hover:text-primary-500"
              >
                {t('nav.portals')}
                <Icon name="chevronDown" className={cx('h-4 w-4 transition-transform', portalsOpen && 'rotate-180')} />
              </button>
              {portalsOpen && (
                <div className="rise absolute right-0 z-40 mt-3 w-72 rounded-lg border border-[#E2E8F0] bg-white py-2 shadow-md">
                  {PORTAL_MENU.map((group, gi) => (
                    <div key={group.groupKey} className={gi > 0 ? 'mt-1 border-t border-[#E2E8F0] pt-1' : ''}>
                      <p className="px-3.5 py-1.5 text-xs font-semibold tracking-wider text-[#596579] uppercase">
                        {t(group.groupKey)}
                      </p>
                      {group.items.map((item) => (
                        <Link
                          key={item.to}
                          to={item.to}
                          className={cx(
                            'flex items-center gap-2.5 px-3.5 py-2 text-sm font-semibold transition hover:bg-[#EDF2F7]',
                            pathname === item.to ? 'bg-primary-50 text-primary-500' : 'text-[#333333]',
                          )}
                        >
                          <Icon name={item.icon} className="h-4 w-4 shrink-0 text-primary-500" />
                          {t(item.titleKey)}
                        </Link>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <Link to="/verify" className={navLinkCls('/verify')}>
              {t('nav.verify')}
            </Link>
            <Link to="/how-it-works" className={navLinkCls('/how-it-works')}>
              {t('nav.howItWorks')}
            </Link>
            <Link to="/faq" className={navLinkCls('/faq')}>
              {t('nav.faq')}
            </Link>
            <Link to="/sources" className={navLinkCls('/sources')}>
              {t('nav.sources')}
            </Link>
          </div>

          <div className="ml-2 flex shrink-0 items-center gap-1.5 sm:gap-2 md:ml-4">
            <LanguageSwitcher />
            {rightSlot}
            <div ref={mobileRef} className="relative md:hidden">
              <button
                type="button"
                aria-label={mobileOpen ? t('common.closeMenu') : t('common.openMenu')}
                aria-expanded={mobileOpen}
                onClick={() => setMobileOpen((o) => !o)}
                className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-md border border-[#E2E8F0] bg-white text-[#2D3748] hover:bg-[#EDF2F7]"
              >
                <Icon name={mobileOpen ? 'x' : 'menu'} className="h-5 w-5" />
              </button>
              {mobileOpen && (
                <div className="rise absolute right-0 z-40 mt-2 max-h-[80vh] w-64 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-lg border border-[#E2E8F0] bg-white py-2 shadow-md">
                  <Link
                    to="/verify"
                    className="block px-4 py-2.5 text-base font-semibold text-[#4A5568] hover:bg-[#EDF2F7]"
                  >
                    {t('nav.verify')}
                  </Link>
                  <Link
                    to="/how-it-works"
                    className="block px-4 py-2.5 text-base font-semibold text-[#4A5568] hover:bg-[#EDF2F7]"
                  >
                    {t('nav.howItWorks')}
                  </Link>
                  <Link
                    to="/faq"
                    className="block px-4 py-2.5 text-base font-semibold text-[#4A5568] hover:bg-[#EDF2F7]"
                  >
                    {t('nav.faq')}
                  </Link>
                  <Link
                    to="/sources"
                    className="block px-4 py-2.5 text-base font-semibold text-[#4A5568] hover:bg-[#EDF2F7]"
                  >
                    {t('nav.sources')}
                  </Link>
                  {PORTAL_MENU.map((group) => (
                    <div key={group.groupKey} className="mt-1 border-t border-[#E2E8F0] pt-1">
                      <p className="px-4 py-1.5 text-xs font-semibold tracking-wider text-[#596579] uppercase">
                        {t(group.groupKey)}
                      </p>
                      {group.items.map((item) => (
                        <Link
                          key={item.to}
                          to={item.to}
                          className={cx(
                            'flex items-center gap-2.5 px-4 py-2.5 text-sm font-semibold hover:bg-[#EDF2F7]',
                            pathname === item.to ? 'bg-primary-50 text-primary-500' : 'text-[#333333]',
                          )}
                        >
                          <Icon name={item.icon} className="h-4 w-4 text-primary-500" />
                          {t(item.titleKey)}
                        </Link>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </nav>
    </header>
  );
}

export const PARTICIPATING_AGENCIES: { agency: AgencyKey; nameKey: TranslationKey; roleKey: TranslationKey; to?: string }[] = [
  { agency: 'hospital', nameKey: 'footer.sealHospital', roleKey: 'footer.ministryMoh', to: '/hospital' },
  { agency: 'registry', nameKey: 'footer.sealRegistry', roleKey: 'footer.ministryMoi', to: '/commune' },
  { agency: 'nationalId', nameKey: 'footer.sealNationalId', roleKey: 'footer.ministryMoi' },
  { agency: 'nsaf', nameKey: 'footer.sealNsaf', roleKey: 'footer.ministryNsaf', to: '/nsaf' },
  { agency: 'idpoor', nameKey: 'footer.sealIdpoor', roleKey: 'footer.ministryMop' },
  { agency: 'immunization', nameKey: 'footer.sealImmunization', roleKey: 'footer.ministryMoh', to: '/health' },
];

/** Exact 4-band footer for public pages only. */
export function Footer() {
  const { t } = useI18n();
  return (
    <footer className="mt-auto">
      <div className="border-t border-[#E2E8F0] bg-white py-7">
        <div className="mx-auto max-w-7xl space-y-7 px-4">
          <div>
            <p className="mb-3.5 text-sm font-semibold text-[#596579]">{t('footer.poweredBy')}</p>
            <div className="flex flex-wrap items-center gap-6">
              <div className="flex flex-col items-start gap-1">
                <BrandLogo small />
                <p className="text-xs text-[#596579]">{t('footer.archSub1')}</p>
              </div>
              <div className="flex items-center gap-3">
                <ArchitectureCrest kind="camdx" />
                <div>
                  <p className="text-sm font-bold text-[#2D3748]">{t('footer.archTitle2')}</p>
                  <p className="text-xs text-[#596579]">{t('footer.archSub2')}</p>
                </div>
              </div>
            </div>
          </div>

          <div className="border-t border-[#E2E8F0]/70 pt-6">
            <p className="mb-5 text-sm font-semibold text-[#596579]">{t('footer.collaboration')}</p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-6">
              {PARTICIPATING_AGENCIES.map((a) => {
                const inner = (
                  <>
                    <AgencyCrest agency={a.agency} className="h-14 w-14 transition group-hover:scale-105" />
                    <div className="space-y-0.5">
                      <span className="block text-sm font-bold text-[#2D3748] group-hover:text-primary-600">
                        {t(a.nameKey)}
                      </span>
                      <span className="block text-xs text-[#596579]">{t(a.roleKey)}</span>
                    </div>
                  </>
                );
                return a.to ? (
                  <Link key={a.nameKey} to={a.to} className="group flex flex-col items-center gap-2.5 text-center">
                    {inner}
                  </Link>
                ) : (
                  <div key={a.nameKey} className="group flex flex-col items-center gap-2.5 text-center">
                    {inner}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="bg-primary-600 py-6 text-white">
        <div className="mx-auto max-w-7xl space-y-3 px-4 text-sm font-medium">
          <div className="flex items-start gap-3">
            <Icon name="pin" className="mt-0.5 h-5 w-5 shrink-0" />
            <span>{t('footer.address')}</span>
          </div>
          <div className="flex items-start gap-3">
            <Icon name="mail" className="mt-0.5 h-5 w-5 shrink-0" />
            <span>{t('footer.contact')}</span>
          </div>
        </div>
      </div>

      <div className="bg-primary-700 py-4">
        <div className="mx-auto max-w-7xl px-4 text-sm font-medium text-[#CBD5E0]">
          {t('footer.copyright')}
        </div>
      </div>
    </footer>
  );
}

/** Frame for public pages (/verify, /dashboard, /how-it-works, /faq). */
export function PublicPage({
  title,
  pageTitle,
  description,
  children,
  width = 'max-w-7xl',
  hideHeader,
}: {
  title: string;
  pageTitle?: string;
  description?: ReactNode;
  children: ReactNode;
  width?: string;
  hideHeader?: boolean;
}) {
  useEffect(() => {
    document.title = pageTitle ?? `${title} — Born Registered`;
  }, [title, pageTitle]);

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <Navbar />
      <main className={cx('mx-auto w-full min-w-0 flex-1 px-4 py-8 md:py-10', width)}>
        {!hideHeader && (
          <div className="mb-6">
            <h1 className="text-[28px] font-bold leading-tight text-[#333333] md:text-[32px]">{title}</h1>
            {description && <p className="mt-2 max-w-3xl text-base text-[#4A5568]">{description}</p>}
          </div>
        )}
        <div className="space-y-5">{children}</div>
      </main>
      <Footer />
    </div>
  );
}
