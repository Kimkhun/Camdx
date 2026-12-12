import { useCallback, useEffect, useRef, useState } from 'react';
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
  DocChecklist,
  Empty,
  FilterBar,
  Icon,
  LegalBasis,
  Pill,
  Qr,
  Select,
  SandboxTag,
  cx,
  useAction,
  usePoll,
} from '../lib/ui.tsx';
import type { ChecklistRow, StaffSession, Tone } from '../lib/ui.tsx';
import { LEGAL } from '../lib/legal.ts';
import { SandboxChecks } from './SandboxChecks.tsx';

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

const NATIONALITY = ['khmer', 'undetermined'] as const;
type RecordFields = { mother_nationality: string; father_nationality: string; father_dob: string; mother_place_of_birth: string; father_place_of_birth: string };
const emptyRecord = (): RecordFields => ({ mother_nationality: '', father_nationality: '', father_dob: '', mother_place_of_birth: '', father_place_of_birth: '' });

const khDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Phnom_Penh' });

const FieldPair = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="min-w-0">
    <dt className="text-xs font-semibold text-[#596579]">{label}</dt>
    <dd className="mt-0.5 break-words text-sm font-semibold text-[#1d1d1f]">{children}</dd>
  </div>
);

function StatusPill({ value, revoked }: { value: string; revoked?: boolean }) {
  const { t } = useI18n();
  if (revoked) return <Pill tone="red">{t('commune.statusRevoked')}</Pill>;
  const meta = STATUS_META[value];
  return <Pill tone={meta?.[0]}>{meta ? t(meta[1]) : value}</Pill>;
}

/** Asks IDPoor live, through the exchange, whether the baby is on the household's IDPoor card. Once per certificate. */
function IdpoorLine({ id, certificate }: { id: string; certificate: string | null }) {
  const { t, formatDate } = useI18n();
  const [s, setS] = useState<any>();
  useEffect(() => {
    setS(undefined);
    if (!certificate) return;
    api(`/api/registry/records/${id}/idpoor`).then(setS, () => setS({ unavailable: true }));
  }, [id, certificate]);
  if (!s?.asked && !s?.unavailable) return null;
  if (s.unavailable) return <p className="mt-1.5 text-xs text-[#596579]">{t('commune.idpoorUnavailable')}</p>;
  return s.added ? (
    <p className="mt-1.5 inline-flex flex-wrap items-center gap-1.5 text-xs font-medium text-emerald-700">
      <Icon name="check" className="h-3.5 w-3.5" />
      {s.card_valid_until ? t('commune.idpoorAddedUntil', { date: formatDate(s.card_valid_until) }) : t('commune.idpoorAdded')}
      {s.data_source === 'sandbox' && <SandboxTag />}
      <span className="font-normal text-[#596579]">· {t('commune.idpoorLive')}</span>
    </p>
  ) : (
    <p className="mt-1.5 text-xs text-[#596579]">{t('commune.idpoorNotAdded')} · {t('commune.idpoorLive')}</p>
  );
}

