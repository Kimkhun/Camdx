import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { api } from '../lib/api.ts';
import { useI18n } from '../lib/i18n/index.tsx';
import type { TranslationKey } from '../lib/i18n/index.tsx';
import {
  AgencyShell,
  Alert,
  BirthCertificateCard,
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
  SandboxTag,
  SegmentedControl,
  Select,
  cx,
  useAction,
  usePoll,
} from '../lib/ui.tsx';
import type { ChecklistRow, StaffSession, Tone } from '../lib/ui.tsx';
import { LEGAL } from '../lib/legal.ts';
import { SandboxChecks } from './SandboxChecks.tsx';
import { FamilyBookDetails } from '../lib/ui/birth-review.tsx';

type DetailTab = 'overview' | 'notice';

const STATUS_META: Record<string, [Tone, TranslationKey]> = {
  new: ['blue', 'commune.statusNew'],
  needs_documents: ['amber', 'commune.statusNeedsDocs'],
  waiting_for_name: ['gray', 'commune.statusWaitingName'],
  registered: ['green', 'commune.statusRegistered'],
};

const REASON_KEYS: Record<'documents' | 'revoke', TranslationKey[]> = {
  documents: ['commune.docReason1', 'commune.docReason2', 'commune.docReason3', 'commune.docReason4'],
  revoke: ['commune.revokeReason1', 'commune.revokeReason2'],
};

const splitName = (full: string | null | undefined) => {
  const parts = (full ?? '').trim().split(/\s+/).filter(Boolean);
  return { last: parts[0] ?? '', first: parts.slice(1).join(' ') };
};

const NATIONALITY = ['khmer', 'undetermined'] as const;
type RecordFields = {
  mother_nationality: string;
  father_nationality: string;
  father_dob: string;
  mother_place_of_birth: string;
  father_place_of_birth: string;
};
const emptyRecord = (): RecordFields => ({
  mother_nationality: '',
  father_nationality: '',
  father_dob: '',
  mother_place_of_birth: '',
  father_place_of_birth: '',
});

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
  if (s.unavailable) return <p className="text-xs text-[#596579]">{t('commune.idpoorUnavailable')}</p>;
  return s.added ? (
    <p className="inline-flex flex-wrap items-center gap-1.5 text-xs font-medium text-emerald-700">
      <Icon name="check" className="h-3.5 w-3.5" />
      {s.card_valid_until ? t('commune.idpoorAddedUntil', { date: formatDate(s.card_valid_until) }) : t('commune.idpoorAdded')}
      {s.data_source === 'sandbox' && <SandboxTag />}
    </p>
  ) : (
    <p className="text-xs text-[#596579]">{t('commune.idpoorNotAdded')}</p>
  );
}

