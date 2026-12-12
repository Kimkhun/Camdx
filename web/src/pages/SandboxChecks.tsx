// Registrar's document checklist from the organizer's CamDX sandbox (feature D). Shown under our own legal
// checklist, never replacing it. One row per category; any ONE accepted document is enough.
import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.ts';
import { useI18n } from '../lib/i18n/index.tsx';
import type { TranslationKey } from '../lib/i18n/index.tsx';
import { Button, DataSourceBadge, SandboxTag, cx } from '../lib/ui.tsx';

type Evidence = Record<string, any> & { kind: string; ok: boolean; source: 'moi_sandbox' | 'moh_sandbox' | 'our_hospital'; checked_at: string; via?: 'live' | 'cache' };
type Row = { category: 'mother_identity' | 'residence' | 'paternity' | 'birth_proof'; status: 'ok' | 'warning' | 'info' | 'missing'; evidence: Evidence[] };
type Checks = {
  data_source: 'sandbox' | 'local'; offline: boolean; snapshot_date: string | null; available: boolean;
  mother?: { person_id: string; full_name: string; full_name_kh: string | null };
  rows?: Row[]; service_requirements?: string[];
};

const MARK: Record<Row['status'], string> = { ok: '✅', warning: '⚠️', info: 'ℹ️', missing: '❌' };
const TONE: Record<Row['status'], string> = {
  ok: 'border-emerald-200 bg-emerald-50/60',
  warning: 'border-amber-300 bg-amber-50/70',
  info: 'border-sky-200 bg-sky-50/60',
  missing: 'border-red-200 bg-red-50/60',
};
const DOC_TYPES: Record<string, TranslationKey> = {
  NATIONAL_ID: 'sbx.doc.NATIONAL_ID', PASSPORT: 'sbx.doc.PASSPORT', FAMILY_BOOK: 'sbx.doc.FAMILY_BOOK', RESIDENCE_BOOK: 'sbx.doc.RESIDENCE_BOOK',
};

function EvidenceLine({ e }: { e: Evidence }) {
  const { t, formatDate, formatDateTime } = useI18n();
  const doc = (type: string) => (DOC_TYPES[type] ? t(DOC_TYPES[type]) : type);
  const status = (s: string) => s.toLowerCase().replace('_', ' ');
  let text: string;
  switch (e.kind) {
    case 'identity_document':
    case 'residence_document':
      text = t('sbx.ev.document', { type: doc(e.document_type), ref: e.document_ref, status: status(e.status) });
      if (e.lost_report) text += ' · ' + t('sbx.ev.lostReport', { date: formatDate(e.lost_report.reported_at), status: status(e.lost_report.status) });
      break;
    case 'residence':
      text = t('sbx.ev.residence', { area: e.area_name ?? '—', since: formatDate(e.since) });
      break;
    case 'marriage':
      text = t('sbx.ev.marriage', { id: e.record_id, spouse: e.spouse_name ?? '—', date: e.registered_on ? formatDate(e.registered_on) : '—', cert: e.certificate_ref ?? '—' });
      break;
    case 'not_married':
      text = t('sbx.ev.notMarried');
      break;
    case 'our_notice':
      text = t('sbx.ev.ourNotice', { no: e.tracking_number ?? '—' });
      break;
    case 'sandbox_notice':
      text = t('sbx.ev.sandboxNotice', { id: e.notice_id, status: status(e.status), child: e.child_id });
      break;
    case 'application':
      text = t('sbx.ev.application', { id: e.application_id, status: status(e.status) });
      break;
    default:
      text = e.kind;
  }
  const source = e.source === 'our_hospital' ? t('sbx.src.hospital') : e.source === 'moh_sandbox' ? t('sbx.src.moh') : t('sbx.src.moi');
  return (
    <li className="flex flex-wrap items-baseline gap-x-2 text-xs text-[#4A5568]">
      <span className={cx(!e.ok && 'font-semibold text-amber-800')}>{e.ok ? '•' : '⚠️'} {text}</span>
      <span className="text-[#596579]">
        — {source}
        {e.source !== 'our_hospital' && <SandboxTag />}
        {' · '}
        {t('sbx.checkedAt', { at: formatDateTime(e.checked_at) })}
        {e.via === 'cache' && ` · ${t('sbx.fromCache')}`}
      </span>
    </li>
  );
}

export function SandboxChecks({ id }: { id: string }) {
  const { t, label } = useI18n();
  const [checks, setChecks] = useState<Checks>();
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setBusy(true);
    api(`/api/registry/records/${id}/sandbox-checks`)
      .then(setChecks)
      .catch(() => setChecks(undefined))
      .finally(() => setBusy(false));
  }, [id]);
  useEffect(() => {
    setChecks(undefined);
    load();
  }, [load]);

  if (!checks) return null;
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex flex-wrap items-center gap-2 text-sm font-bold text-[#1d1d1f]">
          {t('sbx.title')} <SandboxTag /> <DataSourceBadge info={checks} />
        </h3>
        {checks.available && (
          <Button variant="ghost" className="text-xs" icon="refresh" busy={busy} onClick={load}>
            {t('sbx.recheck')}
          </Button>
        )}
      </div>
      {!checks.available ? (
        <p className="rounded-lg border border-[#E2E8F0] bg-[#f8fafc] px-3.5 py-2.5 text-xs text-[#596579]">
          {checks.data_source === 'sandbox' ? t('sbx.notInSandbox') : t('sbx.unavailable')}
        </p>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-[#596579]">
            {t('sbx.mother', { name: label(checks.mother!.full_name, checks.mother!.full_name_kh ?? undefined), id: checks.mother!.person_id })} ·{' '}
            {t('sbx.snapshot', { date: checks.snapshot_date ?? '' })}
          </p>
          <ul className="space-y-2">
            {checks.rows!.map((row) => (
              <li key={row.category} className={cx('rounded-lg border px-3.5 py-2.5', TONE[row.status])}>
                <p className="text-sm font-semibold text-[#1d1d1f]">
                  {MARK[row.status]} {t(`sbx.cat.${row.category}` as TranslationKey)}
                  <span className="ml-2 text-xs font-normal text-[#596579]">{t(`sbx.accepts.${row.category}` as TranslationKey)}</span>
                </p>
                {row.evidence.length ? (
                  <ul className="mt-1 space-y-0.5">
                    {/* A met row shows only what met it. Lost or expired documents matter only when nothing valid exists. */}
                    {row.evidence.filter((e) => row.status !== 'ok' || e.ok).map((e, i) => <EvidenceLine key={i} e={e} />)}
                  </ul>
                ) : (
                  <p className="mt-1 text-xs text-red-700">{t('sbx.nothingFound')}</p>
                )}
              </li>
            ))}
          </ul>
          {!!checks.service_requirements?.length && (
            <p className="text-xs text-[#596579]">
              <span className="font-semibold">{t('sbx.requirements')}</span> {checks.service_requirements.join(', ')} <SandboxTag />
            </p>
          )}
        </div>
      )}
    </div>
  );
}
