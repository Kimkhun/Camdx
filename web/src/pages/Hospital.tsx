import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { ApiError, api } from '../lib/api.ts';
import { useI18n } from '../lib/i18n/index.tsx';
import { ZONE_LABEL, fromKhLocalInput, toKhLocalInput } from '../lib/i18n/core.ts';
import type { TranslationKey } from '../lib/i18n/index.tsx';
import { serviceError } from '../lib/i18n/service-text.ts';
import {
  AgencyShell,
  Alert,
  Button,
  Card,
  Checkbox,
  DataSourceBadge,
  DatePicker,
  DateTimePicker,
  Empty,
  Icon,
  LegalBasis,
  Pill,
  Prefilled,
  SandboxTag,
  Select,
  Table,
  cx,
  useAction,
  useDemo,
  usePoll,
} from '../lib/ui.tsx';
import type { DataSourceInfo, StaffSession } from '../lib/ui.tsx';
import { LEGAL } from '../lib/legal.ts';

type HospitalTab = 'birth' | 'sent' | 'death';

const AGENCY_KEYS: Record<string, TranslationKey> = {
  registry: 'agency.registry',
  nsaf: 'agency.nsaf',
  immunization: 'agency.immunization',
};

const PURPOSE_KEYS: Record<string, TranslationKey> = {
  registry: 'hospital.purposeRegistry',
  nsaf: 'hospital.purposeNsaf',
  immunization: 'hospital.purposeImmunization',
};

type DemoMother = {
  key: string; fatherId?: string; bornOn?: string; noMotherId?: boolean;
  label: string; label_km?: string; sex: string; id: string; first: string; last: string; dob: string; phone: string;
  father: string; fatherPhone: string; married: string; baby: string; weight: string; commune: number; village: number;
  sandbox?: { person_id: string; document_status: string; idpoor: string; married: string; area: string | null };
  /** Status of her ID card, to flag EXPIRED or LOST cards on the chip. */
  docStatus?: string;
};
// The same five mothers as the CamDX sandbox demo (shared/src/seed.ts families 1-5 copy them), used when the sandbox
// is off or offline, so the demo looks the same either way. Built exactly as fromSandbox() below builds them.
const LOCAL_DEMO_MOTHERS: DemoMother[] = [
  { key: 'local-tep', label: 'TEP Socheata', label_km: 'ទេព សុជាតា', sex: 'M', id: 'DOC-0184', last: 'TEP', first: 'Socheata', dob: '1984-06-27', phone: '000 000 200', father: 'MEAS Sopheak', fatherPhone: '000 000 600', married: 'yes', baby: 'TEP Dara', weight: '2900', commune: 0, village: 0, docStatus: 'VALID' },
  { key: 'local-pich', label: 'PICH Socheata', label_km: 'ពេជ្រ សុជាតា', sex: 'F', id: 'DOC-0194', last: 'PICH', first: 'Socheata', dob: '1985-07-11', phone: '000 000 201', father: '', fatherPhone: '', married: 'no', baby: 'PICH Sreyroth', weight: '3020', commune: 1, village: 1, docStatus: 'VALID' },
  { key: 'local-keo', label: 'KEO Sophea', label_km: 'កែវ សុភា', sex: 'M', id: 'DOC-0002', last: 'KEO', first: 'Sophea', dob: '1981-01-01', phone: '000 000 202', father: '', fatherPhone: '', married: 'no', baby: 'KEO Vireak', weight: '3140', commune: 0, village: 2, docStatus: 'VALID' },
  { key: 'local-seng', label: 'SENG Raksmey', label_km: 'សេង រស្មី', sex: 'F', id: 'DOC-0182', last: 'SENG', first: 'Raksmey', dob: '1986-12-31', phone: '000 000 203', father: 'MEAS Visal', fatherPhone: '000 000 603', married: 'yes', baby: 'SENG Malis', weight: '3260', commune: 1, village: 3, docStatus: 'EXPIRED' },
  { key: 'local-mao', label: 'MAO Socheata', label_km: 'ម៉ៅ សុជាតា', sex: 'M', id: 'DOC-0001', last: 'MAO', first: 'Socheata', dob: '1980-01-01', phone: '000 000 204', father: 'YIM Dara', fatherPhone: '000 000 604', married: 'yes', baby: 'MAO Sovan', weight: '3380', commune: 0, village: 4, docStatus: 'LOST' },
];

/** A sandbox person from /api/hospital/demo-mothers, turned into a form pre-fill. */
const DEMO_BABY_NAMES = ['Dara', 'Sreyroth', 'Vireak', 'Malis', 'Sovan', 'Chanthou'];
function fromSandbox(m: any, i: number): DemoMother {
  return {
    key: m.person_id, label: m.full_name, label_km: m.full_name_kh ?? undefined, id: m.national_id, first: m.first_name, last: m.last_name, dob: m.dob,
    sex: m.baby?.sex ?? (i % 2 ? 'F' : 'M'), phone: `000 000 ${200 + i}`, father: m.father_name ?? '', fatherPhone: m.father_name ? `000 000 ${600 + i}` : '',
    married: m.married, baby: m.baby?.name ?? `${m.last_name} ${DEMO_BABY_NAMES[i % DEMO_BABY_NAMES.length]}`, weight: String(2900 + i * 120), commune: i % 2, village: i,
    sandbox: { person_id: m.person_id, document_status: m.document_status, idpoor: m.idpoor, married: m.married, area: m.sandbox_area }, docStatus: m.document_status,
  };
}

/** Feature C demo: a sandbox birth notice for an unregistered child, found through the father's ID. */
function fromLinkedFamily(f: any, i: number): DemoMother {
  const mother = f.other_adult;
  return {
    key: f.notice_id, fatherId: f.parent.sex === 'M' ? f.parent.national_id : undefined, bornOn: f.birth_date, noMotherId: !mother?.has_national_id,
    label: `${f.parent.full_name} 🔗`, label_km: f.parent.full_name_kh ? `${f.parent.full_name_kh} 🔗` : undefined,
    id: '', first: mother?.first_name ?? '', last: mother?.last_name ?? '', dob: mother?.dob ?? '', sex: f.child_sex, phone: '000 000 290',
    father: f.parent.sex === 'M' ? f.parent.full_name : '', fatherPhone: '000 000 690', married: 'unknown', baby: f.child_name,
    weight: '3050', commune: i % 2, village: 3,
  };
}

type NoticeMatch = {
  kind: 'link' | 'registered'; via: 'mother' | 'father'; notice_id: string; notice_status: string; child_id: string;
  child_name: string | null; child_name_kh: string | null; child_sex: 'F' | 'M' | null; birth_date: string;
  facility_name: string | null; application: { id: string; status: string } | null;
};