function Detail({ id, session, onChange }: { id: string; session: StaffSession; onChange: () => void }) {
  const { t, label, formatDate, formatDateTime } = useI18n();
  const { data: r, error: loadError, refresh } = usePoll<any>(() => api(`/api/registry/records/${id}`), 2000, [id]);
  const [reason, setReason] = useState('');
  const [mode, setMode] = useState<'' | 'documents' | 'revoke'>('');
  const [documents, setDocuments] = useState(false);
  const [paternity, setPaternity] = useState('');
  const [lateReason, setLateReason] = useState('');
  const [witness, setWitness] = useState('');
  const [witnessChecked, setWitnessChecked] = useState(false);
  // Live birth record fields (Prakas 3068, Praka 6) the notice does not carry. All optional.
  const [record, setRecord] = useState<RecordFields>(emptyRecord);
  const [fix, setFix] = useState<null | { baby_name: string; baby_sex: string; date_of_birth: string; reason: string }>(null);
  const { busy, error, run, setError } = useAction();

  useEffect(() => {
    setReason('');
    setMode('');
    setFix(null);
    setDocuments(false);
    setPaternity('');
    setLateReason('');
    setWitness('');
    setWitnessChecked(false);
    setRecord(emptyRecord());
    setError('');
  }, [id, setError]);

  // What the family told the nurse at the hospital arrives with the notice: start from it, the registrar only confirms.
  const prefilledFor = useRef('');
  useEffect(() => {
    if (!r || r.id !== id || prefilledFor.current === id) return;
    prefilledFor.current = id;
    setRecord({
      mother_nationality: r.mother_nationality ?? '',
      father_nationality: r.father_nationality ?? '',
      father_dob: r.father_dob ? String(r.father_dob).slice(0, 10) : '',
      mother_place_of_birth: r.mother_place_of_birth ?? '',
      father_place_of_birth: r.father_place_of_birth ?? '',
    });
  }, [r, id]);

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

  const rows: ChecklistRow[] = r.checklist ?? [];
  const type: 'on_time' | 'grace' | 'delayed' = r.registration_type ?? 'on_time';
  const options: string[] = r.paternity_options ?? ['not_recorded'];
  const basis = paternity && options.includes(paternity) ? paternity : (r.paternity_default ?? 'not_recorded');
  // Mirrors the server: with "not recorded" or an acknowledgement before the registrar, the father's rows stop asking.
  const skip = basis === 'not_recorded' || basis === 'acknowledged_before_registrar_with_mother_consent' ? ['paternity', 'father_identity'] : ['paternity'];
  const fatherKept = basis !== 'not_recorded' && !!r.father_name;
  const motherNationality = record.mother_nationality || r.mother_nationality_default || 'undetermined';
  const fatherNationality = fatherKept ? record.father_nationality : '';
  // Prakas 3068, Praka 28: Khmer if either parent is Khmer, otherwise undetermined.
  const childNationality = motherNationality === 'khmer' || fatherNationality === 'khmer' ? 'khmer' : 'undetermined';
  const open = rows.some((row) => !skip.includes(row.category) && (row.status === 'review' || row.status === 'missing'));
  const lateOk = type === 'on_time' || lateReason.trim().length >= 3;
  const witnessOk = type !== 'delayed' || (witness.trim().length >= 2 && witnessChecked);
  const blocked = !r.baby_name || (open && !documents) || !lateOk || !witnessOk;
  const notice: [string, ReactNode][] = [
    [t('reg.trackingNo'), r.tracking_number ? <span className="font-mono">{r.tracking_number}</span> : '—'],
    [t('hn.placeType'), r.place_of_birth_type ? t(`hn.place.${r.place_of_birth_type}` as TranslationKey) : '—'],
    [t('hn.birthType'), r.birth_type ? t(`hn.birth.${r.birth_type}` as TranslationKey) + (r.birth_type_other ? ` — ${r.birth_type_other}` : '') : '—'],
    [t('hn.attendant'), r.attendant_type ? t(`hn.att.${r.attendant_type}` as TranslationKey) + (r.attendant_other ? ` — ${r.attendant_other}` : '') : '—'],
    [t('hn.motherPhone'), r.mother_phone || '—'],
    [t('hn.fatherPhone'), r.father_phone || '—'],
    [t('reg.married'), r.parents_married == null ? '—' : r.parents_married ? t('hn.yes') : t('hn.no')],
    [t('reg.ackAtFacility'), r.paternity_acknowledged ? t('hn.yes') : t('hn.no')],
  ];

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
          <div className="rounded-lg border border-[#E2E8F0] bg-[#f8fafc] px-3.5 py-2.5 text-sm">
            <p className="text-xs font-semibold text-[#596579]">{t('reg.typeTitle')}</p>
            <p className="mt-0.5 font-semibold text-[#1d1d1f]">{t(`reg.type.${type}`)}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[#4A5568]">
              {t('reg.daysOld', { days: String(r.days_since_birth ?? '') })}
              <LegalBasis refs={LEGAL.deadline} />
            </p>
          </div>
          {r.ex_officio !== false && (
            <div className="rounded-lg border border-[#E2E8F0] bg-[#f8fafc] px-3.5 py-2.5 text-sm">
              <p className="font-semibold text-[#1d1d1f]">{t('reg.exOfficio')}</p>
              <p className="mt-0.5 text-xs text-[#4A5568]">
                {t('reg.exOfficioHint')} <LegalBasis refs={LEGAL.exOfficio} />
              </p>
            </div>
          )}
        </div>

        <Alert tone="blue">
          <span className="flex flex-wrap items-center gap-x-2">
            {t('reg.noRefusal')} <LegalBasis refs={LEGAL.noRefusal} />
          </span>
        </Alert>

        <div>
          <h3 className="mb-2 text-sm font-bold text-[#1d1d1f]">{t('reg.checklistTitle')}</h3>
          <DocChecklist rows={rows} registered={r.status === 'registered'} />
        </div>

        <SandboxChecks id={id} />

        {r.uploads?.length > 0 && (
          <div>
            <h3 className="mb-2 text-sm font-bold text-[#1d1d1f]">{t('reg.uploadsTitle')}</h3>
            <ul className="space-y-2">
              {r.uploads.map((u: any) => (
                <li key={u.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-[#E2E8F0] px-3.5 py-2.5 text-sm">
                  <a href={`/api/registry/records/${id}/uploads/${u.id}`} target="_blank" rel="noreferrer" className="shrink-0">
                    <img
                      src={`/api/registry/records/${id}/uploads/${u.id}`}
                      alt={t('reg.viewPhoto')}
                      className="h-14 w-14 rounded border border-[#E2E8F0] object-cover"
                    />
                  </a>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[#1d1d1f]">
                      {t(`doc.cat.${u.category}` as TranslationKey)} · {t(`doc.type.${u.document_type}` as TranslationKey)}
                    </p>
                    <p className="text-xs text-[#596579]">{t(`reg.upload.${u.status}` as TranslationKey)} · {formatDateTime(u.uploaded_at)}</p>
                  </div>
                  {u.status === 'pending' && r.status !== 'registered' && (
                    <div className="flex gap-2">
                      <Button variant="success" busy={busy === `accept-${u.id}`} onClick={() => post(`accept-${u.id}`, `uploads/${u.id}/review`, { decision: 'accept' })}>
                        {t('reg.accept')}
                      </Button>
                      <Button variant="danger" busy={busy === `reject-${u.id}`} onClick={() => post(`reject-${u.id}`, `uploads/${u.id}/review`, { decision: 'reject' })}>
                        {t('reg.reject')}
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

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
          <FieldPair label={t('commune.fieldDob')}>{formatDateTime(r.born_at)}</FieldPair>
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
          {r.place_of_birth && (
            <FieldPair label={t('hn.placeOfBirth')}>{label(r.place_of_birth, r.place_of_birth_km)}</FieldPair>
          )}
          {r.paternity_basis && (
            <FieldPair label={t('reg.paternityTitle')}>{t(`reg.paternity.${r.paternity_basis}` as TranslationKey)}</FieldPair>
          )}
          {r.late_reason && <FieldPair label={t('reg.lateReason')}>{label(r.late_reason)}</FieldPair>}
          {r.witness_name && <FieldPair label={t('reg.witnessName')}>{r.witness_name}</FieldPair>}
          {r.status === 'registered' && (
            <>
              <FieldPair label={t('rec.childNationality')}>{r.child_nationality ? t(`rec.nat.${r.child_nationality}` as TranslationKey) : '—'}</FieldPair>
              <FieldPair label={t('rec.uic')}>{r.uic ? <span className="font-mono">{r.uic}</span> : '—'}</FieldPair>
              <FieldPair label={t('rec.motherNationality')}>{r.mother_nationality ? t(`rec.nat.${r.mother_nationality}` as TranslationKey) : '—'}</FieldPair>
              <FieldPair label={t('rec.fatherNationality')}>{r.father_nationality ? t(`rec.nat.${r.father_nationality}` as TranslationKey) : '—'}</FieldPair>
              <FieldPair label={t('rec.motherPlace')}>{r.mother_place_of_birth || '—'}</FieldPair>
              <FieldPair label={t('rec.fatherPlace')}>{r.father_place_of_birth || '—'}</FieldPair>
              {r.father_dob && <FieldPair label={t('rec.fatherDob')}>{formatDate(r.father_dob)}</FieldPair>}
            </>
          )}
        </dl>

        <div>
          <h3 className="mb-2 flex flex-wrap items-center gap-x-2 text-sm font-bold text-[#1d1d1f]">
            {t('reg.noticeTitle')} <LegalBasis refs={LEGAL.noticeFields} />
          </h3>
          <dl className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-3 rounded-xl border border-[#E2E8F0] p-4 sm:grid-cols-2">
            {notice.map(([k, v]) => (
              <FieldPair key={k} label={k}>
                {v}
              </FieldPair>
            ))}
          </dl>
        </div>

        {r.status !== 'registered' && (
          <div className="space-y-3 border-t border-[#E2E8F0] pt-5">
            <div>
              <p className="label flex flex-wrap items-center gap-x-2">
                {t('reg.paternityTitle')} <LegalBasis refs={LEGAL.paternity} />
              </p>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {options.map((o) => (
                  <label
                    key={o}
                    className={cx(
                      'flex min-h-[40px] cursor-pointer items-center rounded-md border px-3 py-2 text-sm font-semibold transition',
                      basis === o
                        ? 'border-primary-500 bg-primary-50 text-primary-700 ring-1 ring-primary-500'
                        : 'border-[#E2E8F0] text-[#4A5568] hover:border-primary-300',
                    )}
                  >
                    <input type="radio" name="paternity" className="sr-only" checked={basis === o} onChange={() => setPaternity(o)} />
                    {t(`reg.paternity.${o}` as TranslationKey)}
                  </label>
                ))}
              </div>
              <p className="mt-1 text-xs text-[#596579]">{t('reg.paternityNote')}</p>
            </div>

            {type !== 'on_time' && (
              <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50/50 p-3.5">
                <p className="flex flex-wrap items-center gap-x-2 text-sm text-amber-900">
                  {t(type === 'grace' ? 'reg.graceNeeds' : 'reg.delayedNeeds')} <LegalBasis refs={LEGAL.deadline} />
                </p>
                <label className="label">
                  {t('reg.lateReason')}
                  <input
                    className="field"
                    maxLength={300}
                    value={lateReason}
                    placeholder={t('reg.lateReasonDemo')}
                    onChange={(e) => setLateReason(e.target.value)}
                  />
                </label>
                {type === 'delayed' && (
                  <>
                    <label className="label">
                      {t('reg.witnessName')}
                      <input className="field" maxLength={60} value={witness} onChange={(e) => setWitness(e.target.value)} />
                    </label>
                    <Checkbox checked={witnessChecked} onChange={setWitnessChecked} className="items-center text-sm">
                      {t('reg.witnessId')}
                    </Checkbox>
                  </>
                )}
              </div>
            )}

            <div className="space-y-3 rounded-lg border border-[#E2E8F0] p-3.5">
              <p className="flex flex-wrap items-center gap-x-2 text-sm font-bold text-[#1d1d1f]">
                {t('rec.title')} <LegalBasis refs={LEGAL.recordFields} />
              </p>
              <p className="text-xs text-[#596579]">{t('rec.optional')}</p>
              {(r.mother_place_of_birth || r.father_nationality || r.father_dob || r.father_place_of_birth) && (
                <p className="text-xs text-sky-800">{t('reg.recFromHospital')}</p>
              )}
              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="min-w-0 sm:col-span-2 rounded-md bg-[#f8fafc] px-3 py-2 text-sm">
                  <span className="text-xs font-semibold text-[#596579]">{t('rec.childNationality')}</span>
                  <p className="flex flex-wrap items-center gap-x-2 font-semibold text-[#1d1d1f]">
                    {t(`rec.nat.${childNationality}` as TranslationKey)}
                    <span className="text-xs font-normal text-[#4A5568]">{t('rec.childRule')}</span>
                    <LegalBasis refs={LEGAL.nationalityField} />
                  </p>
                </div>
                <div className="min-w-0">
                  <span className="label">{t('rec.motherNationality')}</span>
                  <Select
                    value={motherNationality}
                    onChange={(v) => setRecord({ ...record, mother_nationality: v })}
                    options={NATIONALITY.map((n) => ({ value: n, label: t(`rec.nat.${n}` as TranslationKey) }))}
                    ariaLabel={t('rec.motherNationality')}
                  />
                </div>
                <label className="label min-w-0">
                  {t('rec.motherPlace')}
                  <input className="field" maxLength={100} value={record.mother_place_of_birth} onChange={(e) => setRecord({ ...record, mother_place_of_birth: e.target.value })} />
                </label>
                {fatherKept && (
                  <>
                    <div className="min-w-0">
                      <span className="label">{t('rec.fatherNationality')}</span>
                      <Select
                        value={record.father_nationality}
                        onChange={(v) => setRecord({ ...record, father_nationality: v })}
                        options={[{ value: '', label: t('rec.notRecorded') }, ...NATIONALITY.map((n) => ({ value: n, label: t(`rec.nat.${n}` as TranslationKey) }))]}
                        ariaLabel={t('rec.fatherNationality')}
                      />
                    </div>
                    <div className="min-w-0">
                      <span className="label">{t('rec.fatherDob')}</span>
                      <DatePicker value={record.father_dob} onChange={(v) => setRecord({ ...record, father_dob: v })} ariaLabel={t('rec.fatherDob')} />
                    </div>
                    <label className="label min-w-0 sm:col-span-2">
                      {t('rec.fatherPlace')}
                      <input className="field" maxLength={100} value={record.father_place_of_birth} onChange={(e) => setRecord({ ...record, father_place_of_birth: e.target.value })} />
                    </label>
                  </>
                )}
              </div>
            </div>

            {open && (
              <Checkbox
                checked={documents}
                onChange={setDocuments}
                className="min-h-[44px] items-center rounded-lg border border-[#E2E8F0] px-3.5 py-2.5 text-sm"
              >
                {t('reg.confirmReviewed')}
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
                    documents_confirmed: (open && documents) || undefined,
                    paternity_basis: basis,
                    late_reason: type === 'on_time' ? undefined : lateReason.trim(),
                    witness_name: type === 'delayed' ? witness.trim() : undefined,
                    witness_id_checked: type === 'delayed' ? witnessChecked : undefined,
                    mother_nationality: motherNationality,
                    father_nationality: fatherKept ? record.father_nationality || null : undefined,
                    father_dob: fatherKept ? record.father_dob || null : undefined,
                    mother_place_of_birth: record.mother_place_of_birth.trim() || null,
                    father_place_of_birth: fatherKept ? record.father_place_of_birth.trim() || null : undefined,
                  })
                }
              >
                {busy === 'approve' ? t('rec.uicRequesting') : t('commune.approveBtn')}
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

              {r.uic_requested_at && (
                <ol className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-[#f8fafc] px-3 py-2 text-xs text-[#4A5568]" aria-label={t('rec.uicSteps')}>
                  <li>
                    <span className="font-semibold">{t('rec.uicRequested')}</span> · {formatDateTime(r.uic_requested_at)}
                  </li>
                  <li aria-hidden="true">→</li>
                  <li>
                    <span className="font-semibold">{t('rec.uicReceived')}</span> <span className="font-mono">{r.uic}</span> · {formatDateTime(r.uic_received_at)}
                  </li>
                  <li aria-hidden="true">→</li>
                  <li className="font-semibold text-emerald-700">{t('rec.uicRegistered')}</li>
                  <li className="w-full">
                    <LegalBasis refs={LEGAL.uic} /> <span className="ml-1">{t('rec.uicSimulated')}</span>
                  </li>
                </ol>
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
              <IdpoorLine id={id} certificate={r.certificate_number} />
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
