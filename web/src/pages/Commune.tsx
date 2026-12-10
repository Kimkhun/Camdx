import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { api } from '../lib/api.ts';
import { useI18n } from '../lib/i18n/index.tsx';
import type { TranslationKey } from '../lib/i18n/index.tsx';
import {
  AgencyShell,
  Alert,
  Button,
  Card,
  Checkbox,
  CopyButton,
  DatePicker,
  Empty,
  FilterBar,
  Icon,
  Pill,
  Qr,
  Select,
  cx,
  useAction,
  usePoll,
} from '../lib/ui.tsx';
import type { StaffSession, Tone } from '../lib/ui.tsx';

type CommuneTab = 'births' | 'deaths';

const STATUS_META: Record<string, [Tone, TranslationKey]> = {
  new: ['blue', 'commune.statusNew'],
  needs_documents: ['amber', 'commune.statusNeedsDocs'],
  waiting_for_name: ['gray', 'commune.statusWaitingName'],
  registered: ['green', 'commune.statusRegistered'],
};

const REASON_KEYS: Record<'documents' | 'revoke', TranslationKey[]> = {
  documents: ['commune.docReason1', 'commune.docReason2', 'commune.docReason3'],
  revoke: ['commune.revokeReason1', 'commune.revokeReason2'],
};

const khDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Phnom_Penh' });

const FieldPair = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="min-w-0">
    <dt className="text-xs font-semibold text-[#596579]">{label}</dt>
    <dd className="mt-0.5 break-words text-sm font-semibold text-[#1d1d1f]">{children}</dd>
  </div>
);

function CheckChip({ ok, warn, children }: { ok: boolean; warn?: boolean; children: ReactNode }) {
  return (
    <div
      className={cx(
        'flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold',
        ok
          ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
          : warn
            ? 'border-amber-200 bg-amber-50/70 text-amber-900'
            : 'border-red-200 bg-red-50/70 text-red-900',
      )}
    >
      <span
        className={cx(
          'flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-white',
          ok ? 'bg-emerald-600' : warn ? 'bg-amber-500' : 'bg-red-600',
        )}
      >
        <Icon name={ok ? 'check' : warn ? 'info' : 'x'} className="h-2.5 w-2.5" />
      </span>
      <span className="min-w-0">{children}</span>
    </div>
  );
}

function StatusPill({ value, revoked }: { value: string; revoked?: boolean }) {
  const { t } = useI18n();
  if (revoked) return <Pill tone="red">{t('commune.statusRevoked')}</Pill>;
  const meta = STATUS_META[value];
  return <Pill tone={meta?.[0]}>{meta ? t(meta[1]) : value}</Pill>;
}

