import type { ReactNode } from 'react';
import { useI18n } from '../i18n/index.tsx';
import type { TranslationKey } from '../i18n/index.tsx';
import { cx } from './cx.ts';
import { LegalBasis } from './layout.tsx';

export type DocStatus = 'verified' | 'review' | 'not_required' | 'missing';
export type ChecklistRow = {
  category: string;
  status: DocStatus;
  via: string | null;
  accepted: string[];
  legal: { source: string; where: string };
  /** When a ✅ or 📷 row was met (source and time are shown together). */
  at?: string | null;
};

const MARK: Record<DocStatus, string> = { verified: '✅', review: '📷', not_required: '➖', missing: '⚠️' };
const TONE: Record<DocStatus, string> = {
  verified: 'border-emerald-200 bg-emerald-50/60',
  review: 'border-sky-200 bg-sky-50/60',
  not_required: 'border-[#E2E8F0] bg-[#f8fafc]',
  missing: 'border-amber-300 bg-amber-50/70',
};

/**
 * One row per document category. Any ONE accepted document meets a category, so a missing row lists the options
 * joined by "or", never "and".
 */
export function DocChecklist({
  rows,
  registered,
  extra,
}: {
  rows: ChecklistRow[];
  /** After registration a missing document is shown as "not provided": it no longer asks for anything. */
  registered?: boolean;
  /** Extra content under a row, e.g. the parent's upload form for a missing category. */
  extra?: (row: ChecklistRow) => ReactNode;
}) {
  const { t, formatDateTime } = useI18n();
  const tr = (key: string) => t(key as TranslationKey);
  return (
    <ul className="space-y-2">
      {rows.map((row) => {
        const shown: DocStatus = registered && row.status === 'missing' ? 'not_required' : row.status;
        const statusText = registered && row.status === 'missing' ? t('doc.status.notProvided') : tr(`doc.status.${row.status}`);
        return (
          <li key={row.category} className={cx('rounded-lg border px-3.5 py-2.5 text-sm', TONE[shown])}>
            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
              <p className="min-w-0 font-semibold text-[#1d1d1f]">
                <span aria-hidden="true" className="mr-1.5">{registered && row.status === 'missing' ? '➖' : MARK[row.status]}</span>
                {tr(`doc.cat.${row.category}`)}
                <span className="ml-2 font-normal text-[#4A5568]">· {statusText}</span>
              </p>
              <LegalBasis refs={row.legal} />
            </div>
            {row.via && (
              <p className="mt-1 text-xs text-[#4A5568]">
                {tr(`doc.via.${row.via}`)}
                {row.at && <span className="text-[#596579]"> · {formatDateTime(row.at)}</span>}
              </p>
            )}
            {row.status === 'missing' && !registered && (
              <div className="mt-1.5 text-xs text-[#4A5568]">
                <span className="font-semibold">{t('doc.anyOne')}</span>{' '}
                {row.accepted.map((d) => tr(`doc.type.${d}`)).join(` ${t('doc.or')} `)}
              </div>
            )}
            {extra?.(row)}
          </li>
        );
      })}
    </ul>
  );
}
