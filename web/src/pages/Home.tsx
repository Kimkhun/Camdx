import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../lib/i18n/index.tsx';
import { AgencyCrest, ArchitectureCrest, BrandWordmark, FeatureGlyph, Footer, Icon, Navbar, PARTICIPATING_AGENCIES } from '../lib/ui.tsx';

function PortalCopy({ who, title, description }: { who?: string; title: string; description?: string }) {
  return (
    <div>
      {who && <p className="mb-1 text-xs font-bold tracking-wide">{who}</p>}
      <h3 className="text-2xl font-bold leading-tight tracking-tight lg:text-[27px]">{title}</h3>
      {description && <p className="mt-2 text-sm leading-relaxed">{description}</p>}
    </div>
  );
}

function PortalAction({ label, className }: { label: string; className: string }) {
  return (
    <span className={`mt-4 inline-flex min-h-10 items-center gap-2 rounded-md px-4 py-2 text-sm font-semibold ${className}`}>
      {label}
      <Icon name="arrow" className="h-4 w-4 shrink-0 motion-safe:transition-transform motion-safe:group-hover:translate-x-1" />
    </span>
  );
}

function PortalPhoto({ name, className }: { name: string; className: string }) {
  return <img src={`/images/${name}.webp`} alt="" loading="lazy" className={`w-full shrink-0 object-cover ${className}`} />;
}

function AgencyHub() {
  const { t } = useI18n();

  return (
    <figure className="flex flex-1 flex-col justify-center rounded-2xl border border-border bg-surface px-4 py-4">
      <div className="relative isolate mx-auto w-full max-w-72">
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-1/6 inset-y-8 -z-10">
          <div className="absolute inset-y-0 left-1/2 w-px bg-primary-200" />
          <div className="absolute inset-x-0 top-0 h-6 rounded-b-xl border-x border-b border-primary-200" />
          <div className="absolute inset-x-0 bottom-0 h-6 rounded-t-xl border-x border-t border-primary-200" />
        </div>
        <ul className="grid grid-cols-3 grid-rows-[2.5rem_3rem_2.5rem] justify-items-center gap-y-4">
          {PARTICIPATING_AGENCIES.map(({ agency, nameKey }, index) => (
            <li key={agency} className={index < 3 ? 'row-start-1' : 'row-start-3'}>
              <span aria-hidden="true">
                <AgencyCrest agency={agency} className="h-10 w-10" />
              </span>
              <span className="sr-only">{t(nameKey)}</span>
            </li>
          ))}
        </ul>
        <div className="absolute top-1/2 left-1/2 flex w-44 max-w-[80%] -translate-1/2 items-center justify-center rounded-lg border border-primary-200 bg-primary-50 px-3 py-2.5 sm:w-48">
          <BrandWordmark />
        </div>
      </div>
      <figcaption className="mt-2 text-center text-sm text-ink-secondary">{t('footer.archSub1')}</figcaption>
    </figure>
  );
}