type IdentityCheck = { check_type: 'INFO'; score: number; incorrect_fields: string[]; matched: boolean; document_status: string | null; data_source: 'sandbox' | 'local' };
type Village = { code: string; label: string; label_km?: string; commune_code: string };
type Facility = { code: string; name: string; type: string; village_code: string; location: string | null };
type Delivery = { agency: string; status: string; error: string | null };

function Deliveries({ items }: { items: Delivery[] }) {
  const { t, lang } = useI18n();
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((d) => {
        const agency = AGENCY_KEYS[d.agency] ? t(AGENCY_KEYS[d.agency]) : d.agency;
        const status = d.status === 'failed' ? t('hospital.deliveryFailed')
          : d.status === 'pending' ? t('hospital.deliveryPending') : d.status;
        return (
          <span key={d.agency} title={d.error ? serviceError(lang, d.error) : undefined}>
            <Pill tone={d.status === 'delivered' ? 'green' : d.status === 'failed' ? 'red' : 'gray'}>
              {d.status === 'delivered'
                ? t('hospital.statusReceived', { agency })
                : t('hospital.statusOther', { agency, status })}
            </Pill>
          </span>
        );
      })}
    </div>
  );
}

/** 25 minutes ago, in Cambodian time (the form is always filled in ICT, whatever the browser's time zone). */
const localNow = () => toKhLocalInput(Date.now() - 25 * 60_000);

// The notice of live birth (Inter-Ministerial Prakas 4772, Praka 4 and Annex 1), plus the mother's national ID and the
// marriage / acknowledgement questions this prototype adds.
const emptyForm = () => ({
  place_of_birth_type: 'facility',
  place_of_birth_other: '',
  place_village_code: '',
  attendant_type: 'midwife',
  attendant_other: '',
  mother_national_id: '',
  mother_last_name: '',
  mother_first_name: '',
  mother_dob: '',
  mother_phone: '',
  village_code: '',
  father_name: '',
  father_national_id: '',
  father_phone: '',
  parents_married: '',
  paternity_acknowledged: false,
  baby_sex: 'F',
  born_at: localNow(),
  weight_grams: '3100',
  birth_type: 'single',
  birth_type_other: '',
  baby_name: '',
  // Live birth record (Prakas 3068), asked here so the family does not have to go to the commune office.
  mother_place_of_birth: '',
  father_nationality: '',
  father_dob: '',
  father_place_of_birth: '',
  consent_given: false,
});
type Form = ReturnType<typeof emptyForm>;

/** A row of equal buttons that behaves like radio inputs. */
function Choice({ name, value, options, onChange }: { name: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div role="radiogroup" className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-flow-col sm:auto-cols-fr sm:grid-cols-none">
      {options.map(([v, l]) => (
        <label
          key={v}
          className={cx(
            'flex min-h-[44px] cursor-pointer items-center justify-center rounded-md border px-2 py-2 text-center text-sm font-semibold transition md:min-h-[40px]',
            value === v
              ? 'border-primary-500 bg-primary-50 text-primary-700 ring-1 ring-primary-500'
              : 'border-[#E2E8F0] text-[#4A5568] hover:border-primary-300',
          )}
        >
          <input type="radio" name={name} className="sr-only" checked={value === v} onChange={() => onChange(v)} />
          {l}
        </label>
      ))}
    </div>
  );
}

