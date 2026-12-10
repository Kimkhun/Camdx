import { Link } from 'react-router-dom';
import { useI18n } from '../lib/i18n/index.tsx';
import { Card, Icon, PublicPage } from '../lib/ui.tsx';
import type { IconName } from '../lib/ui.tsx';

export default function HowItWorks() {
  const { t } = useI18n();

  const steps = [
    { image: 'flow-birth.webp', title: t('how.step1Title'), desc: t('how.step1Desc') },
    { image: 'flow-exchange.webp', title: t('how.step2Title'), desc: t('how.step2Desc') },
    { image: 'flow-commune.webp', title: t('how.step3Title'), desc: t('how.step3Desc') },
    { image: 'flow-benefits.webp', title: t('how.step4Title'), desc: t('how.step4Desc') },
    { image: 'flow-parent.webp', title: t('how.step5Title'), desc: t('how.step5Desc') },
  ];

  const pillars: { icon: IconName; title: string; desc: string }[] = [
    { icon: 'shield', title: t('how.pillar1Title'), desc: t('how.pillar1Desc') },
    { icon: 'eye', title: t('how.pillar2Title'), desc: t('how.pillar2Desc') },
    { icon: 'lock', title: t('how.pillar3Title'), desc: t('how.pillar3Desc') },
  ];

  return (
    <PublicPage title={t('how.title')} pageTitle={t('how.pageTitle')}>
      {/* Narrative prose matching verify.gov.kh/how-it-works */}
      <div className="max-w-4xl space-y-4 text-base leading-relaxed text-[#333333]">
        <p>{t('how.p1')}</p>
        <p>{t('how.p2')}</p>
        <p>{t('how.p3')}</p>
        <p>{t('how.p4')}</p>
      </div>

      {/* 5-step registration flow */}
      <Card title={t('how.stepsTitle')} icon="exchange">
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {steps.map((s) => (
            <li key={s.image} className="flex items-start gap-4 rounded-lg border border-[#E2E8F0] bg-[#f8fafc] p-4 lg:flex-col">
              <img
                src={`/images/${s.image}`}
                alt=""
                width={240}
                height={251}
                loading="lazy"
                className="aspect-square w-20 shrink-0 rounded-full object-cover lg:w-full"
              />
              <div>
                <h3 className="text-base font-bold text-[#2D3748]">{s.title}</h3>
                <p className="mt-1 text-sm text-[#4A5568]">{s.desc}</p>
              </div>
            </li>
          ))}
        </ol>
      </Card>

      {/* 3 security pillars */}
      <Card title={t('how.pillarsTitle')} icon="shield">
        <div className="grid gap-4 md:grid-cols-3">
          {pillars.map((p) => (
            <div key={p.title} className="flex gap-3 rounded-md border border-[#E2E8F0] bg-white p-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary-50 text-primary-500">
                <Icon name={p.icon} className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-base font-bold text-[#2D3748]">{p.title}</h3>
                <p className="mt-1 text-sm text-[#4A5568]">{p.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <div className="flex flex-wrap gap-3 pt-2">
        <Link
          to="/verify"
          className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-primary-500 px-5 py-2 text-base font-semibold text-white transition hover:bg-primary-600 md:min-h-[40px]"
        >
          {t('home.heroPrimaryCta')}
        </Link>
        <Link
          to="/hospital"
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#E2E8F0] bg-white px-5 py-2 text-base font-semibold text-[#2D3748] transition hover:bg-[#EDF2F7] md:min-h-[40px]"
        >
          {t('home.heroSecondaryCta')}
          <Icon name="arrow" className="h-4 w-4" />
        </Link>
      </div>
    </PublicPage>
  );
}