function SummaryCard({
  title,
  icon,
  badge,
  children,
}: {
  title: string;
  icon: 'baby' | 'mother' | 'father';
  badge?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-[#E2E8F0] bg-[#FAFBFD] p-4">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-[#525B6B] uppercase">
          <Icon name={icon} className="h-3.5 w-3.5 text-primary-500" />
          {title}
        </span>
        {badge}
      </div>
      <div className="space-y-1.5 text-sm">{children}</div>
    </div>
  );
}

function Detail({ id, session, onChange }: { id: string; session: StaffSession; onChange: () => void }) {
  const { t, label, formatDateTime } = useI18n();
  const { data: r, error: loadError, refresh } = usePoll<any>(() => api(`/api/registry/records/${id}`), 2500, [id]);
  const [detailTab, setDetailTab] = useState<DetailTab>('overview');
  const [reasonPreset, setReasonPreset] = useState('');
  const [reason, setReason] = useState('');
  const [mode, setMode] = useState<'' | 'documents' | 'revoke'>('');
  const [documents, setDocuments] = useState(false);
  const [paternity, setPaternity] = useState('');
  const [lateReason, setLateReason] = useState('');
  const [witness, setWitness] = useState('');
  const [witnessChecked, setWitnessChecked] = useState(false);
  const [record, setRecord] = useState<RecordFields>(emptyRecord);
  const [fix, setFix] = useState<null | {
    baby_last_name: string;
    baby_first_name: string;
    baby_last_name_kh: string;
    baby_first_name_kh: string;
    baby_sex: string;
    date_of_birth: string;
    reason: string;
  }>(null);
  const { busy, error, run, setError } = useAction();

  useEffect(() => {
    setDetailTab('overview');
    setReasonPreset('');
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
    const next = mode === m ? '' : m;
    setMode(next);
    if (next) {
      const firstKey = REASON_KEYS[next][0];
      setReasonPreset(firstKey);
      setReason(t(firstKey));
    } else {
      setReasonPreset('');
      setReason('');
    }
  };

  const rows: ChecklistRow[] = r.checklist ?? [];
  const type: 'on_time' | 'grace' | 'delayed' = r.registration_type ?? 'on_time';
  const options: string[] = r.paternity_options ?? ['not_recorded'];
  const hasFather = !!(r.father_name || r.father_name_kh);
  const suggestedBasis = r.paternity_default ?? 'not_recorded';
  const basis = paternity && options.includes(paternity) ? paternity
    : hasFather && suggestedBasis === 'not_recorded' ? '' : suggestedBasis;
  const skip = basis === 'not_recorded' || basis === 'acknowledged_before_registrar_with_mother_consent' ? ['paternity', 'father_identity'] : ['paternity'];
  const fatherKept = !!basis && basis !== 'not_recorded' && hasFather;
  const motherNationality = record.mother_nationality || r.mother_nationality_default || 'undetermined';
  const fatherNationality = fatherKept ? record.father_nationality : '';
  const childNationality = motherNationality === 'khmer' || fatherNationality === 'khmer' ? 'khmer' : 'undetermined';
  const open = rows.some((row) => !skip.includes(row.category) && (row.status === 'review' || row.status === 'missing'));
  const lateOk = type === 'on_time' || lateReason.trim().length >= 3;
  const witnessOk = type !== 'delayed' || (witness.trim().length >= 2 && witnessChecked);
  const blocked = !r.parent_confirmation || !r.baby_name || !basis || (open && !documents) || !lateOk || !witnessOk;
  const fatherOnCertificate = r.paternity_basis !== 'not_recorded';

  const approveAction = () =>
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
    });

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
    <div className="space-y-4">
      {/* Focused Record Header + Immediate Actions */}
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-2xs">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill value={r.status} revoked={!!r.revoked_at} />
              <span className="rounded-full bg-[#F1F5F9] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#4A5568]">
                {r.baby_ref}
              </span>
              <span className="rounded-full bg-[#F1F5F9] px-2.5 py-0.5 text-xs font-semibold text-[#4A5568]">
                {t(`reg.type.${type}`)} · {t('reg.daysOld', { days: String(r.days_since_birth ?? '') })}
              </span>
            </div>
            <h2 className="mt-2 text-xl font-bold tracking-tight text-[#1D1D1F] sm:text-2xl">
              {r.baby_name_kh ? `${r.baby_name_kh} · ` : ''}
              {r.baby_name ?? t('commune.notNamedYet')}
            </h2>
            <p className="mt-0.5 text-xs text-[#525B6B]">
              {formatDateTime(r.born_at)} · {label(r.facility_name)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {r.status !== 'registered' ? (
              <>
                <Button variant="secondary" icon="file" onClick={() => openMode('documents')} className="!min-h-[42px]">
                  {t('commune.requestDocsBtn')}
                </Button>
                <Button
                  variant="success"
                  icon="check"
                  busy={busy === 'approve'}
                  disabled={blocked}
                  onClick={approveAction}
                  className="!min-h-[42px] px-4"
                >
                  {busy === 'approve' ? t('rec.uicRequesting') : t('commune.approveBtn')}
                </Button>
              </>
            ) : (
              <>
                <CopyButton value={r.qr_payload} />
                {!r.revoked_at && (
                  <Button variant="danger" onClick={() => openMode('revoke')} className="!min-h-[42px]">
                    {t('commune.revokeBtn')}
                  </Button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Reason Prompt Drawer (Needs Documents / Revoke): Dropdown pre-fill + manual write */}
        {mode && (
          <div className="rise mt-4 space-y-3 rounded-xl border border-[#E2E8F0] bg-[#FAFBFD] p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <span className="label">{mode === 'revoke' ? t('commune.revokePrompt') : t('commune.docsPrompt')}</span>
                <Select
                  value={reasonPreset}
                  onChange={(val) => {
                    setReasonPreset(val);
                    if (val === 'custom') setReason('');
                    else setReason(t(val as TranslationKey));
                  }}
                  options={[
                    ...REASON_KEYS[mode].map((key) => ({ value: key, label: t(key) })),
                    { value: 'custom', label: t('commune.reasonCustom') },
                  ]}
                  ariaLabel={mode === 'revoke' ? t('commune.revokePrompt') : t('commune.docsPrompt')}
                />
              </div>
              <label className="label min-w-0">
                {t('commune.reasonDetailsLabel')}
                <input
                  className="field"
                  value={reason}
                  maxLength={200}
                  placeholder={t('commune.reasonCustomPlaceholder')}
                  onChange={(e) => {
                    setReason(e.target.value);
                    setReasonPreset('custom');
                  }}
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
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

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-3.5">
          <SegmentedControl<DetailTab>
            value={detailTab}
            onChange={setDetailTab}
            options={[
              { value: 'overview', label: t('commune.detailOverview') },
              { value: 'notice', label: t('commune.detailNotice') },
            ]}
          />
          {r.status_reason && r.status !== 'registered' && (
            <span className="text-xs font-semibold text-amber-800">{label(r.status_reason)}</span>
          )}
        </div>
      </div>

      {error && <Alert tone="red">{error}</Alert>}
      {r.status !== 'registered' && !basis && <Alert tone="amber">{t('reg.choosePaternity')}</Alert>}
      {r.parent_confirmation ? (
        <Alert tone="green">{t('review.confirmed', {
          parent: t(r.parent_confirmation.by === 'father' ? 'parent.father' : 'parent.mother'),
          at: formatDateTime(r.parent_confirmation.at),
        })}</Alert>
      ) : r.status !== 'registered' && <Alert tone="amber">{t('review.awaiting')}</Alert>}

      {/* Tab 1: Overview & Decision */}
      {detailTab === 'overview' && (
        <div className="space-y-4">
          <FamilyBookDetails book={r.family_book} />
          {r.status === 'registered' ? (
            <>
              <BirthCertificateCard
                certificateNumber={r.certificate_number}
                issuedOn={khDay(r.registered_at)}
                qrPayload={r.qr_payload}
                revoked={!!r.revoked_at}
                uic={r.uic}
                babyName={r.baby_name}
                babyNameKh={r.baby_name_kh}
                babySex={r.baby_sex}
                dateOfBirth={khDay(r.born_at)}
                placeOfBirth={r.place_of_birth ?? r.facility_name}
                placeOfBirthKm={r.place_of_birth_km}
                childNationality={r.child_nationality}
                motherName={r.mother_name}
                motherNameKh={r.mother_name_kh}
                motherDob={r.mother_dob}
                motherNationality={r.mother_nationality}
                motherNationalIdMasked={r.mother_national_id_masked}
                motherIdAddress={r.mother_id_address}
                motherPlaceOfBirth={r.mother_place_of_birth}
                fatherName={fatherOnCertificate ? r.father_name : null}
                fatherNameKh={fatherOnCertificate ? r.father_name_kh : null}
                fatherDob={fatherOnCertificate ? r.father_dob : null}
                fatherNationality={fatherOnCertificate ? r.father_nationality : null}
                fatherNationalIdMasked={fatherOnCertificate ? r.father_national_id_masked : null}
                fatherIdAddress={fatherOnCertificate ? r.father_id_address : null}
                fatherPlaceOfBirth={fatherOnCertificate ? r.father_place_of_birth : null}
                provinceName={r.province_name}
                districtName={r.district_name}
                communeName={r.commune_name}
                communeNameKm={r.commune_name_km}
              />

              {r.revoked_at && (
                <Card>
                  <div className="space-y-3">
                    <Alert tone="red" title={t('commune.statusRevoked')}>
                      {r.revoke_reason}
                    </Alert>
                    {!fix ? (
                      <Button
                        icon="file"
                        onClick={() => {
                          const en = splitName(r.baby_name);
                          const kh = splitName(r.baby_name_kh);
                          setFix({
                            baby_last_name: en.last,
                            baby_first_name: en.first,
                            baby_last_name_kh: kh.last,
                            baby_first_name_kh: kh.first,
                            baby_sex: r.baby_sex,
                            date_of_birth: khDay(r.born_at),
                            reason: t('commune.defaultCorrectionReason'),
                          });
                        }}
                      >
                        {t('commune.correctReissueBtn')}
                      </Button>
                    ) : (
                      <div className="rise rounded-xl border border-[#E2E8F0] bg-[#FAFBFD] p-4">
                        <p className="mb-3 text-sm text-[#4A5568]">{t('commune.reissueNote')}</p>
                        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                          <label className="label min-w-0">
                            {t('hospital.babyLastNameKh')}
                            <input className="field" value={fix.baby_last_name_kh} maxLength={30} onChange={(e) => setFix({ ...fix, baby_last_name_kh: e.target.value })} />
                          </label>
                          <label className="label min-w-0">
                            {t('hospital.babyFirstNameKh')}
                            <input className="field" value={fix.baby_first_name_kh} maxLength={30} onChange={(e) => setFix({ ...fix, baby_first_name_kh: e.target.value })} />
                          </label>
                          <label className="label min-w-0">
                            {t('hospital.babyLastName')}
                            <input className="field" value={fix.baby_last_name} maxLength={30} onChange={(e) => setFix({ ...fix, baby_last_name: e.target.value })} />
                          </label>
                          <label className="label min-w-0">
                            {t('hospital.babyFirstName')}
                            <input className="field" value={fix.baby_first_name} maxLength={30} onChange={(e) => setFix({ ...fix, baby_first_name: e.target.value })} />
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
                          <div className="min-w-0">
                            <span className="label">{t('commune.fieldDob')}</span>
                            <DatePicker required value={fix.date_of_birth} onChange={(v) => setFix({ ...fix, date_of_birth: v })} ariaLabel={t('commune.fieldDob')} />
                          </div>
                          <label className="label min-w-0 sm:col-span-2">
                            {t('commune.whatCorrected')}
                            <input className="field" value={fix.reason} maxLength={200} onChange={(e) => setFix({ ...fix, reason: e.target.value })} />
                          </label>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Button
                            variant="success"
                            icon="check"
                            busy={busy === 'reissue'}
                            disabled={`${fix.baby_last_name} ${fix.baby_first_name}`.trim().length < 2 || fix.reason.trim().length < 3 || !fix.date_of_birth}
                            onClick={() => {
                              const baby_name = [fix.baby_last_name.trim(), fix.baby_first_name.trim()].filter(Boolean).join(' ');
                              const baby_name_kh = [fix.baby_last_name_kh.trim(), fix.baby_first_name_kh.trim()].filter(Boolean).join(' ') || null;
                              return post('reissue', 'reissue', {
                                baby_name,
                                baby_name_kh,
                                baby_sex: fix.baby_sex,
                                date_of_birth: fix.date_of_birth,
                                reason: fix.reason,
                              }).then((ok) => ok && setFix(null));
                            }}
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
                </Card>
              )}

              {/* Compact Downstream Sync Strip */}
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-2xs">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <p className="text-xs font-semibold text-[#525B6B]">{t('rec.uic')}</p>
                    <p className="mt-0.5 font-mono text-xs font-bold text-[#1D1D1F]">{r.uic || '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-[#525B6B]">{t('agency.nsaf')}</p>
                    <div className="mt-0.5 text-xs">
                      {r.nsaf_notified ? (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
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
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-[#525B6B]">{t('agency.idpoor')}</p>
                    <div className="mt-0.5">
                      <IdpoorLine id={id} certificate={r.certificate_number} />
                    </div>
                  </div>
                </div>
                {r.replaced_certificates?.length > 0 && (
                  <ul className="mt-3 space-y-1 border-t border-[#E2E8F0] pt-2.5 text-xs text-[#596579]">
                    {r.replaced_certificates.map((c: any) => (
                      <li key={c.certificate_number}>
                        {t('commune.replaces')} <span className="font-mono line-through">{c.certificate_number}</span> — {c.correction_reason}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          ) : (
            <>
              {/* Pending Overview: 3 At-a-Glance Person Summary Cards */}
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-2xs">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <SummaryCard title={t('gfx.childName')} icon="baby" badge={<Pill tone="blue">{r.baby_sex === 'F' ? t('sex.F') : t('sex.M')}</Pill>}>
                    {r.baby_name_kh && <p className="font-bold text-[#1D1D1F]">{r.baby_name_kh}</p>}
                    <p className="font-semibold text-[#1D1D1F]">{r.baby_name ?? t('commune.notNamedYet')}</p>
                    <p className="text-xs text-[#525B6B]">{label(r.place_of_birth, r.place_of_birth_km) || label(r.facility_name)}</p>
                  </SummaryCard>

                  <SummaryCard
                    title={t('parent.mother')}
                    icon="mother"
                    badge={
                      <Pill tone={r.mother_id_verified ? 'green' : 'red'}>
                        {r.mother_id_verified ? t('hospital.idVerifiedPill') : t('commune.checkIdBadge')}
                      </Pill>
                    }
                  >
                    {r.mother_name_kh && <p className="font-bold text-[#1D1D1F]">{r.mother_name_kh}</p>}
                    <p className="font-semibold text-[#1D1D1F]">{r.mother_name}</p>
                    <p className="font-mono text-xs text-primary-700">{r.mother_national_id}</p>
                    <p className="text-xs text-[#525B6B]">
                      {r.mother_id_address || label(r.mother_address, r.mother_address_km)}
                    </p>
                  </SummaryCard>

                  <SummaryCard title={t('parent.father')} icon="father">
                    {r.father_name_kh && <p className="font-bold text-[#1D1D1F]">{r.father_name_kh}</p>}
                    <p className="font-semibold text-[#1D1D1F]">{r.father_name ?? t('commune.notGiven')}</p>
                    {r.father_national_id && <p className="font-mono text-xs text-primary-700">{r.father_national_id}</p>}
                    {r.father_id_address && <p className="text-xs text-[#525B6B]">{r.father_id_address}</p>}
                  </SummaryCard>
                </div>

                {/* Single Consolidated Verification Checklist */}
                <div className="mt-5 border-t border-[#E2E8F0] pt-4">
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#1D1D1F]">{t('reg.checklistTitle')}</h3>
                    <button
                      type="button"
                      onClick={() => setDetailTab('notice')}
                      className="cursor-pointer text-xs font-semibold text-primary-600 hover:underline"
                    >
                      {t('commune.viewMoiDetails')} →
                    </button>
                  </div>
                  <DocChecklist rows={rows} registered={false} />
                </div>

                {r.uploads?.length > 0 && (
                  <div className="mt-4 border-t border-[#E2E8F0] pt-4">
                    <h3 className="mb-2 text-sm font-bold text-[#1D1D1F]">{t('reg.uploadsTitle')}</h3>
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
                            <p className="font-semibold text-[#1D1D1F]">
                              {t(`doc.cat.${u.category}` as TranslationKey)} · {t(`doc.type.${u.document_type}` as TranslationKey)}
                            </p>
                            <p className="text-xs text-[#596579]">
                              {t(`reg.upload.${u.status}` as TranslationKey)} · {formatDateTime(u.uploaded_at)}
                            </p>
                          </div>
                          {u.status === 'pending' && (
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
              </div>

              {/* Streamlined Registrar Decision Card */}
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-2xs space-y-4">
                <div>
                  <p className="label flex flex-wrap items-center gap-x-2">
                    {t('reg.paternityTitle')} <LegalBasis refs={LEGAL.paternity} />
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {options.map((o) => (
                      <label
                        key={o}
                        className={cx(
                          'flex min-h-[40px] cursor-pointer items-center rounded-lg border px-3 py-2 text-sm font-semibold transition',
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
                </div>

                {type !== 'on_time' && (
                  <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3.5">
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

                <details className="rounded-xl border border-[#E2E8F0] bg-[#FAFBFD] px-4 py-3">
                  <summary className="cursor-pointer list-none text-xs font-semibold text-primary-600 hover:underline">
                    + {t('rec.title')} ({t(`rec.nat.${childNationality}` as TranslationKey)})
                  </summary>
                  <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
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
                </details>

                {open && (
                  <Checkbox
                    checked={documents}
                    onChange={setDocuments}
                    className="min-h-[44px] items-center rounded-lg border border-amber-200 bg-amber-50/50 px-3.5 py-2.5 text-sm"
                  >
                    {t('reg.confirmReviewed')}
                  </Checkbox>
                )}

                {!r.baby_name && <p className="text-sm text-[#596579]">{t('commune.unlocksAfterName')}</p>}

                <div className="flex flex-wrap gap-2.5">
                  <Button
                    variant="success"
                    icon="check"
                    className="!min-h-[44px] px-5"
                    busy={busy === 'approve'}
                    disabled={blocked}
                    onClick={approveAction}
                  >
                    {busy === 'approve' ? t('rec.uicRequesting') : t('commune.approveBtn')}
                  </Button>
                  <Button variant="secondary" icon="file" onClick={() => openMode('documents')} className="!min-h-[44px]">
                    {t('commune.requestDocsBtn')}
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Tab 2: Hospital Notice Metadata & MOI Checks */}
      {detailTab === 'notice' && (
        <div className="space-y-4">
          <Alert tone="blue">
            <span className="flex flex-wrap items-center gap-x-2">
              {t('reg.noRefusal')} <LegalBasis refs={LEGAL.noRefusal} />
              {r.ex_officio !== false && (
                <>
                  <span>·</span>
                  <span>{t('reg.exOfficio')}</span>
                  <LegalBasis refs={LEGAL.exOfficio} />
                </>
              )}
            </span>
          </Alert>

          <Card title={t('reg.noticeTitle')} icon="file" action={<LegalBasis refs={LEGAL.noticeFields} />}>
            <dl className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
              {notice.map(([k, v]) => (
                <FieldPair key={k} label={k}>
                  {v}
                </FieldPair>
              ))}
              {r.late_reason && <FieldPair label={t('reg.lateReason')}>{label(r.late_reason)}</FieldPair>}
              {r.witness_name && <FieldPair label={t('reg.witnessName')}>{r.witness_name}</FieldPair>}
            </dl>
          </Card>

          <SandboxChecks id={id} />
        </div>
      )}
    </div>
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
    if (
      term &&
      !(i.baby_name ?? '').toLowerCase().includes(term) &&
      !(i.baby_name_kh ?? '').toLowerCase().includes(term) &&
      !(i.mother_name ?? '').toLowerCase().includes(term) &&
      !i.baby_ref.toLowerCase().includes(term)
    ) {
      return false;
    }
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

      <div className="grid min-w-0 grid-cols-1 items-start gap-5 lg:grid-cols-[330px_1fr]">
        <div className="lg:sticky lg:top-4">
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
              <ul className="max-h-[42vh] divide-y divide-[#E2E8F0] overflow-auto lg:max-h-[calc(100vh-220px)]">
                {shown.map((i) => (
                  <li key={i.id}>
                    <button
                      type="button"
                      onClick={() => setSelected(i.id)}
                      className={cx(
                        'rise flex w-full cursor-pointer items-start justify-between gap-2.5 border-l-4 px-4 py-3 text-left transition hover:bg-[#f8fafc]',
                        selected === i.id ? 'border-l-primary-500 bg-primary-50 hover:bg-primary-50' : 'border-l-transparent',
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-[#1d1d1f]">
                          {i.baby_name_kh ? `${i.baby_name_kh} · ` : ''}
                          {i.baby_name ?? <span className="text-[#596579]">{t('commune.noNameYet')}</span>}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-[#4A5568]">
                          {i.mother_name} · {formatDateTime(i.born_at)}
                        </span>
                        <span className="mt-0.5 block font-mono text-[11px] text-[#596579]">
                          {i.baby_ref} · {label(i.facility_name)}
                        </span>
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
        </div>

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

function Workspace({
  session,
  onCount,
}: {
  session: StaffSession;
  onCount: (births: number) => void;
}) {
  const records = usePoll<any>(() => api('/api/registry/records'), 2500);
  const birthCount = records.data?.items?.length ?? 0;

  useEffect(() => {
    onCount(birthCount);
  }, [birthCount, onCount]);

  return <Births session={session} records={records} />;
}

export default function Commune() {
  const { t } = useI18n();
  const [birthCount, setBirthCount] = useState<number>();
  const handleCount = useCallback(
    (births: number) => setBirthCount((prev) => (prev === births ? prev : births)),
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
        { id: 'births', label: t('commune.tabBirths'), icon: 'baby', count: birthCount },
      ]}
      activeNav="births"
      onNavChange={() => {}}
    >
      {(session) => <Workspace session={session} onCount={handleCount} />}
    </AgencyShell>
  );
}