function Detail({ id, session, onChange }: { id: string; session: StaffSession; onChange: () => void }) {
  const { t, label, formatDate, formatDateTime } = useI18n();
  const { data: r, error: loadError, refresh } = usePoll<any>(() => api(`/api/registry/records/${id}`), 2000, [id]);
  const [reason, setReason] = useState('');
  const [mode, setMode] = useState<'' | 'documents' | 'revoke'>('');
  const [documents, setDocuments] = useState(false);
  const [manual, setManual] = useState(false);
  const [fix, setFix] = useState<null | { baby_name: string; baby_sex: string; date_of_birth: string; reason: string }>(null);
  const { busy, error, run, setError } = useAction();

  useEffect(() => {
    setReason('');
    setMode('');
    setFix(null);
    setDocuments(false);
    setManual(false);
    setError('');
  }, [id, setError]);

  if (loadError) return <Alert tone="red">{loadError}</Alert>;
  if (!r || r.id !== id) {
    return (
      <Card>
        <Empty>{t('common.loading')}</Empty>
      </Card>
    );
  }

  const post = (name: string, path: string, body: object = {}) =>
    run(name, async () => {
      await api(`/api/registry/records/${id}/${path}`, { csrf: session.csrf, body });
      setMode('');
      setReason('');
      await refresh();
      onChange();
    });

  const openMode = (m: 'documents' | 'revoke') => {
    setMode(mode === m ? '' : m);
    setReason(t(REASON_KEYS[m][0]));
  };

  const blocked = !r.baby_name || (r.status === 'needs_documents' && !documents) || (!r.mother_id_verified && !manual);

  return (
    <Card
      title={r.baby_name ?? t('commune.notNamedYet')}
      subtitle={
        <span className="font-mono">
          {r.baby_ref} · {t('commune.prefilledHeading')}
        </span>
      }
      icon="file"
      action={<StatusPill value={r.status} revoked={!!r.revoked_at} />}
    >
      <div className="space-y-6">
        <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
          <CheckChip ok={r.mother_id_verified}>
            {r.mother_id_verified ? t('commune.checkMotherOk') : t('commune.checkMotherFail')}
          </CheckChip>
          <CheckChip ok>{t('commune.checkHospitalOk')}</CheckChip>
          <CheckChip ok={r.has_marriage_certificate} warn>
            {r.has_marriage_certificate ? t('commune.checkMarriageOk') : t('commune.checkMarriageMissing')}
          </CheckChip>
          <CheckChip ok={!!r.baby_name} warn>
            {r.baby_name ? t('commune.checkBabyNamed') : t('commune.checkBabyUnnamed')}
          </CheckChip>
        </div>

        {r.status_reason && r.status !== 'registered' && (
          <Alert tone="amber" title={t('commune.waitingDocsTitle')}>
            {label(r.status_reason)}
          </Alert>
        )}

        <dl className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-4 rounded-xl border border-[#E2E8F0] bg-[#f8fafc] p-4 sm:grid-cols-2">
          <FieldPair label={t('commune.fieldBabyName')}>
            {r.baby_name ?? <span className="font-normal text-[#596579]">{t('commune.notNamedYet')}</span>}
          </FieldPair>
          <FieldPair label={t('commune.fieldSex')}>{r.baby_sex === 'F' ? t('sex.F') : t('sex.M')}</FieldPair>
          <FieldPair label={t('commune.fieldDob')}>
            {formatDateTime(r.born_at)} · {r.weight_grams} {t('hospital.grams')}
          </FieldPair>
          <FieldPair label={t('commune.fieldPlace')}>{label(r.facility_name)}</FieldPair>
          <FieldPair label={t('commune.fieldMother')}>
            {r.mother_name}
            {r.mother_dob && <span className="font-normal text-[#596579]"> · {t('commune.bornLabel', { dob: r.mother_dob })}</span>}
          </FieldPair>
          <FieldPair label={t('commune.fieldMotherId')}>
            <span className="font-mono tracking-wider">{r.mother_national_id}</span>
          </FieldPair>
          <FieldPair label={t('commune.fieldFather')}>
            {r.father_name ?? <span className="font-normal text-[#596579]">{t('commune.notGiven')}</span>}
          </FieldPair>
          <FieldPair label={t('commune.fieldAddress')}>
            {label(r.mother_address, r.mother_address_km)} <span className="font-mono text-xs text-[#596579]">({r.commune_code})</span>
          </FieldPair>
        </dl>

        {r.status !== 'registered' && (
          <div className="space-y-3 border-t border-[#E2E8F0] pt-5">
            {r.status === 'needs_documents' && (
              <Checkbox
                checked={documents}
                onChange={setDocuments}
                className="min-h-[44px] items-center rounded-lg border border-[#E2E8F0] px-3.5 py-2.5 text-sm"
              >
                {t('commune.confirmDocs')}
              </Checkbox>
            )}
            {!r.mother_id_verified && (
              <Checkbox
                checked={manual}
                onChange={setManual}
                className="min-h-[44px] items-center rounded-lg border border-[#E2E8F0] px-3.5 py-2.5 text-sm"
              >
                {t('commune.confirmManualId')}
              </Checkbox>
            )}
            {!r.baby_name && <p className="text-sm text-[#596579]">{t('commune.unlocksAfterName')}</p>}
            <div className="flex flex-wrap gap-2.5">
              <Button
                variant="success"
                icon="check"
                className="px-5"
                busy={busy === 'approve'}
                disabled={blocked}
                onClick={() =>
                  post('approve', 'approve', {
                    documents_confirmed: documents || undefined,
                    manual_id_check_confirmed: manual || undefined,
                  })
                }
              >
                {t('commune.approveBtn')}
              </Button>
              <Button variant="secondary" icon="file" onClick={() => openMode('documents')}>
                {t('commune.requestDocsBtn')}
              </Button>
            </div>
          </div>
        )}

        {r.status === 'registered' && (
          <div className="rise overflow-hidden rounded-xl border border-primary-200 bg-white shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-primary-500 px-5 py-3 text-white">
              <p className="text-xs font-bold tracking-wider uppercase">{t('commune.certHeading')}</p>
              <p className="font-mono text-xs text-primary-100">{r.certificate_number}</p>
            </div>
            <div className="p-4 sm:p-5">
              <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start sm:gap-5">
                <div className={cx('shrink-0 rounded-lg border border-[#E2E8F0] bg-white p-2', r.revoked_at && 'opacity-30')}>
                  <Qr value={r.qr_payload} size={136} />
                </div>
                <div className="w-full min-w-0 flex-1 text-sm">
                  <p className="text-xl font-bold text-[#1d1d1f]">{r.baby_name}</p>
                  <p className="text-[#4A5568]">
                    {t('commune.certBornLine', { date: formatDate(r.born_at), facility: label(r.facility_name) })}
                  </p>
                  <p className="mt-1 text-[#4A5568]">
                    {t('commune.certIssuedLine', { date: formatDate(r.registered_at), commune: label(r.commune_name, r.commune_name_km) })}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <CopyButton value={r.qr_payload} />
                    {!r.revoked_at && (
                      <Button variant="danger" onClick={() => openMode('revoke')}>
                        {t('commune.revokeBtn')}
                      </Button>
                    )}
                  </div>
                </div>
              </div>

              {r.revoked_at && (
                <div className="mt-4 space-y-3">
                  <Alert tone="red" title={t('commune.statusRevoked')}>
                    {r.revoke_reason}
                  </Alert>
                  {!fix ? (
                    <Button
                      icon="file"
                      onClick={() =>
                        setFix({
                          baby_name: r.baby_name ?? '',
                          baby_sex: r.baby_sex,
                          date_of_birth: khDay(r.born_at),
                          reason: t('commune.defaultCorrectionReason'),
                        })
                      }
                    >
                      {t('commune.correctReissueBtn')}
                    </Button>
                  ) : (
                    <div className="rise rounded-xl border border-[#E2E8F0] bg-[#f8fafc] p-4">
                      <p className="mb-3 text-sm text-[#4A5568]">{t('commune.reissueNote')}</p>
                      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
                        <label className="label min-w-0 sm:col-span-3">
                          {t('commune.fieldBabyName')}
                          <input
                            className="field"
                            value={fix.baby_name}
                            maxLength={60}
                            onChange={(e) => setFix({ ...fix, baby_name: e.target.value })}
                          />
                        </label>
                        <div className="min-w-0">
                          <span className="label">{t('commune.fieldSex')}</span>
                          <Select
                            value={fix.baby_sex}
                            onChange={(v) => setFix({ ...fix, baby_sex: v })}
                            options={[
                              { value: 'F', label: t('sex.F') },
                              { value: 'M', label: t('sex.M') },
                            ]}
                            ariaLabel={t('commune.fieldSex')}
                          />
                        </div>
                        <div className="min-w-0 sm:col-span-2">
                          <span className="label">{t('commune.fieldDob')}</span>
                          <DatePicker
                            required
                            value={fix.date_of_birth}
                            onChange={(v) => setFix({ ...fix, date_of_birth: v })}
                            ariaLabel={t('commune.fieldDob')}
                          />
                        </div>
                        <label className="label min-w-0 sm:col-span-3">
                          {t('commune.whatCorrected')}
                          <input
                            className="field"
                            value={fix.reason}
                            maxLength={200}
                            onChange={(e) => setFix({ ...fix, reason: e.target.value })}
                          />
                        </label>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          variant="success"
                          icon="check"
                          busy={busy === 'reissue'}
                          disabled={fix.baby_name.trim().length < 2 || fix.reason.trim().length < 3 || !fix.date_of_birth}
                          onClick={() => post('reissue', 'reissue', fix).then((ok) => ok && setFix(null))}
                        >
                          {t('commune.issueCorrectedBtn')}
                        </Button>
                        <Button variant="ghost" onClick={() => setFix(null)}>
                          {t('common.cancel')}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {r.replaced_certificates?.length > 0 && (
                <ul className="mt-3 space-y-1 text-xs text-[#596579]">
                  {r.replaced_certificates.map((c: any) => (
                    <li key={c.certificate_number}>
                      {t('commune.replaces')} <span className="font-mono line-through">{c.certificate_number}</span> — {c.correction_reason}
                    </li>
                  ))}
                </ul>
              )}

              <p className="mt-4 border-t border-[#E2E8F0] pt-3 text-xs">
                {r.nsaf_notified ? (
                  <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                    <Icon name="check" className="h-3.5 w-3.5" /> {t('commune.nsafTold')}
                  </span>
                ) : (
                  <span className="text-red-700">
                    {t('commune.nsafNotTold')}{' '}
                    <button type="button" className="cursor-pointer font-semibold underline" onClick={() => post('retry', 'retry-nsaf')}>
                      {t('commune.retryNsaf')}
                    </button>
                  </span>
                )}
              </p>
            </div>
          </div>
        )}

        {mode && (
          <div className="rise rounded-xl border border-[#E2E8F0] bg-[#f8fafc] p-4">
            <label className="label">
              {mode === 'revoke' ? t('commune.revokePrompt') : t('commune.docsPrompt')}
              <input className="field" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
            </label>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {REASON_KEYS[mode].map((key) => {
                const s = t(key);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setReason(s)}
                    className={cx(
                      'min-h-[32px] cursor-pointer rounded-full border px-3 py-1 text-xs font-medium',
                      reason === s
                        ? 'border-primary-500 bg-primary-50 text-primary-700'
                        : 'border-[#E2E8F0] bg-white text-[#4A5568] hover:border-primary-500',
                    )}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                variant={mode === 'revoke' ? 'danger' : 'primary'}
                disabled={reason.trim().length < 3}
                busy={busy === mode}
                onClick={() => post(mode, mode === 'revoke' ? 'revoke' : 'needs-documents', { reason })}
              >
                {mode === 'revoke' ? t('commune.confirmRevoke') : t('commune.sendDocsRequest')}
              </Button>
              <Button variant="ghost" onClick={() => setMode('')}>
                {t('common.cancel')}
              </Button>
            </div>
          </div>
        )}

        {error && <Alert tone="red">{error}</Alert>}
      </div>
    </Card>
  );
}

function Births({ session, records }: { session: StaffSession; records: ReturnType<typeof usePoll<any>> }) {
  const { t, label, formatDateTime } = useI18n();
  const [selected, setSelected] = useState('');
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');

  const items: any[] = records.data?.items ?? [];
  const count = (s: string) => items.filter((i) => i.status === s).length;
  const term = query.trim().toLowerCase();
  const shown = items.filter((i) => {
    if (filter !== 'all' && i.status !== filter) return false;
    if (term && !(i.baby_name ?? '').toLowerCase().includes(term) && !i.baby_ref.toLowerCase().includes(term)) return false;
    return true;
  });

  useEffect(() => {
    if (!selected && shown.length > 0) setSelected(shown[0].id);
  }, [selected, shown]);

  return (
    <div className="space-y-4">
      <FilterBar
        value={filter}
        onChange={setFilter}
        items={[
          { key: 'all', label: t('commune.statusAll'), count: items.length },
          ...Object.entries(STATUS_META).map(([k, [tone, labelKey]]) => ({
            key: k,
            label: t(labelKey),
            count: count(k),
            tone,
          })),
        ]}
      />

      {records.error && <Alert tone="red">{records.error}</Alert>}

      <div className="grid min-w-0 grid-cols-1 items-start gap-5 lg:grid-cols-[320px_1fr]">
        <Card title={t('commune.inboxTitle')} icon="commune" flush>
          <div className="border-b border-[#E2E8F0] p-3">
            <div className="relative">
              <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#596579]" />
              <input
                type="search"
                className="field !mt-0 pl-9"
                placeholder={t('commune.searchPlaceholder')}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label={t('commune.searchPlaceholder')}
              />
            </div>
          </div>
          {!shown.length ? (
            <Empty>{t('commune.inboxEmpty')}</Empty>
          ) : (
            <ul className="max-h-[44vh] divide-y divide-[#E2E8F0] overflow-auto lg:max-h-[70vh]">
              {shown.map((i) => (
                <li key={i.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(i.id)}
                    className={cx(
                      'rise flex w-full cursor-pointer items-start justify-between gap-3 border-l-4 px-4 py-3 text-left transition hover:bg-[#f8fafc]',
                      selected === i.id ? 'border-l-primary-500 bg-primary-50 hover:bg-primary-50' : 'border-l-transparent',
                    )}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold text-[#1d1d1f]">
                        {i.baby_name ?? <span className="text-[#596579]">{t('commune.noNameYet')}</span>}
                      </span>
                      <span className="block truncate text-xs text-[#4A5568]">
                        {t('commune.bornAt', { dt: formatDateTime(i.born_at), facility: label(i.facility_name) })}
                      </span>
                      <span className="block font-mono text-xs text-[#596579]">{i.baby_ref}</span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <StatusPill value={i.status} revoked={!!i.revoked_at} />
                      {!i.mother_id_verified && <Pill tone="red">{t('commune.checkIdBadge')}</Pill>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {selected ? (
          <Detail id={selected} session={session} onChange={records.refresh} />
        ) : (
          <Card>
            <Empty icon="arrow">{t('commune.selectPrompt')}</Empty>
          </Card>
        )}
      </div>
    </div>
  );
}

function Deaths({ session, deaths }: { session: StaffSession; deaths: ReturnType<typeof usePoll<any>> }) {
  const { t, label, formatDate } = useI18n();
  const { busy, error, run } = useAction();
  const [message, setMessage] = useState('');

  return (
    <Card title={t('commune.deathsTitle')} icon="file" flush>
      {(message || error) && (
        <div className="space-y-2 p-4 pb-0">
          {message && <Alert tone="green">{message}</Alert>}
          {error && <Alert tone="red">{error}</Alert>}
        </div>
      )}
      {!deaths.data?.items.length ? (
        <Empty>{t('commune.noDeaths')}</Empty>
      ) : (
        <ul className="divide-y divide-[#E2E8F0]">
          {deaths.data.items.map((d: any) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 text-sm sm:px-6">
              <span className="min-w-0 flex-1">
                <strong className="text-[#1d1d1f]">{d.deceased_name}</strong>{' '}
                <span className="ml-1 font-mono text-[#596579]">{d.id_masked}</span>
                <span className="block text-xs text-[#4A5568]">
                  {t('commune.diedLine', { date: formatDate(d.died_on), facility: label(d.facility_name) })}
                </span>
              </span>
              {d.status === 'registered' && d.nsaf_notified && d.idpoor_notified ? (
                <Pill tone="green">{t('commune.deathRegisteredPill')}</Pill>
              ) : (
                <Button
                  icon="check"
                  busy={busy === d.id}
                  onClick={() =>
                    run(d.id, async () => {
                      const r = await api(`/api/registry/deaths/${d.id}/approve`, { csrf: session.csrf, body: {} });
                      setMessage(
                        t('commune.deathApprovedMsg', {
                          stopped: r.payments_stopped,
                          idpoor: r.idpoor_notified ? t('commune.yes') : t('commune.notYet'),
                        }),
                      );
                      await deaths.refresh();
                    })
                  }
                >
                  {d.status === 'registered' ? t('commune.deathSendAgain') : t('commune.deathApproveBtn')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Workspace({
  session,
  tab,
  onCounts,
}: {
  session: StaffSession;
  tab: CommuneTab;
  onCounts: (births: number, deaths: number) => void;
}) {
  const records = usePoll<any>(() => api('/api/registry/records'), 2000);
  const deaths = usePoll<any>(() => api('/api/registry/deaths'), 2500);
  const birthCount = records.data?.items?.length ?? 0;
  const deathCount = deaths.data?.items?.length ?? 0;

  useEffect(() => {
    onCounts(birthCount, deathCount);
  }, [birthCount, deathCount, onCounts]);

  if (tab === 'deaths') return <Deaths session={session} deaths={deaths} />;
  return <Births session={session} records={records} />;
}

export default function Commune() {
  const { t } = useI18n();
  const [tab, setTab] = useState<CommuneTab>('births');
  const [counts, setCounts] = useState<{ births?: number; deaths?: number }>({});
  const handleCounts = useCallback(
    (births: number, deaths: number) =>
      setCounts((prev) => (prev.births === births && prev.deaths === deaths ? prev : { births, deaths })),
    [],
  );

  useEffect(() => {
    document.title = `${t('commune.title')} — ${t('commune.agency')}`;
  }, [t]);

  return (
    <AgencyShell
      base="/api/registry/staff"
      agencyKey="registry"
      systemName={t('commune.agency')}
      systemSub={t('commune.title')}
      accounts={[
        { username: 'registrar.a', label: t('commune.acc1') },
        { username: 'registrar.b', label: t('commune.acc2') },
        { username: 'registrar.c', label: t('commune.acc3') },
      ]}
      navItems={[
        { id: 'births', label: t('commune.tabBirths'), icon: 'baby', count: counts.births },
        { id: 'deaths', label: t('commune.tabDeaths'), icon: 'file', count: counts.deaths },
      ]}
      activeNav={tab}
      onNavChange={(id) => setTab(id as CommuneTab)}
    >
      {(session) => <Workspace session={session} tab={tab} onCounts={handleCounts} />}
    </AgencyShell>
  );
}