function SectionBlock({ n, title, aside, children }: { n: number; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <fieldset className="min-w-0 border-t border-[#E2E8F0] pt-6 first:border-t-0 first:pt-0">
      <legend className="sr-only">{title}</legend>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2.5 text-sm font-bold text-[#1d1d1f]">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary-500 text-xs font-bold text-white">
            {n}
          </span>
          {title}
        </h3>
        {aside}
      </div>
      {children}
    </fieldset>
  );
}

function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Feature C: a sandbox MOH birth notice already names this parent. */
function NoticePanel({ notice: n, bornAt, onUse }: { notice: NoticeMatch; bornAt: string; onUse: () => void }) {
  const { t, label } = useI18n();
  const child = label(n.child_name ?? n.child_id, n.child_name_kh ?? undefined);
  const params = { notice: n.notice_id, child, date: n.birth_date, facility: n.facility_name ?? '—', via: t(n.via === 'father' ? 'hospital.viaFather' : 'hospital.viaMother') };
  if (n.kind === 'link') {
    return (
      <div className="mb-4 rounded-lg border border-sky-200 bg-sky-50/60 p-3.5 text-sm">
        <p className="font-semibold text-[#1d1d1f]">🔗 {t('hospital.noticeLinkTitle', params)} <SandboxTag /></p>
        <p className="mt-1 text-xs text-[#4A5568]">{t('hospital.noticeLinkBody', params)}</p>
        {n.application && <p className="mt-1 text-xs text-[#4A5568]">{t('hospital.noticeApplication', { id: n.application.id, status: n.application.status.toLowerCase().replace('_', ' ') })}</p>}
        <Button type="button" variant="secondary" className="mt-2 text-xs" icon="check" onClick={onUse}>{t('hospital.noticeUse')}</Button>
      </div>
    );
  }
  const sameDay = bornAt.slice(0, 10) === n.birth_date;
  return (
    <div className="mb-4">
      <Alert tone={sameDay ? 'amber' : 'gray'}>
        {sameDay ? '⚠️ ' + t('hospital.noticeDuplicate', params) : 'ℹ️ ' + t('hospital.noticeSibling', params)} <SandboxTag />
      </Alert>
    </div>
  );
}

// What each agency received, grouped by subject and in plain words (not the wire field names).
const FIELD_GROUPS: [TranslationKey, string[]][] = [
  ['field.group.baby', ['baby_ref', 'baby_name', 'baby_sex', 'born_at', 'baby_dob', 'birth_type', 'birth_type_other']],
  ['field.group.mother', ['mother_national_id', 'mother_name', 'mother_dob', 'mother_id_verified', 'mother_phone']],
  ['field.group.father', ['father_name', 'father_phone', 'parents_married', 'paternity_acknowledged']],
  ['field.group.place', ['village_code', 'commune_code', 'place_of_birth_type', 'place_of_birth_other', 'place_village_code', 'facility_type', 'facility_code', 'facility_name', 'attendant_type', 'attendant_other']],
  ['field.group.record', ['event', 'birth_event_id', 'tracking_number', 'consent_given', 'sandbox_birth_notice_id', 'sandbox_child_id']],
];

function FieldsSent({ fields }: { fields: string[] }) {
  const { t } = useI18n();
  const name = (f: string) => {
    const key = `field.${f}` as TranslationKey;
    const text = t(key);
    return text === key ? f : text;
  };
  const known = new Set(FIELD_GROUPS.flatMap(([, fs]) => fs));
  const groups = [...FIELD_GROUPS, ['field.group.other', fields.filter((f) => !known.has(f))] as [TranslationKey, string[]]]
    .map(([title, fs]) => [title, fs.filter((f) => fields.includes(f))] as const)
    .filter(([, fs]) => fs.length);
  return (
    <details className="group mt-2 text-xs">
      <summary className="flex cursor-pointer list-none items-center gap-1 font-semibold text-primary-600 hover:underline">
        <Icon name="chevronDown" className="h-3.5 w-3.5 transition group-open:rotate-180" />
        {t('hospital.fieldsSent', { count: fields.length })}
      </summary>
      <div className="mt-2 space-y-2">
        {groups.map(([title, fs]) => (
          <div key={title}>
            <p className="mb-1 text-[11px] font-semibold tracking-wide text-[#596579] uppercase">{t(title)}</p>
            <div className="flex flex-wrap gap-1">
              {fs.map((f) => (
                <span key={f} title={f} className="rounded-full border border-[#E2E8F0] bg-white px-2 py-0.5 text-[11px] text-[#2D3748]">
                  {name(f)}
                </span>
              ))}
            </div>
          </div>
        ))}
        <p className="border-t border-[#E2E8F0] pt-1.5 text-[11px] text-[#596579]">🔒 {t('hospital.neverSent')}</p>
      </div>
    </details>
  );
}

/** The e-KYC answer: a match, which fields differ, or a card that cannot be used. Never the stored values. */
function IdentityResult({ check }: { check: IdentityCheck }) {
  const { t } = useI18n();
  const fields = check.incorrect_fields.map((f) => t(`hospital.ekyc.${f}` as TranslationKey)).join(', ');
  const tag = check.data_source === 'sandbox' ? <SandboxTag /> : <span className="ml-1 text-[11px] text-[#596579]">({t('common.localTag')})</span>;
  const body = check.document_status === null
    ? <Alert tone="amber">❌ {t('hospital.ekycNoRecord')}</Alert>
    : check.matched
      ? <Alert tone="green">✅ {t('hospital.ekycMatch')} {tag}</Alert>
      : check.incorrect_fields.length
        ? <Alert tone="red">❌ {t('hospital.ekycMismatch', { fields })} {tag}</Alert>
        : <Alert tone="amber">⚠️ {t('hospital.ekycDocProblem', { status: t(`hospital.doc.${check.document_status}` as TranslationKey) })} {tag}</Alert>;
  return (
    <div className="mt-2.5 space-y-1">
      {body}
      {check.document_status !== null && <p className="text-[11px] text-[#596579]">{t('hospital.ekycScore', { score: check.score.toFixed(2) })}</p>}
    </div>
  );
}

function NewBirth({ session, onSent }: { session: StaffSession; onSent: () => void }) {
  const { t, label, lang } = useI18n();
  const demo = useDemo();
  const [form, setForm] = useState(emptyForm);
  const [submission, setSubmission] = useState(newId);
  const [identity, setIdentity] = useState<IdentityCheck>();
  const [mothers, setMothers] = useState<DemoMother[]>(LOCAL_DEMO_MOTHERS);
  const [source, setSource] = useState<DataSourceInfo>();
  const [notice, setNotice] = useState<NoticeMatch | null>();
  const [result, setResult] = useState<any>();
  const [villages, setVillages] = useState<Village[]>([]);
  const [demoCommunes, setDemoCommunes] = useState<string[]>([]);
  const [facility, setFacility] = useState<Facility>();
  const [current, setCurrent] = useState<string>();
  const { busy, error, run } = useAction();

  useEffect(() => {
    void run('villages', async () => {
      const data = await api('/api/hospital/villages');
      setVillages(data.villages);
      setDemoCommunes(data.demo_communes);
      setFacility(data.facility);
      setSource({ data_source: data.data_source, offline: data.offline });
    });
  }, [run]);

  // Demo mothers: real (fictional) people from the CamDX sandbox when it is on; our own seed otherwise.
  const [mothersReady, setMothersReady] = useState(false);
  useEffect(() => {
    if (!demo.demo) return;
    api('/api/hospital/demo-mothers')
      .then((data) => {
        if (data.mothers?.length) setMothers([...data.mothers.map(fromSandbox), ...(data.linked_families ?? []).map(fromLinkedFamily)]);
        setSource({ data_source: data.data_source, offline: data.offline });
      })
      .catch(() => {})
      .finally(() => setMothersReady(true));
  }, [demo.demo]);

  const villageOptions = useMemo(
    () => villages.map((v) => ({ value: v.code, label: label(v.label, v.label_km), sublabel: v.code })),
    [villages, label],
  );

  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));

  // e-KYC: we send what the mother told us and get back only a score and the fields that differ.
  // Its own busy/error state, shown right under the button (not at the bottom of the form).
  const [verifying, setVerifying] = useState(false);
  const [verifyNote, setVerifyNote] = useState('');
  const verifyId = useCallback(
    async (claim: { national_id: string; first_name: string; last_name: string; dob: string }) => {
      setVerifying(true);
      setVerifyNote('');
      setIdentity(undefined);
      try {
        setIdentity(await api('/api/hospital/verify-mother', { csrf: session.csrf, body: claim }));
      } catch (e) {
        setVerifyNote(e instanceof Error ? serviceError(lang, e.message, e instanceof ApiError ? e.status : undefined) : '');
      } finally {
        setVerifying(false);
      }
    },
    [session.csrf, lang],
  );
  // Feature C: is there a sandbox MOH birth notice for this mother (or the father)? Link to it instead of a new person.
  const lookupNotice = useCallback(
    (motherId: string, fatherId: string) => {
      const ok = (v: string) => /^(\d{9,12}|DOC-\d{4,6})$/.test(v);
      if (!ok(motherId) && !ok(fatherId)) return setNotice(undefined);
      api('/api/hospital/birth-notice-lookup', { csrf: session.csrf, body: { mother_national_id: ok(motherId) ? motherId : null, father_national_id: ok(fatherId) ? fatherId : null } })
        .then((data) => setNotice(data.match))
        .catch(() => setNotice(undefined));
    },
    [session.csrf],
  );
  const applyNotice = (n: NoticeMatch) =>
    set({ baby_name: n.child_name ?? form.baby_name, baby_sex: n.child_sex ?? form.baby_sex, born_at: `${n.birth_date}T09:00` });

  // Clicking with something missing says what is missing, instead of a disabled button that does nothing.
  const onVerify = () => {
    const missing = [
      !/^(\d{9,12}|DOC-\d{4,6})$/.test(form.mother_national_id) && t('hospital.ekyc.national_id'),
      !form.mother_last_name.trim() && t('hospital.ekyc.last_name'),
      !form.mother_first_name.trim() && t('hospital.ekyc.first_name'),
      !form.mother_dob && t('hospital.ekyc.dob'),
    ].filter(Boolean);
    if (missing.length) {
      setIdentity(undefined);
      return setVerifyNote(t('hospital.ekycMissing', { fields: missing.join(', ') }));
    }
    void verifyId({ national_id: form.mother_national_id, first_name: form.mother_first_name, last_name: form.mother_last_name, dob: form.mother_dob });
    lookupNotice(form.mother_national_id, form.father_national_id);
  };
  const editedMother = () => {
    setIdentity(undefined);
    setVerifyNote('');
  };

  const fill = useCallback(
    (m: DemoMother) => {
      const inCommune = villages.filter((v) => v.commune_code === demoCommunes[m.commune]);
      setIdentity(undefined);
      setVerifyNote('');
      setNotice(undefined);
      setCurrent(m.key);
      setForm({
        ...emptyForm(),
        mother_national_id: m.id,
        mother_last_name: m.last,
        mother_first_name: m.first,
        mother_dob: m.dob,
        mother_phone: m.phone,
        father_name: m.father,
        father_national_id: m.fatherId ?? '',
        father_phone: m.fatherPhone,
        father_nationality: m.father ? 'khmer' : '',
        parents_married: m.married,
        born_at: m.bornOn ? `${m.bornOn}T09:00` : localNow(),
        baby_name: m.baby,
        baby_sex: m.sex,
        weight_grams: m.weight,
        village_code: inCommune[m.village % inCommune.length]?.code ?? '',
      });
      if (m.id) void verifyId({ national_id: m.id, first_name: m.first, last_name: m.last, dob: m.dob });
      lookupNotice(m.id, m.fatherId ?? '');
    },
    [villages, demoCommunes, verifyId, lookupNotice],
  );

  const started = useRef(false);
  useEffect(() => {
    if (!demo.demo || !villages.length || !mothersReady || started.current) return;
    started.current = true;
    fill(mothers[0]);
  }, [demo.demo, villages, mothersReady, mothers, fill]);
  const currentMother = mothers.find((m) => m.key === current);

  // Twin-aware duplicate check: the server answers 409 when this mother already has a baby within 24 hours that the
  // birth type does not explain. The nurse can confirm it is a different baby and send again.
  const [duplicate, setDuplicate] = useState(false);
  const submit = (e?: FormEvent, confirmDifferent = false) => {
    e?.preventDefault();
    void run('send', async () => {
      let data: any;
      try {
        data = await api('/api/hospital/births', {
        csrf: session.csrf,
        body: {
          ...form,
          submission_id: submission,
          born_at: fromKhLocalInput(form.born_at),
          weight_grams: Number(form.weight_grams),
          baby_name: form.baby_name.trim() || null,
          father_name: form.father_name.trim() || null,
          father_national_id: (form.father_name.trim() && form.father_national_id) || null,
          mother_phone: form.mother_phone.trim() || null,
          mother_place_of_birth: form.mother_place_of_birth.trim() || null,
          father_nationality: (form.father_name.trim() && form.father_nationality) || null,
          father_dob: (form.father_name.trim() && form.father_dob) || null,
          father_place_of_birth: (form.father_name.trim() && form.father_place_of_birth.trim()) || null,
          not_duplicate: confirmDifferent,
          mother_first_name: form.mother_first_name.trim(),
          mother_last_name: form.mother_last_name.trim(),
          mother_dob: form.mother_dob || null,
          father_phone: (form.father_name.trim() && form.father_phone.trim()) || null,
          place_village_code: form.place_of_birth_type === 'facility' ? null : form.place_village_code || null,
          place_of_birth_other: form.place_of_birth_type === 'other' ? form.place_of_birth_other.trim() : null,
          attendant_other: form.attendant_type === 'other' ? form.attendant_other.trim() : null,
          birth_type_other: form.birth_type === 'other' ? form.birth_type_other.trim() : null,
          parents_married: form.parents_married === 'yes' ? true : form.parents_married === 'no' ? false : null,
          paternity_acknowledged: form.parents_married === 'no' && !!form.father_name.trim() && form.paternity_acknowledged,
        },
        });
      } catch (err) {
        if (err instanceof ApiError && err.status === 409 && /^possible duplicate/.test(err.message)) return setDuplicate(true);
        throw err;
      }
      setDuplicate(false);
      setResult(data);
      setSubmission(newId());
      onSent();
      // Start the next birth from an empty form; the receipt stays on top. A demo mother is one tap away above the form.
      setForm(emptyForm());
      setIdentity(undefined);
      setNotice(undefined);
      setCurrent(undefined);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  };

  const retry = () =>
    run('retry', async () => {
      const data = await api(`/api/hospital/births/${result.id}/retry`, { csrf: session.csrf, method: 'POST' });
      setResult({ ...result, deliveries: data.deliveries });
      onSent();
    });

  const prefilled = !!current;

  return (
    <div className="w-full space-y-5">
      {result && (
        <Card
          title={
            <span className="flex flex-wrap items-center gap-2">
              {t('hospital.recordedAs')}
              <span className="rounded bg-primary-50 px-2 py-0.5 font-mono text-sm text-primary-700">{result.baby_ref}</span>
              {result.tracking_number && (
                <span className="flex items-center gap-2 text-sm font-normal text-[#4A5568]">
                  · {t('reg.trackingNo')} <span className="font-mono font-semibold text-[#1d1d1f]">{result.tracking_number}</span>
                  <LegalBasis refs={LEGAL.trackingNumber} />
                </span>
              )}
            </span>
          }
          icon="check"
          action={
            <Button variant="ghost" className="text-xs" onClick={() => setResult(undefined)}>
              {t('hospital.dismissReceipts')}
            </Button>
          }
        >
          <div className="space-y-3">
            {!result.mother_id_verified && <Alert tone="amber">{t('hospital.manualCheckWarn')}</Alert>}
            {result.linked && (
              <Alert tone="blue">
                🔗 {t('hospital.linkedReceipt', { notice: result.linked.notice_id, child: result.linked.child_id })} <SandboxTag />
              </Alert>
            )}
            <div className="grid gap-3 md:grid-cols-3">
              {result.deliveries.map((d: Delivery) => (
                <div
                  key={d.agency}
                  className={cx(
                    'rounded-lg border p-3.5',
                    d.status === 'delivered' ? 'border-emerald-200 bg-emerald-50/40' : 'border-red-200 bg-red-50/40',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-sm font-bold text-[#1d1d1f]">
                      <span
                        className={cx(
                          'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white',
                          d.status === 'delivered' ? 'bg-emerald-600' : 'bg-red-600',
                        )}
                      >
                        <Icon name={d.status === 'delivered' ? 'check' : 'x'} className="h-3 w-3" />
                      </span>
                      {AGENCY_KEYS[d.agency] ? t(AGENCY_KEYS[d.agency]) : d.agency}
                    </span>
                    <span className="text-xs font-semibold text-[#596579]">
                      {d.status === 'delivered' ? t('hospital.received') : t('hospital.notDelivered')}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#596579]">{PURPOSE_KEYS[d.agency] ? t(PURPOSE_KEYS[d.agency]) : ''}</p>
                  {d.error && <p className="mt-1 text-xs text-red-700">{serviceError(lang, d.error)}</p>}
                  {result.fields_sent && <FieldsSent fields={result.fields_sent[d.agency]} />}
                </div>
              ))}
            </div>
            {result.deliveries.some((d: Delivery) => d.status !== 'delivered') && (
              <Button variant="secondary" icon="refresh" busy={busy === 'retry'} onClick={retry}>
                {t('hospital.retryFailed')}
              </Button>
            )}
          </div>
        </Card>
      )}

      <Card
        title={t('hospital.formTitle')}
        icon="baby"
        action={
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#596579]">
            <span className="mr-1 font-semibold">{t('hospital.demoMother')}</span>
            {mothers[0]?.sandbox && <SandboxTag />}
            <DataSourceBadge info={source} />
            {mothers.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => fill(m)}
                title={m.sandbox ? `${m.sandbox.person_id} · ${t('hospital.demoFromSandbox')}` : m.fatherId ? t('hospital.demoLinkedHint') : undefined}
                className={cx(
                  'min-h-[32px] cursor-pointer rounded-full border px-3 py-1 font-semibold transition',
                  current === m.key
                    ? 'border-primary-500 bg-primary-500 text-white'
                    : 'border-[#E2E8F0] bg-[#f8fafc] text-[#4A5568] hover:border-primary-500 hover:text-primary-500',
                )}
              >
                {label(m.label, m.label_km)}
                {m.docStatus && m.docStatus !== 'VALID' && <span className="ml-1">⚠️</span>}
              </button>
            ))}
          </div>
        }
      >
        <form onSubmit={submit} className="min-w-0 space-y-6">
          <SectionBlock n={1} title={t('hn.stepFacility')} aside={<LegalBasis refs={LEGAL.noticeFields} />}>
            <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="min-w-0">
                <span className="label">{t('hn.facilityType')}</span>
                <p className="field flex items-center bg-[#f2f2f2]">
                  {facility ? t(facility.type === 'private' ? 'hn.facility.private' : 'hn.facility.public') : '…'}
                </p>
              </div>
              <div className="min-w-0">
                <span className="label">{t('hn.facilityCode')}</span>
                <p className="field flex items-center bg-[#f2f2f2] font-mono">{facility?.code ?? '…'}</p>
              </div>
              <div className="min-w-0 sm:col-span-2">
                <span className="label">{t('hn.placeType')}</span>
                <Choice
                  name="place"
                  value={form.place_of_birth_type}
                  onChange={(v) => set({ place_of_birth_type: v })}
                  options={[['facility', t('hn.place.facility')], ['home', t('hn.place.home')], ['other', t('hn.place.other')]]}
                />
              </div>
              {form.place_of_birth_type === 'facility' ? (
                <p className="text-sm text-[#4A5568] sm:col-span-2">
                  <span className="font-semibold">{t('hn.placeOfBirth')}:</span> {facility ? `${label(facility.name)} — ${facility.location ?? ''}` : '…'}
                </p>
              ) : (
                <>
                  {form.place_of_birth_type === 'other' && (
                    <label className="label min-w-0 sm:col-span-2">
                      {t('hn.placeOther')}
                      <input className="field" required minLength={2} maxLength={60} value={form.place_of_birth_other} onChange={(e) => set({ place_of_birth_other: e.target.value })} />
                    </label>
                  )}
                  <div className="min-w-0 sm:col-span-2">
                    <span className="label">{t('hn.placeVillage')}</span>
                    <Select
                      value={form.place_village_code}
                      onChange={(code) => set({ place_village_code: code })}
                      options={villageOptions}
                      searchable
                      required
                      placeholder={t('hospital.chooseVillage')}
                      searchPlaceholder={t('hospital.searchVillage')}
                      ariaLabel={t('hn.placeVillage')}
                    />
                  </div>
                </>
              )}
              <div className="min-w-0 sm:col-span-2">
                <span className="label">{t('hn.attendant')}</span>
                <Choice
                  name="attendant"
                  value={form.attendant_type}
                  onChange={(v) => set({ attendant_type: v })}
                  options={[['surgeon', t('hn.att.surgeon')], ['doctor', t('hn.att.doctor')], ['midwife', t('hn.att.midwife')], ['other', t('hn.att.other')]]}
                />
              </div>
              {form.attendant_type === 'other' && (
                <label className="label min-w-0 sm:col-span-2">
                  {t('hn.describe')}
                  <input className="field" required minLength={2} maxLength={60} value={form.attendant_other} onChange={(e) => set({ attendant_other: e.target.value })} />
                </label>
              )}
            </div>
          </SectionBlock>

          <SectionBlock n={2} title={t('hospital.stepMother')} aside={prefilled && <Prefilled />}>
            <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="min-w-0 sm:col-span-2">
                <label className="label" htmlFor="nid">
                  {t('hospital.nationalId')} <span className="hint">· {t('hn.notOnNotice')}</span>
                </label>
                <p className="mt-0.5 text-xs text-[#596579]">{t('hn.idNote')}</p>
                <input
                  id="nid"
                  className="field font-mono tracking-wider"
                  autoComplete="off"
                  pattern="(\d{9,12}|DOC-\d{4,6})"
                  title={t('hospital.nationalIdHint')}
                  placeholder={t('hospital.nationalIdHint')}
                  required
                  value={form.mother_national_id}
                  onChange={(e) => {
                    set({ mother_national_id: e.target.value.toUpperCase().replace(/[^\dDOC-]/g, '').slice(0, 12) });
                    editedMother();
                    setCurrent(undefined);
                  }}
                />
                {currentMother?.noMotherId && !form.mother_national_id && <div className="mt-2"><Alert tone="amber">{t('hospital.demoNoMotherId')}</Alert></div>}
              </div>

              <label className="label min-w-0">
                {t('hospital.motherLastName')}
                <input className="field" required maxLength={40} value={form.mother_last_name} onChange={(e) => { set({ mother_last_name: e.target.value }); editedMother(); }} />
              </label>
              <label className="label min-w-0">
                {t('hospital.motherFirstName')}
                <input className="field" required maxLength={40} value={form.mother_first_name} onChange={(e) => { set({ mother_first_name: e.target.value }); editedMother(); }} />
              </label>
              <div className="min-w-0">
                <span className="label">{t('hospital.motherDob')}</span>
                <DatePicker value={form.mother_dob} onChange={(v) => { set({ mother_dob: v }); editedMother(); }} ariaLabel={t('hospital.motherDob')} />
              </div>

              <label className="label min-w-0">
                {t('hn.motherPhone')}
                <input className="field" inputMode="tel" maxLength={20} value={form.mother_phone} onChange={(e) => set({ mother_phone: e.target.value })} />
              </label>

              {/* e-KYC: one large button under the four fields it checks. */}
              <div className="min-w-0 sm:col-span-2">
                <Button variant="primary" className="w-full !min-h-[48px]" icon="shield" busy={verifying} onClick={onVerify}>
                  {verifying ? t('hospital.verifying') : t('hospital.verifyId')}
                </Button>
                <p className="mt-1.5 text-center text-xs text-[#596579]">{t('hospital.ekycNeedsAll')}</p>
                {verifyNote && <div className="mt-2"><Alert tone="amber">{verifyNote}</Alert></div>}
                {identity && <IdentityResult check={identity} />}
              </div>

              <div className="min-w-0 sm:col-span-2">
                <span className="label">{t('hn.residence')}</span>
                <Select
                  value={form.village_code}
                  onChange={(code) => set({ village_code: code })}
                  options={villageOptions}
                  searchable
                  required
                  placeholder={t('hospital.chooseVillage')}
                  searchPlaceholder={t('hospital.searchVillage')}
                  ariaLabel={t('hn.residence')}
                />
                {currentMother?.sandbox?.area && (
                  <p className="mt-1.5 text-xs text-[#596579]">
                    {t('hospital.sandboxArea', { area: currentMother.sandbox.area })} <SandboxTag />
                  </p>
                )}
              </div>
              <label className="label min-w-0 sm:col-span-2">
                {t('rec.motherPlace')} <span className="hint">· {t('hospital.recordHint')}</span>
                <input className="field" maxLength={100} value={form.mother_place_of_birth} onChange={(e) => set({ mother_place_of_birth: e.target.value })} />
              </label>
            </div>
          </SectionBlock>

          <SectionBlock n={3} title={t('hn.stepFather')} aside={prefilled && <Prefilled />}>
            <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="label min-w-0">
                {t('hospital.fatherName')} <span className="hint">{t('hospital.optional')}</span>
                <input className="field" value={form.father_name} onChange={(e) => set({ father_name: e.target.value })} />
              </label>
              <label className="label min-w-0">
                {t('hn.fatherPhone')} <span className="hint">{t('hospital.optional')}</span>
                <input
                  className="field"
                  inputMode="tel"
                  maxLength={20}
                  disabled={!form.father_name.trim()}
                  value={form.father_phone}
                  onChange={(e) => set({ father_phone: e.target.value })}
                />
              </label>
              <label className="label min-w-0 sm:col-span-2">
                {t('hospital.fatherId')} <span className="hint">{t('hospital.optional')} · {t('hospital.fatherIdHint')}</span>
                <input
                  className="field font-mono tracking-wider"
                  autoComplete="off"
                  disabled={!form.father_name.trim()}
                  pattern="(\d{9,12}|DOC-\d{4,6})"
                  title={t('hospital.nationalIdHint')}
                  value={form.father_national_id}
                  onChange={(e) => set({ father_national_id: e.target.value.toUpperCase().replace(/[^\dDOC-]/g, '').slice(0, 12) })}
                  onBlur={() => lookupNotice(form.mother_national_id, form.father_national_id)}
                />
              </label>
              {/* Live birth record details about the father: only when he is named. */}
              {form.father_name.trim() && (
                <>
                  <div className="min-w-0 sm:col-span-2">
                    <span className="label">
                      {t('rec.fatherNationality')} <span className="hint">· {t('hospital.recordHint')}</span>
                    </span>
                    <Choice
                      name="father_nationality"
                      value={form.father_nationality}
                      onChange={(v) => set({ father_nationality: v })}
                      options={[['khmer', t('rec.nat.khmer')], ['undetermined', t('rec.nat.undetermined')]]}
                    />
                  </div>
                  <div className="min-w-0">
                    <span className="label">{t('rec.fatherDob')}</span>
                    <DatePicker value={form.father_dob} onChange={(v) => set({ father_dob: v })} ariaLabel={t('rec.fatherDob')} />
                  </div>
                  <label className="label min-w-0">
                    {t('rec.fatherPlace')}
                    <input className="field" maxLength={100} value={form.father_place_of_birth} onChange={(e) => set({ father_place_of_birth: e.target.value })} />
                  </label>
                </>
              )}
              <div className="min-w-0 sm:col-span-2">
                <span className="label">
                  {t('hn.married')} <span className="hint">· {t('hn.notOnNotice')}</span>
                </span>
                <Choice
                  name="married"
                  value={form.parents_married}
                  onChange={(v) => set({ parents_married: v, paternity_acknowledged: false })}
                  options={[['yes', t('hn.yes')], ['no', t('hn.no')], ['unknown', t('hn.unknown')]]}
                />
              </div>
              {form.parents_married === 'no' && (
                <div className="min-w-0 sm:col-span-2">
                  {form.father_name.trim() ? (
                    <Checkbox
                      checked={form.paternity_acknowledged}
                      onChange={(checked) => set({ paternity_acknowledged: checked })}
                      className="rounded-lg border border-[#E2E8F0] p-3.5"
                    >
                      <span>
                        <strong>{t('hn.ack', { father: form.father_name.trim() })}</strong>
                        <span className="mt-0.5 block text-xs text-[#596579]">
                          {t('hn.ackHint')} <LegalBasis refs={LEGAL.paternity} />
                        </span>
                      </span>
                    </Checkbox>
                  ) : (
                    <p className="text-xs text-[#596579]">{t('hn.ackNeedsFather')}</p>
                  )}
                </div>
              )}
            </div>
          </SectionBlock>

          <SectionBlock n={4} title={t('hospital.stepBaby')} aside={prefilled && <Prefilled />}>
            {notice && <NoticePanel notice={notice} bornAt={form.born_at} onUse={() => applyNotice(notice)} />}
            <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="label min-w-0">
                {t('hospital.babyName')} <span className="hint">{t('hospital.babyNameHint')}</span>
                <input className="field" value={form.baby_name} onChange={(e) => set({ baby_name: e.target.value })} />
              </label>
              <div className="min-w-0">
                <span className="label">{t('hospital.sex')}</span>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  {[
                    ['F', t('sex.F')],
                    ['M', t('sex.M')],
                  ].map(([v, l]) => (
                    <label
                      key={v}
                      className={cx(
                        'flex min-h-[44px] cursor-pointer items-center justify-center rounded-md border py-2 text-sm font-semibold transition md:min-h-[40px]',
                        form.baby_sex === v
                          ? 'border-primary-500 bg-primary-50 text-primary-700 ring-1 ring-primary-500'
                          : 'border-[#E2E8F0] text-[#4A5568] hover:border-primary-300',
                      )}
                    >
                      <input type="radio" name="sex" className="sr-only" checked={form.baby_sex === v} onChange={() => set({ baby_sex: v })} />
                      {l}
                    </label>
                  ))}
                </div>
              </div>
              <div className="min-w-0">
                <span className="label">
                  {t('hospital.bornAt')} <span className="hint">· {ZONE_LABEL} ({t('hospital.cambodiaTime')})</span>
                </span>
                <DateTimePicker
                  required
                  value={form.born_at}
                  onChange={(v) => set({ born_at: v })}
                  ariaLabel={t('hospital.bornAt')}
                />
              </div>
              <label className="label min-w-0">
                {t('hospital.weight')}
                <div className="relative">
                  <input
                    className="field pr-16"
                    type="number"
                    min={300}
                    max={7000}
                    required
                    value={form.weight_grams}
                    onChange={(e) => set({ weight_grams: e.target.value })}
                  />
                  <span className="pointer-events-none absolute top-1/2 right-3 mt-0.5 -translate-y-1/2 text-xs font-medium text-[#596579]">
                    {t('hospital.grams')}
                  </span>
                </div>
              </label>
              <div className="min-w-0 sm:col-span-2">
                <span className="label">{t('hn.birthType')}</span>
                <Choice
                  name="birth_type"
                  value={form.birth_type}
                  onChange={(v) => set({ birth_type: v })}
                  options={[
                    ['single', t('hn.birth.single')],
                    ['twin', t('hn.birth.twin')],
                    ['triplet', t('hn.birth.triplet')],
                    ['quadruplet', t('hn.birth.quadruplet')],
                    ['other', t('hn.birth.other')],
                  ]}
                />
              </div>
              {form.birth_type === 'other' && (
                <label className="label min-w-0 sm:col-span-2">
                  {t('hn.describe')}
                  <input className="field" required minLength={2} maxLength={60} value={form.birth_type_other} onChange={(e) => set({ birth_type_other: e.target.value })} />
                </label>
              )}
            </div>
          </SectionBlock>

          <SectionBlock n={5} title={t('hospital.stepConsent')}>
            <Checkbox
              required
              checked={form.consent_given}
              onChange={(checked) => set({ consent_given: checked })}
              className={cx(
                'rounded-lg border p-4 transition',
                form.consent_given ? 'border-emerald-300 bg-emerald-50/70' : 'border-amber-300 bg-amber-50/70',
              )}
            >
              <span>
                <strong>{t('hospital.consentTitle')}</strong> {t('hospital.consentBody')}
              </span>
            </Checkbox>

            {duplicate && (
              <div className="mt-3">
                <Alert tone="amber" title={t('hospital.dupTitle')}>
                  <p>{t('hospital.dupBody')}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button variant="secondary" className="text-xs" busy={busy === 'send'} onClick={() => submit(undefined, true)}>{t('hospital.dupSendAnyway')}</Button>
                    <Button variant="ghost" className="text-xs" onClick={() => setDuplicate(false)}>{t('hospital.dupCancel')}</Button>
                  </div>
                </Alert>
              </div>
            )}
            {error && (
              <div className="mt-3">
                <Alert tone="red">{error}</Alert>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <Button type="submit" busy={busy === 'send'} icon="arrow" className="px-6">
                {t('hospital.submitBirth')}
              </Button>
              <span className="text-xs text-[#596579]">
                {Object.keys(AGENCY_KEYS).map((k) => t(AGENCY_KEYS[k])).join(' · ')}
              </span>
            </div>
          </SectionBlock>
        </form>
      </Card>
    </div>
  );
}

function Births({ session, data, error, refresh }: { session: StaffSession; data: any; error: string; refresh: () => Promise<void> }) {
  const { t, formatDateTime } = useI18n();
  const { busy, run } = useAction();
  const [query, setQuery] = useState('');

  const term = query.trim().toLowerCase();
  const items: any[] = data?.items ?? [];
  const filtered = term
    ? items.filter(
        (b) =>
          (b.baby_name ?? '').toLowerCase().includes(term) ||
          b.mother_name.toLowerCase().includes(term) ||
          b.baby_ref.toLowerCase().includes(term),
      )
    : items;

  return (
    <Card
      title={`${t('hospital.sentToday')}${data ? ` · ${items.length}` : ''}`}
      icon="file"
      flush
      action={
        <div className="relative w-full sm:w-72">
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#596579]" />
          <input
            type="search"
            className="field !mt-0 pl-9"
            placeholder={t('hospital.searchSent')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={t('hospital.searchSent')}
          />
        </div>
      }
    >
      {error && (
        <div className="p-4">
          <Alert tone="red">{error}</Alert>
        </div>
      )}
      {!filtered.length ? (
        <Empty>{t('hospital.noBirthsYet')}</Empty>
      ) : (
        <Table
          head={[
            t('hospital.colBaby'),
            t('hospital.colBorn'),
            t('hospital.colMother'),
            t('hospital.colMotherId'),
            t('hospital.colDelivery'),
          ]}
        >
          {filtered.map((b: any) => (
            <tr key={b.id} className="hover:bg-primary-50/35">
              <td className="td">
                <div className="font-semibold text-[#1d1d1f]">
                  {b.baby_name ?? <span className="font-normal text-[#596579]">{t('hospital.noNameYet')}</span>}
                </div>
                <div className="font-mono text-xs text-[#596579]">
                  {b.baby_ref} · {b.baby_sex === 'F' ? t('sex.F') : t('sex.M')}
                </div>
              </td>
              <td className="td whitespace-nowrap">{formatDateTime(b.born_at)}</td>
              <td className="td">{b.mother_name}</td>
              <td className="td">
                <div className="font-mono">{b.mother_id_masked}</div>
                {!b.mother_id_verified && <Pill tone="amber">{t('hospital.idUnverifiedPill')}</Pill>}
              </td>
              <td className="td">
                {b.deliveries && <Deliveries items={b.deliveries} />}
                {b.deliveries.some((d: Delivery) => d.status !== 'delivered') && (
                  <Button
                    variant="ghost"
                    icon="refresh"
                    className="mt-1 -ml-2"
                    busy={busy === b.id}
                    onClick={() =>
                      run(b.id, async () => {
                        await api(`/api/hospital/births/${b.id}/retry`, { csrf: session.csrf, method: 'POST' });
                        await refresh();
                      })
                    }
                  >
                    {t('hospital.retry')}
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}

const cambodiaToday = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
const DEMO_DEATH = { deceased_national_id: 'DOC-1010', deceased_name: 'Kong Sreypov', cause: 'Heart failure' };
const emptyDeath = () => ({ deceased_national_id: '', deceased_name: '', died_on: cambodiaToday(), village_code: '', cause: '' });

function Death({ session }: { session: StaffSession }) {
  const { t, label } = useI18n();
  const demo = useDemo();
  const [form, setForm] = useState(emptyDeath);
  const [done, setDone] = useState<boolean>();
  const [villages, setVillages] = useState<Village[]>([]);
  const [demoCommune, setDemoCommune] = useState('');
  const { busy, error, run } = useAction();

  useEffect(() => {
    void run('villages', async () => {
      const data = await api('/api/hospital/villages');
      setVillages(data.villages);
      setDemoCommune(data.demo_communes[0]);
    });
  }, [run]);

  const villageOptions = useMemo(
    () => villages.map((v) => ({ value: v.code, label: label(v.label, v.label_km), sublabel: v.code })),
    [villages, label],
  );

  const prefill = useCallback(
    () => setForm({ ...emptyDeath(), ...DEMO_DEATH, village_code: (villages.find((v) => v.commune_code === demoCommune) ?? villages[0])?.code ?? '' }),
    [villages, demoCommune],
  );

  useEffect(() => {
    if (demo.demo && villages.length) prefill();
  }, [demo.demo, villages, prefill]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run('send', async () => {
      const data = await api('/api/hospital/deaths', { csrf: session.csrf, body: { ...form, cause: form.cause.trim() || null } });
      setDone(data.delivered);
      setForm(emptyDeath());
    });
  };

  const set = (patch: Partial<ReturnType<typeof emptyDeath>>) => setForm((f) => ({ ...f, ...patch }));

  return (
    <div className="w-full space-y-5">
      <Card
        title={t('hospital.deathTitle')}
        icon="file"
        action={
          <Button variant="ghost" onClick={prefill}>
            {t('hospital.fillDemo')}
          </Button>
        }
      >
        <form onSubmit={submit} className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="label min-w-0">
            {t('hospital.deceasedId')} {form.deceased_national_id === DEMO_DEATH.deceased_national_id && <Prefilled />}
            <input
              className="field font-mono tracking-wider"
              pattern="(\d{9,12}|DOC-\d{4,6})"
              required
              autoComplete="off"
              value={form.deceased_national_id}
              onChange={(e) => set({ deceased_national_id: e.target.value.toUpperCase().replace(/[^\dDOC-]/g, '').slice(0, 12) })}
            />
          </label>
          <label className="label min-w-0">
            {t('hospital.fullName')}
            <input className="field" required minLength={2} value={form.deceased_name} onChange={(e) => set({ deceased_name: e.target.value })} />
          </label>
          <div className="min-w-0">
            <span className="label">{t('hospital.diedOn')}</span>
            <DatePicker required value={form.died_on} onChange={(v) => set({ died_on: v })} ariaLabel={t('hospital.diedOn')} />
          </div>
          <div className="min-w-0 sm:col-span-2">
            <span className="label">{t('hospital.homeVillage')}</span>
            <Select
              value={form.village_code}
              onChange={(code) => set({ village_code: code })}
              options={villageOptions}
              searchable
              required
              placeholder={t('hospital.chooseVillage')}
              searchPlaceholder={t('hospital.searchVillage')}
              ariaLabel={t('hospital.homeVillage')}
            />
          </div>
          <label className="label min-w-0 sm:col-span-2">
            {t('hospital.causeOfDeath')} <span className="hint">{t('hospital.causeHint')}</span>
            <input className="field" maxLength={200} value={form.cause} onChange={(e) => set({ cause: e.target.value })} />
          </label>
          {error && (
            <div className="sm:col-span-2">
              <Alert tone="red">{error}</Alert>
            </div>
          )}
          {done !== undefined && (
            <div className="sm:col-span-2">
              <Alert tone={done ? 'green' : 'red'}>{done ? t('hospital.deathSent') : t('hospital.deathFailed')}</Alert>
            </div>
          )}
          <div className="sm:col-span-2">
            <Button type="submit" icon="arrow" busy={busy === 'send'}>
              {t('hospital.sendDeath')}
            </Button>
          </div>
        </form>
      </Card>

      <Card title={t('hospital.whatNextTitle')} icon="info">
        <ol className="grid gap-3 text-sm text-[#4A5568] sm:grid-cols-3">
          {[t('hospital.next1'), t('hospital.next2'), t('hospital.next3')].map((text, i) => (
            <li key={text} className="flex flex-col gap-2 rounded-md border border-[#E2E8F0] bg-[#f8fafc] p-3.5">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary-500 text-xs font-bold text-white">
                {i + 1}
              </span>
              <span>{text}</span>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}

function Workspace({
  session,
  tab,
  onCount,
}: {
  session: StaffSession;
  tab: HospitalTab;
  onCount: (n: number | undefined) => void;
}) {
  const births = usePoll<any>(() => api('/api/hospital/births'), 2500);
  // Unknown until the first answer arrives: the tab shows "loading", never a false 0.
  const count: number | undefined = births.data?.items?.length;

  useEffect(() => {
    onCount(count);
  }, [count, onCount]);

  if (tab === 'sent') return <Births session={session} data={births.data} error={births.error} refresh={births.refresh} />;
  if (tab === 'death') return <Death session={session} />;
  // Refresh in place after a send: the old count stays until the new one arrives.
  return <NewBirth session={session} onSent={() => void births.refresh()} />;
}

export default function Hospital() {
  const { t } = useI18n();
  const [tab, setTab] = useState<HospitalTab>('birth');
  const [sentCount, setSentCount] = useState<number>();

  useEffect(() => {
    document.title = `${t('hospital.title')} — ${t('hospital.agency')}`;
  }, [t]);

  return (
    <AgencyShell
      base="/api/hospital"
      agencyKey="hospital"
      systemName={t('hospital.agency')}
      systemSub={t('hospital.title')}
      accounts={[
        { username: 'nurse.sophea', label: t('hospital.acc1') },
        { username: 'nurse.vanna', label: t('hospital.acc2') },
      ]}
      navItems={[
        { id: 'birth', label: t('hospital.tabBirth'), icon: 'baby' },
        { id: 'sent', label: t('hospital.tabSent'), icon: 'file', count: sentCount, loading: sentCount === undefined },
        { id: 'death', label: t('hospital.tabDeath'), icon: 'alert' },
      ]}
      activeNav={tab}
      onNavChange={(id) => setTab(id as HospitalTab)}
    >
      {(session) => <Workspace session={session} tab={tab} onCount={setSentCount} />}
    </AgencyShell>
  );
}