export default function Home() {
  const { t } = useI18n();

  useEffect(() => {
    document.title = t('home.pageTitle');
  }, [t]);

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <Navbar />

      {/* Band 1: Clean #FFFFFF Hero matching verify.gov.kh */}
      <section className="bg-white">
        <div className="mx-auto max-w-7xl px-4 py-8 md:py-12">
          <div className="flex flex-col items-start gap-3 px-0 py-2 md:px-4">
            <h1 className="max-w-[560px] text-[30px] font-bold leading-[1.33] text-[#333333] md:text-[36px] md:leading-[1.2]">
              {t('home.heroTitle')}
            </h1>
            <p className="max-w-[700px] text-base leading-relaxed text-[#333333]">{t('home.heroSubtitle')}</p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Link
                to="/verify"
                className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-primary-500 px-4 py-2 text-base font-semibold leading-[1.2] text-white transition-all duration-200 ease-in-out hover:bg-primary-600 active:scale-[0.98] active:bg-primary-700 md:min-h-[40px]"
              >
                {t('home.heroPrimaryCta')}
              </Link>
              <Link
                to="/hospital"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#E2E8F0] bg-white px-4 py-2 text-base font-semibold leading-[1.2] text-[#2D3748] transition-all duration-200 ease-in-out hover:bg-[#EDF2F7] active:scale-[0.98] md:min-h-[40px]"
              >
                {t('home.heroSecondaryCta')}
                <Icon name="arrow" className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Band 2: Tinted Ice-Blue (#f2f8fc) 3-column value strip matching verify.gov.kh */}
      <section className="bg-primary-50">
        <div className="mx-auto flex max-w-7xl flex-col items-center gap-8 px-4 py-10">
          <h2 className="max-w-[700px] text-center text-[24px] font-bold leading-[1.33] text-[#4A5568] md:text-[30px] md:leading-[1.2]">
            {t('home.featuresHeading')}
          </h2>

          <div className="stagger-children grid w-full max-w-4xl gap-10 md:grid-cols-3 md:gap-14">
            {[
              { glyph: 'doc' as const, title: t('home.feature1Title'), desc: t('home.feature1Desc') },
              { glyph: 'zoom' as const, title: t('home.feature2Title'), desc: t('home.feature2Desc') },
              { glyph: 'check' as const, title: t('home.feature3Title'), desc: t('home.feature3Desc') },
            ].map((item) => (
              <div key={item.title} className="flex flex-col items-center gap-3 text-center">
                <FeatureGlyph kind={item.glyph} className="h-16 w-16 text-primary-500" />
                <h3 className="text-xl font-bold text-[#2D3748]">{item.title}</h3>
                <p className="max-w-[260px] text-base text-[#4A5568]">{item.desc}</p>
              </div>
            ))}
          </div>

          <Link
            to="/verify"
            className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-primary-500 px-5 py-2 text-base font-semibold leading-[1.2] text-white transition-all duration-200 ease-in-out hover:bg-primary-600 active:scale-[0.98] active:bg-primary-700 md:min-h-[40px]"
          >
            {t('home.featuresCta')}
          </Link>
        </div>
      </section>

      <section aria-labelledby="citizen-services" className="bg-white">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:py-16">
          <div className="mb-7 max-w-3xl">
            <h2 id="citizen-services" className="text-3xl font-bold tracking-tight text-ink-strong">
              {t('home.citizensHeading')}
            </h2>
            <p className="mt-2 text-base leading-relaxed text-ink-secondary">{t('home.citizensNote')}</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-12">
            <Link
              to="/verify"
              className="group relative isolate flex min-h-72 flex-col justify-end overflow-hidden rounded-2xl bg-primary-500 p-6 text-white min-[480px]:justify-center sm:col-span-2 lg:col-span-6 lg:min-h-[340px] lg:p-8"
            >
              <div aria-hidden="true" className="pointer-events-none absolute -top-16 -right-24 -z-10 size-80 rounded-full border-[42px] border-primary-300/20 lg:-right-18 lg:size-96" />
              <img
                src="/images/verify-certificate.webp"
                alt=""
                width={400}
                height={406}
                loading="lazy"
                className="mb-4 h-24 w-auto self-end object-contain motion-safe:transition-transform motion-safe:group-hover:scale-105 min-[480px]:absolute min-[480px]:top-1/2 min-[480px]:right-7 min-[480px]:mb-0 min-[480px]:h-auto min-[480px]:w-[32%] min-[480px]:-translate-y-1/2"
              />
              <div className="min-[480px]:max-w-[60%]">
                <PortalCopy who={t('portal.verify.who')} title={t('portal.verify.title')} description={t('portal.verify.desc')} />
                <PortalAction label={t('home.heroPrimaryCta')} className="bg-white text-primary-700" />
              </div>
            </Link>

            <Link to="/parent" className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-surface text-ink-strong lg:col-span-3">
              <PortalPhoto name="home-parent" className="h-44 object-[center_45%]" />
              <div className="flex flex-1 flex-col items-start justify-between p-6">
                <PortalCopy who={t('portal.parent.who')} title={t('portal.parent.title')} description={t('portal.parent.desc')} />
                <PortalAction label={t('common.open')} className="bg-primary-50 text-primary-700" />
              </div>
            </Link>

            <Link to="/dashboard" className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-surface text-ink-strong lg:col-span-3">
              <div aria-hidden="true" className="relative grid h-44 shrink-0 place-items-center overflow-hidden bg-primary-50">
                <span className="absolute bottom-[-5rem] size-64 rounded-full border border-primary-200" />
                <span className="absolute bottom-[-7rem] size-80 rounded-full border border-primary-200" />
                <span className="relative grid size-24 -rotate-8 place-items-center rounded-2xl bg-white text-primary-500 shadow-sm motion-safe:transition-transform motion-safe:group-hover:rotate-0">
                  <Icon name="chart" className="h-14 w-14" />
                </span>
              </div>
              <div className="flex flex-1 flex-col items-start justify-between p-6">
                <PortalCopy who={t('portal.dashboard.who')} title={t('portal.dashboard.title')} description={t('portal.dashboard.desc')} />
                <PortalAction label={t('common.open')} className="bg-primary-50 text-primary-700" />
              </div>
            </Link>
          </div>
        </div>
      </section>

      <section aria-labelledby="agency-portals" className="bg-primary-50 text-ink-strong">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:py-16">
          <div className="mb-7 max-w-3xl">
            <h2 id="agency-portals" className="text-3xl font-bold tracking-tight">
              {t('home.staffHeading')}
            </h2>
            <p className="mt-2 text-base leading-relaxed text-ink-secondary">{t('home.staffNote')}</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Link to="/hospital" className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-surface">
              <PortalPhoto name="home-hospital" className="h-52 object-[center_36%]" />
              <div className="flex flex-1 flex-col items-start justify-between p-6">
                <PortalCopy who={t('portal.hospital.who')} title={t('portal.hospital.title')} description={t('portal.hospital.desc')} />
                <PortalAction label={t('home.launchSystem')} className="bg-primary-50 text-primary-700" />
              </div>
            </Link>

            <Link
              to="/exchange"
              className="group relative isolate flex flex-col justify-end overflow-hidden rounded-2xl border border-border bg-primary-100 sm:min-h-[360px] lg:col-span-2 lg:justify-center lg:p-6"
            >
              <PortalPhoto name="home-exchange" className="h-52 object-[center_43%] sm:absolute sm:inset-0 sm:-z-10 sm:h-full sm:object-[66%_center]" />
              <div className="m-3 flex flex-col items-start rounded-xl bg-surface p-5 sm:max-w-[19rem] lg:m-0 lg:p-6 xl:max-w-[21rem]">
                <ArchitectureCrest kind="camdx" className="mb-3 size-12 p-1.5" />
                <PortalCopy who={t('portal.exchange.who')} title={t('portal.exchange.title')} description={t('portal.exchange.desc')} />
                <PortalAction label={t('home.openConsole')} className="bg-primary-500 text-white" />
              </div>
            </Link>

            <Link to="/commune" className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-surface p-4">
              <PortalPhoto name="home-commune" className="h-48 rounded-xl object-[center_36%]" />
              <div className="flex flex-1 flex-col items-start justify-between px-2 pt-4 pb-2">
                <PortalCopy who={t('portal.commune.who')} title={t('portal.commune.title')} description={t('portal.commune.desc')} />
                <PortalAction label={t('home.launchSystem')} className="bg-primary-50 text-primary-700" />
              </div>
            </Link>

            <div className="flex flex-col gap-4">
              <AgencyHub />
              <Link to="/nsaf" className="group flex flex-1 flex-col items-start justify-center rounded-2xl border border-border bg-surface p-6">
                <div className="flex items-center gap-3">
                  <AgencyCrest agency="nsaf" className="h-11 w-11" />
                  <PortalCopy title={t('portal.nsaf.title')} />
                </div>
                <p className="mt-3 text-sm leading-relaxed">{t('portal.nsaf.desc')}</p>
                <PortalAction label={t('home.launchSystem')} className="bg-primary-50 text-primary-700" />
              </Link>
            </div>

            <div className="flex flex-col gap-4 sm:col-span-2 lg:col-span-1">
              <div className="rounded-2xl border border-border bg-surface px-4 py-3">
                <p className="mb-2 text-sm font-semibold">{t('footer.collaboration')}</p>
                <ul className="grid grid-cols-6 justify-items-center gap-1">
                  {PARTICIPATING_AGENCIES.map(({ agency }) => (
                    <li key={agency} className="flex">
                      <AgencyCrest agency={agency} className="h-8 w-8" />
                    </li>
                  ))}
                </ul>
              </div>
              <Link to="/health" className="group relative isolate flex min-h-[304px] flex-1 flex-col justify-end overflow-hidden rounded-2xl border border-border bg-primary-100 p-3">
                <PortalPhoto name="home-health" className="absolute inset-0 -z-10 h-full object-[center_32%]" />
                <div className="rounded-xl bg-surface p-4">
                  <PortalCopy title={t('portal.health.title')} description={t('portal.health.desc')} />
                  <PortalAction label={t('home.launchSystem')} className="bg-primary-50 text-primary-700" />
                </div>
              </Link>
            </div>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
