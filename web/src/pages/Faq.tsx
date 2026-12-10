import { useI18n } from '../lib/i18n/index.tsx';
import { Accordion, PublicPage } from '../lib/ui.tsx';

export default function Faq() {
  const { t } = useI18n();

  const items = [
    { id: 'q1', question: t('faq.q1'), answer: t('faq.a1') },
    { id: 'q2', question: t('faq.q2'), answer: t('faq.a2') },
    { id: 'q3', question: t('faq.q3'), answer: t('faq.a3') },
    { id: 'q4', question: t('faq.q4'), answer: t('faq.a4') },
    { id: 'q5', question: t('faq.q5'), answer: t('faq.a5') },
    { id: 'q6', question: t('faq.q6'), answer: t('faq.a6') },
    { id: 'q7', question: t('faq.q7'), answer: t('faq.a7') },
  ];

  return (
    <PublicPage title={t('faq.title')} pageTitle={t('faq.pageTitle')}>
      <Accordion items={items} />
    </PublicPage>
  );
}
