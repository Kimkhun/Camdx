import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useI18n } from '../lib/i18n/index.tsx';
import type { TranslationKey } from '../lib/i18n/index.tsx';
import { CAMDX_URL, SOURCES, SOURCES_INDEX } from '../lib/legal.ts';
import { Alert, Card, PublicPage, cx } from '../lib/ui.tsx';

export default function Sources() {
  const { t } = useI18n();
  const { hash } = useLocation();
  const target = hash.slice(1);

  // The "Legal basis" links point at /sources#<id>: scroll to it and highlight it.
  useEffect(() => {
    if (target) document.getElementById(target)?.scrollIntoView({ block: 'center' });
  }, [target]);

  return (
    <PublicPage title={t('sources.title')} pageTitle={t('sources.pageTitle')} description={t('sources.subtitle')} width="max-w-4xl">
      <Alert tone="amber">{t('sources.disclaimer')}</Alert>
      <ol className="space-y-4">
        {SOURCES.map((s) => (
          <li key={s.id} id={s.id} className="scroll-mt-32">
            <Card className={cx(target === s.id && 'ring-2 ring-primary-500')}>
              <div className="space-y-2">
                <p className="text-xs font-semibold tracking-wide text-[#596579] uppercase">
                  {s.language === 'km' ? t('sources.khmer') : t('sources.unofficial')}
                </p>
                <h2 className="text-lg font-bold text-[#2D3748]">{s.title}</h2>
                <p className="text-sm text-[#4A5568]">
                  {s.issuer} · {s.date}
                </p>
                <p className="text-sm text-[#333333]">
                  <strong>{t('sources.usedFor')}:</strong> {t(`sources.use.${s.id}` as TranslationKey)}
                </p>
                <a
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block text-sm font-semibold break-all text-primary-600 underline underline-offset-2"
                >
                  {t('sources.open')} ↗
                </a>
              </div>
            </Card>
          </li>
        ))}
      </ol>
      <p className="text-sm text-[#4A5568]">{t('sources.notModelled')}</p>
      <p className="text-sm">
        <a href={SOURCES_INDEX} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary-600 underline underline-offset-2">
          {t('sources.indexTitle')} ↗
        </a>
      </p>
      <p className="text-sm">
        <a href={CAMDX_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary-600 underline underline-offset-2">
          {t('sources.camdxTitle')} ↗
        </a>
        <span className="block text-[#4A5568]">{t('sources.camdxNote')}</span>
      </p>
    </PublicPage>
  );
}
