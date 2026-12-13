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
  Select,
  Table,
  cx,
  useAction,
  useDemo,
  usePoll,
} from '../lib/ui.tsx';
import type { DataSourceInfo, StaffSession } from '../lib/ui.tsx';
import { LEGAL } from '../lib/legal.ts';

type HospitalTab = 'birth' | 'sent';
type WizardStep = 1 | 2 | 3;

const AGENCY_KEYS: Record<string, TranslationKey> = {
  registry: 'agency.registry',
  nsaf: 'agency.nsaf',
};

const PURPOSE_KEYS: Record<string, TranslationKey> = {
  registry: 'hospital.purposeRegistry',
  nsaf: 'hospital.purposeNsaf',
};

type DemoMother = {
  key: string;
  fatherId?: string;
  fatherDob?: string;
  fatherBirthplace?: string;
  motherIdAddress?: string;
  motherBirthplace?: string;
  fatherIdAddress?: string;
  bornOn?: string;
  noMotherId?: boolean;
  label: string;
  label_km?: string;
  sex: string;
  id: string;
  first: string;
  last: string;
  dob: string;
  phone: string;
  father: string;
  father_km?: string;
  fatherPhone: string;
  married: string;
  baby: string;
  baby_km?: string;
  weight: string;
  commune: number;
  village: number;
  sandbox?: { person_id: string; document_status: string; idpoor: string; married: string; area: string | null };
  docStatus?: string;
};

const LOCAL_DEMO_MOTHERS: DemoMother[] = [
  { key: 'local-tep', label: 'TEP Socheata', label_km: 'ទេព សុជាតា', sex: 'M', id: 'DOC-0184', last: 'TEP', first: 'Socheata', dob: '1984-06-27', phone: '000 000 200', father: 'MEAS Sopheak', father_km: 'មាស សុភ័ក្ត្រ', fatherId: 'DOC-0185', fatherPhone: '000 000 600', married: 'yes', baby: 'TEP Dara', baby_km: 'ទេព ដារ៉ា', weight: '2900', commune: 0, village: 0, docStatus: 'VALID' },
  { key: 'local-ly', label: 'LY Socheata', label_km: 'លី សុជាតា', sex: 'M', id: 'DOC-0187', last: 'LY', first: 'Socheata', dob: '1990-05-08', phone: '000 000 205', father: 'CHAN Vichet', father_km: 'ចាន់ វិចិត្រ', fatherId: 'DOC-0186', fatherDob: '1990-10-22', fatherPhone: '000 000 605', married: 'yes', baby: 'CHAN Sokha', baby_km: 'ចាន់ សុខា', weight: '3180', commune: 0, village: 1, docStatus: 'VALID' },
  { key: 'local-pich', label: 'PICH Socheata', label_km: 'ពេជ្រ សុជាតា', sex: 'F', id: 'DOC-0194', last: 'PICH', first: 'Socheata', dob: '1985-07-11', phone: '000 000 201', father: '', fatherPhone: '', married: 'no', baby: 'PICH Sreyroth', baby_km: 'ពេជ្រ ស្រីរ័ត្ន', weight: '3020', commune: 1, village: 1, docStatus: 'VALID' },
  { key: 'local-keo', label: 'KEO Sophea', label_km: 'កែវ សុភា', sex: 'M', id: 'DOC-0002', last: 'KEO', first: 'Sophea', dob: '1981-01-01', phone: '000 000 202', father: '', fatherPhone: '', married: 'no', baby: 'KEO Vireak', baby_km: 'កែវ វិរៈ', weight: '3140', commune: 0, village: 2, docStatus: 'VALID' },
  { key: 'local-seng', label: 'SENG Raksmey', label_km: 'សេង រស្មី', sex: 'F', id: 'DOC-0182', last: 'SENG', first: 'Raksmey', dob: '1986-12-31', phone: '000 000 203', father: 'MEAS Visal', father_km: 'មាស វិសាល', fatherId: 'DOC-0183', fatherPhone: '000 000 603', married: 'yes', baby: 'SENG Malis', baby_km: 'សេង ម៉ាលីស', weight: '3260', commune: 1, village: 3, docStatus: 'EXPIRED' },
  { key: 'local-mao', label: 'MAO Socheata', label_km: 'ម៉ៅ សុជាតា', sex: 'M', id: 'DOC-0001', last: 'MAO', first: 'Socheata', dob: '1980-01-01', phone: '000 000 204', father: 'YIM Dara', father_km: 'យឹម ដារ៉ា', fatherPhone: '000 000 604', married: 'yes', baby: 'MAO Sovan', baby_km: 'ម៉ៅ សុវណ្ណ', weight: '3380', commune: 0, village: 4, docStatus: 'LOST' },
];

const DEMO_BABY_NAMES = ['Dara', 'Sreyroth', 'Vireak', 'Malis', 'Sovan', 'Chanthou'];
const DEMO_BABY_NAMES_KH = ['ដារ៉ា', 'ស្រីរ័ត្ន', 'វិរៈ', 'ម៉ាលីស', 'សុវណ្ណ', 'ចន្ទូ'];
// Optional fictional values for the pitch profiles when the sandbox has no birthplace on file.
const DEMO_MOTHER_BIRTHPLACES: Partial<Record<string, string>> = {
  'DOC-0184': 'Battambang, Cambodia',
  'DOC-0187': 'Kampong Cham, Cambodia',
};
const DEMO_FATHER_BIRTHPLACES: Partial<Record<string, string>> = {
  'DOC-0185': 'Takeo, Cambodia',
};

function fromSandbox(m: any, i: number): DemoMother {
  const idx = i % DEMO_BABY_NAMES.length;
  const surname = m.last_name;
  const surnameKh = m.last_name_kh ?? '';
  return {
    key: m.person_id,
    label: m.full_name,
    label_km: m.full_name_kh ?? undefined,
    id: m.national_id,
    first: m.first_name,
    last: m.last_name,
    dob: m.dob,
    sex: m.baby?.sex ?? (i % 2 ? 'F' : 'M'),
    phone: `000 000 ${200 + i}`,
    father: m.father_name ?? '',
    father_km: m.father_name_kh ?? undefined,
    fatherId: m.father_national_id ?? undefined,
    fatherDob: m.father_dob ?? undefined,
    fatherBirthplace: m.father_place_of_birth ?? undefined,
    motherIdAddress: m.mother_id_address ?? undefined,
    motherBirthplace: m.mother_place_of_birth ?? undefined,
    fatherIdAddress: m.father_id_address ?? undefined,
    fatherPhone: m.father_name ? `000 000 ${600 + i}` : '',
    married: m.married,
    baby: m.baby?.name ?? `${surname} ${DEMO_BABY_NAMES[idx]}`,
    baby_km: m.baby?.name_kh ?? (surnameKh ? `${surnameKh} ${DEMO_BABY_NAMES_KH[idx]}` : undefined),
    weight: String(2900 + i * 120),
    commune: i % 2,
    village: i,
    sandbox: { person_id: m.person_id, document_status: m.document_status, idpoor: m.idpoor, married: m.married, area: m.sandbox_area },
    docStatus: m.document_status,
  };
}

function fromLinkedFamily(f: any, i: number): DemoMother {
  const mother = f.other_adult;
  return {
    key: f.notice_id,
    fatherId: f.parent.sex === 'M' ? f.parent.national_id : undefined,
    bornOn: f.birth_date,
    noMotherId: !mother?.has_national_id,
    label: `${f.parent.full_name} (Linked)`,
    label_km: f.parent.full_name_kh ? `${f.parent.full_name_kh} (ភ្ជាប់)` : undefined,
    id: '',
    first: mother?.first_name ?? '',
    last: mother?.last_name ?? '',
    dob: mother?.dob ?? '',
    sex: f.child_sex,
    phone: '000 000 290',
    father: f.parent.sex === 'M' ? f.parent.full_name : '',
    father_km: f.parent.sex === 'M' ? (f.parent.full_name_kh ?? undefined) : undefined,
    fatherPhone: '000 000 690',
    married: 'unknown',
    baby: f.child_name,
    baby_km: f.child_name_kh ?? undefined,
    weight: '3050',
    commune: i % 2,
    village: 3,
  };
}

type NoticeMatch = {
  kind: 'link' | 'registered';
  via: 'mother' | 'father';
  notice_id: string;
  notice_status: string;
  child_id: string;
  child_name: string | null;
  child_name_kh: string | null;
  child_sex: 'F' | 'M' | null;
  birth_date: string;
  facility_name: string | null;
  application: { id: string; status: string } | null;
};

type ParentLinkSpouse = {
  full_name: string;
  full_name_kh: string | null;
  first_name_en?: string | null;
  last_name_en?: string | null;
  first_name_kh?: string | null;
  last_name_kh?: string | null;
  national_id: string | null;
  dob: string | null;
  address: string | null;
  address_kh: string | null;
};

type ParentLinkHint = {
  marriage: {
    certificate_ref: string | null;
    spouse: ParentLinkSpouse;
  } | null;
  unregistered_spouse: ParentLinkSpouse | null;
  mother_address?: string | null;
  mother_address_kh?: string | null;
  mother_place_of_birth?: string | null;
  father_place_of_birth?: string | null;
  father_address?: string | null;
  father_address_kh?: string | null;
};

type IdentityCheck = {
  check_type: 'INFO';
  score: number;
  incorrect_fields: string[];
  matched: boolean;
  document_status: string | null;
  data_source: 'sandbox' | 'local';
};
type Village = { code: string; label: string; label_km?: string; commune_code: string };
type Facility = { code: string; name: string; type: string; village_code: string; location: string | null };
type Delivery = { agency: string; status: string; error: string | null };

function Deliveries({ items }: { items: Delivery[] }) {
  const { t, lang } = useI18n();
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((d) => {
        const agency = AGENCY_KEYS[d.agency] ? t(AGENCY_KEYS[d.agency]) : d.agency;
        const status = d.status === 'failed'
          ? t('hospital.deliveryFailed')
          : d.status === 'pending'
            ? t('hospital.deliveryPending')
            : d.status;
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

const localNow = () => toKhLocalInput(Date.now() - 25 * 60_000);

const splitFullName = (full: string | null | undefined): { last: string; first: string } => {
  const parts = (full ?? '').trim().split(/\s+/).filter(Boolean);
  return { last: parts[0] ?? '', first: parts.slice(1).join(' ') };
};

const joinNameParts = (last: string, first: string) => [last.trim(), first.trim()].filter(Boolean).join(' ');

const emptyForm = () => ({
  place_of_birth_type: 'facility',
  place_of_birth_other: '',
  place_village_code: '',
  attendant_type: 'midwife',
  attendant_other: '',
  mother_national_id: '',
  mother_last_name: '',
  mother_first_name: '',
  mother_last_name_kh: '',
  mother_first_name_kh: '',
  mother_dob: '',
  mother_id_address: '',
  mother_phone: '',
  village_code: '',
  father_last_name: '',
  father_first_name: '',
  father_last_name_kh: '',
  father_first_name_kh: '',
  father_national_id: '',
  father_id_address: '',
  father_phone: '',
  parents_married: '',
  paternity_acknowledged: false,
  baby_sex: 'F',
  born_at: localNow(),
  weight_grams: '3100',
  birth_type: 'single',
  birth_type_other: '',
  baby_last_name: '',
  baby_first_name: '',
  baby_last_name_kh: '',
  baby_first_name_kh: '',
  mother_place_of_birth: '',
  father_nationality: '',
  father_dob: '',
  father_place_of_birth: '',
  consent_given: false,
});
type Form = ReturnType<typeof emptyForm>;

function Choice({ name, value, options, onChange }: { name: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div role="radiogroup" className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-flow-col sm:auto-cols-fr sm:grid-cols-none">
      {options.map(([v, l]) => (
        <label
          key={v}
          className={cx(
            'flex min-h-[44px] cursor-pointer items-center justify-center rounded-lg border px-2.5 py-2 text-center text-sm font-semibold transition md:min-h-[40px]',
            value === v
              ? 'border-primary-500 bg-primary-50 text-primary-700 ring-1 ring-primary-500'
              : 'border-[#E2E8F0] bg-white text-[#4A5568] hover:border-primary-300',
          )}
        >
          <input type="radio" name={name} className="sr-only" checked={value === v} onChange={() => onChange(v)} />
          {l}
        </label>
      ))}
    </div>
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

const FIELD_GROUPS: [TranslationKey, string[]][] = [
  ['field.group.baby', ['baby_ref', 'baby_name', 'baby_name_kh', 'baby_sex', 'born_at', 'baby_dob', 'birth_type', 'birth_type_other']],
  ['field.group.mother', ['mother_national_id', 'mother_name', 'mother_name_kh', 'mother_dob', 'mother_id_address', 'mother_id_verified', 'mother_phone']],
  ['field.group.father', ['father_name', 'father_name_kh', 'father_national_id', 'father_id_address', 'father_phone', 'parents_married', 'paternity_acknowledged']],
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
        <p className="border-t border-[#E2E8F0] pt-1.5 text-[11px] text-[#596579]">{t('hospital.neverSent')}</p>
      </div>
    </details>
  );
}

function StepPill({
  step,
  active,
  done,
  title,
  onSelect,
}: {
  step: WizardStep;
  active: boolean;
  done: boolean;
  title: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cx(
        'flex min-h-[44px] flex-1 cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2 text-left transition',
        active
          ? 'border-primary-500 bg-primary-50 text-primary-800 ring-1 ring-primary-500'
          : done
            ? 'border-emerald-200 bg-emerald-50/50 text-[#1D1D1F] hover:border-emerald-300'
            : 'border-[#E2E8F0] bg-white text-[#525B6B] hover:border-[#CBD5E1]',
      )}
    >
      <span
        className={cx(
          'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold',
          active
            ? 'bg-primary-500 text-white'
            : done
              ? 'bg-emerald-600 text-white'
              : 'bg-[#F1F5F9] text-[#4A5568]',
        )}
      >
        {done && !active ? <Icon name="check" className="h-3.5 w-3.5" strokeWidth={2.6} /> : step}
      </span>
      <span className="min-w-0 truncate text-xs font-bold sm:text-sm">{title}</span>
    </button>
  );
}

function NewBirth({ session, onSent }: { session: StaffSession; onSent: () => void }) {
  const { t, label, lang } = useI18n();
  const demo = useDemo();
  const [step, setStep] = useState<WizardStep>(1);
  const [form, setForm] = useState(emptyForm);
  const [submission, setSubmission] = useState(newId);
  const [identity, setIdentity] = useState<IdentityCheck>();
  const [parentLink, setParentLink] = useState<ParentLinkHint | null>(null);
  const [mothers, setMothers] = useState<DemoMother[]>(LOCAL_DEMO_MOTHERS);
  const [source, setSource] = useState<DataSourceInfo>();
  const [notice, setNotice] = useState<NoticeMatch | null>();
  const [result, setResult] = useState<any>();
  const [villages, setVillages] = useState<Village[]>([]);
  const [demoCommunes, setDemoCommunes] = useState<string[]>([]);
  const [facility, setFacility] = useState<Facility>();
  const [current, setCurrent] = useState<string>();
  const [stepError, setStepError] = useState('');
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

  const villageLabelFor = useCallback(
    (code: string) => {
      const v = villages.find((x) => x.code === code);
      return v ? label(v.label, v.label_km) : '';
    },
    [villages, label],
  );

  const set = (patch: Partial<Form>) => {
    setStepError('');
    setForm((f) => ({ ...f, ...patch }));
  };

  const lookupParentLink = useCallback(
    (motherId: string | null, fatherId?: string | null, motherVerified = false) => {
      const ok = (v: string | null | undefined) => !!v && /^(\d{9,12}|DOC-\d{4,6})$/.test(v);
      if (!ok(motherId) && !ok(fatherId)) {
        if (!ok(motherId)) setParentLink(null);
        return;
      }
      api<ParentLinkHint>('/api/hospital/parent-links', {
        csrf: session.csrf,
        body: {
          mother_national_id: ok(motherId) ? motherId : null,
          father_national_id: ok(fatherId) ? fatherId : null,
        },
      })
        .then((res) => {
          setParentLink(res.marriage || res.unregistered_spouse ? res : null);
          setForm((prev) => {
            const sameMother = prev.mother_national_id === motherId;
            const sameFather = ok(fatherId) && prev.father_national_id === fatherId;
            const sandboxBirthplace = motherVerified && sameMother ? res.mother_place_of_birth : null;
            const canAutofillBirthplace = !prev.mother_place_of_birth
              || (demo.demo && prev.mother_place_of_birth === DEMO_MOTHER_BIRTHPLACES[prev.mother_national_id]);
            const demoFatherBirthplace = demo.demo ? DEMO_FATHER_BIRTHPLACES[prev.father_national_id] : undefined;
            const canAutofillFather = sameFather
              && (!prev.father_place_of_birth || prev.father_place_of_birth === demoFatherBirthplace);
            return {
              ...prev,
              mother_id_address: prev.mother_id_address || (sameMother ? res.mother_address : null) || '',
              father_id_address: prev.father_id_address || (sameMother && prev.father_national_id === (fatherId ?? '') ? res.father_address : null) || '',
              mother_place_of_birth: canAutofillBirthplace && sandboxBirthplace ? sandboxBirthplace : prev.mother_place_of_birth,
              father_place_of_birth: canAutofillFather
                ? res.father_place_of_birth || demoFatherBirthplace || '' : prev.father_place_of_birth,
            };
          });
        })
        .catch(() => {});
    },
    [session.csrf, demo.demo],
  );

  const [verifying, setVerifying] = useState(false);
  const [verifyNote, setVerifyNote] = useState('');
  const verification = useRef(0);
  const verifyId = useCallback(
    async (claim: { national_id: string; first_name: string; last_name: string; dob: string }, fatherId?: string) => {
      const request = ++verification.current;
      setVerifying(true);
      setVerifyNote('');
      setIdentity(undefined);
      try {
        const result = await api<IdentityCheck>('/api/hospital/verify-mother', { csrf: session.csrf, body: claim });
        if (request !== verification.current) return;
        setIdentity(result);
        lookupParentLink(claim.national_id, fatherId ?? null, result.matched);
      } catch (e) {
        if (request === verification.current) setVerifyNote(e instanceof Error ? serviceError(lang, e.message, e instanceof ApiError ? e.status : undefined) : '');
      } finally {
        if (request === verification.current) setVerifying(false);
      }
    },
    [session.csrf, lang, lookupParentLink],
  );

  const lookupNotice = useCallback(
    (motherId: string, fatherId: string) => {
      const ok = (v: string) => /^(\d{9,12}|DOC-\d{4,6})$/.test(v);
      if (!ok(motherId) && !ok(fatherId)) return setNotice(undefined);
      api('/api/hospital/birth-notice-lookup', {
        csrf: session.csrf,
        body: { mother_national_id: ok(motherId) ? motherId : null, father_national_id: ok(fatherId) ? fatherId : null },
      })
        .then((data) => setNotice(data.match))
        .catch(() => setNotice(undefined));
    },
    [session.csrf],
  );

  const applyNotice = (n: NoticeMatch) => {
    const baby = splitFullName(n.child_name);
    const babyKh = splitFullName(n.child_name_kh);
    set({
      baby_last_name: baby.last || form.baby_last_name,
      baby_first_name: baby.first || form.baby_first_name,
      baby_last_name_kh: babyKh.last || form.baby_last_name_kh,
      baby_first_name_kh: babyKh.first || form.baby_first_name_kh,
      baby_sex: n.child_sex ?? form.baby_sex,
      born_at: `${n.birth_date}T09:00`,
    });
  };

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
    void verifyId(
      { national_id: form.mother_national_id, first_name: form.mother_first_name, last_name: form.mother_last_name, dob: form.mother_dob },
      form.father_national_id,
    );
    lookupNotice(form.mother_national_id, form.father_national_id);
  };

  const editedMother = () => {
    verification.current++;
    setVerifying(false);
    setIdentity(undefined);
    setVerifyNote('');
  };

  const fill = useCallback(
    (m: DemoMother) => {
      const inCommune = villages.filter((v) => v.commune_code === demoCommunes[m.commune]);
      const chosenVillage = inCommune[m.village % inCommune.length];
      const fallbackVillageAddr = chosenVillage ? `${chosenVillage.label}, Cambodia` : '';
      setIdentity(undefined);
      setVerifyNote('');
      setNotice(undefined);
      setParentLink(null);
      setStepError('');
      setCurrent(m.key);
      setStep(1);
      const motherKh = splitFullName(m.label_km?.replace(' (ភ្ជាប់)', ''));
      const father = splitFullName(m.father);
      const fatherKh = splitFullName(m.father_km);
      const baby = splitFullName(m.baby);
      const babyKh = splitFullName(m.baby_km);
      setForm({
        ...emptyForm(),
        mother_national_id: m.id,
        mother_last_name: m.last,
        mother_first_name: m.first,
        mother_last_name_kh: motherKh.last,
        mother_first_name_kh: motherKh.first,
        mother_dob: m.dob,
        mother_id_address: m.motherIdAddress ?? fallbackVillageAddr,
        mother_place_of_birth: m.motherBirthplace ?? DEMO_MOTHER_BIRTHPLACES[m.id] ?? '',
        mother_phone: m.phone,
        father_last_name: father.last,
        father_first_name: father.first,
        father_last_name_kh: fatherKh.last,
        father_first_name_kh: fatherKh.first,
        father_national_id: m.fatherId ?? '',
        father_id_address: m.father ? (m.fatherIdAddress ?? fallbackVillageAddr) : '',
        father_dob: m.fatherDob ?? '',
        father_place_of_birth: m.fatherBirthplace ?? DEMO_FATHER_BIRTHPLACES[m.fatherId ?? ''] ?? '',
        father_phone: m.fatherPhone,
        father_nationality: m.father ? 'khmer' : '',
        parents_married: m.married,
        born_at: m.bornOn ? `${m.bornOn}T09:00` : localNow(),
        baby_last_name: baby.last,
        baby_first_name: baby.first,
        baby_last_name_kh: babyKh.last,
        baby_first_name_kh: babyKh.first,
        baby_sex: m.sex,
        weight_grams: m.weight,
        village_code: chosenVillage?.code ?? '',
      });
      if (m.id) void verifyId({ national_id: m.id, first_name: m.first, last_name: m.last, dob: m.dob }, m.fatherId);
      else if (m.fatherId) lookupParentLink(null, m.fatherId);
      lookupNotice(m.id, m.fatherId ?? '');
    },
    [villages, demoCommunes, verifyId, lookupNotice, lookupParentLink],
  );

  const started = useRef(false);
  useEffect(() => {
    if (!demo.demo || !villages.length || !mothersReady || started.current) return;
    started.current = true;
    fill(mothers[0]);
  }, [demo.demo, villages, mothersReady, mothers, fill]);
  const currentMother = mothers.find((m) => m.key === current);
  const hasDemoBirthplace = currentMother && !currentMother.motherBirthplace
    && form.mother_place_of_birth === DEMO_MOTHER_BIRTHPLACES[currentMother.id];
  const hasDemoFatherBirthplace = demo.demo
    && form.father_place_of_birth === DEMO_FATHER_BIRTHPLACES[form.father_national_id];

  const [duplicate, setDuplicate] = useState(false);

  const step1Done =
    /^(\d{9,12}|DOC-\d{4,6})$/.test(form.mother_national_id) &&
    form.mother_last_name.trim().length > 0 &&
    form.mother_first_name.trim().length > 0 &&
    Boolean(form.village_code);

  const step2Done =
    Boolean(form.born_at) &&
    Number(form.weight_grams) >= 300 &&
    (form.place_of_birth_type === 'facility' || Boolean(form.place_village_code));

  const submit = (e?: FormEvent, confirmDifferent = false) => {
    e?.preventDefault();
    setStepError('');
    if (!step1Done) {
      setStep(1);
      setStepError(t('hospital.step1Incomplete'));
      return;
    }
    if (!step2Done) {
      setStep(2);
      setStepError(t('hospital.step2Incomplete'));
      return;
    }
    if (!form.consent_given) {
      setStep(3);
      setStepError(t('hospital.consentRequired'));
      return;
    }

    void run('send', async () => {
      const composedBabyName = joinNameParts(form.baby_last_name, form.baby_first_name) || null;
      const composedBabyNameKh = joinNameParts(form.baby_last_name_kh, form.baby_first_name_kh) || null;
      const composedMotherNameKh = joinNameParts(form.mother_last_name_kh, form.mother_first_name_kh) || null;
      const composedFatherName = joinNameParts(form.father_last_name, form.father_first_name) || null;
      const composedFatherNameKh = joinNameParts(form.father_last_name_kh, form.father_first_name_kh) || null;
      const {
        baby_last_name: _bl,
        baby_first_name: _bf,
        baby_last_name_kh: _blk,
        baby_first_name_kh: _bfk,
        mother_last_name_kh: _mlk,
        mother_first_name_kh: _mfk,
        father_last_name: _fl,
        father_first_name: _ff,
        father_last_name_kh: _flk,
        father_first_name_kh: _ffk,
        ...payloadFields
      } = form;
      let data: any;
      try {
        data = await api('/api/hospital/births', {
          csrf: session.csrf,
          body: {
            ...payloadFields,
            submission_id: submission,
            born_at: fromKhLocalInput(form.born_at),
            weight_grams: Number(form.weight_grams),
            baby_name: composedBabyName,
            baby_name_kh: composedBabyNameKh,
            mother_name_kh: composedMotherNameKh,
            mother_id_address: form.mother_id_address.trim() || null,
            father_name: composedFatherName,
            father_name_kh: (composedFatherName && composedFatherNameKh) || null,
            father_national_id: (composedFatherName && form.father_national_id) || null,
            father_id_address: (composedFatherName && form.father_id_address.trim()) || null,
            mother_phone: form.mother_phone.trim() || null,
            mother_place_of_birth: form.mother_place_of_birth.trim() || null,
            father_nationality: (composedFatherName && form.father_nationality) || null,
            father_dob: (composedFatherName && form.father_dob) || null,
            father_place_of_birth: (composedFatherName && form.father_place_of_birth.trim()) || null,
            not_duplicate: confirmDifferent,
            mother_first_name: form.mother_first_name.trim(),
            mother_last_name: form.mother_last_name.trim(),
            mother_dob: form.mother_dob || null,
            father_phone: (composedFatherName && form.father_phone.trim()) || null,
            place_village_code: form.place_of_birth_type === 'facility' ? null : form.place_village_code || null,
            place_of_birth_other: form.place_of_birth_type === 'other' ? form.place_of_birth_other.trim() : null,
            attendant_other: form.attendant_type === 'other' ? form.attendant_other.trim() : null,
            birth_type_other: form.birth_type === 'other' ? form.birth_type_other.trim() : null,
            parents_married: form.parents_married === 'yes' ? true : form.parents_married === 'no' ? false : null,
            paternity_acknowledged: form.parents_married === 'no' && !!composedFatherName && form.paternity_acknowledged,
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
      setForm(emptyForm());
      setIdentity(undefined);
      setNotice(undefined);
      setParentLink(null);
      setCurrent(undefined);
      setStep(1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  };

  const retry = () =>
    run('retry', async () => {
      const data = await api(`/api/hospital/births/${result.id}/retry`, { csrf: session.csrf, method: 'POST' });
      setResult({ ...result, deliveries: data.deliveries });
      onSent();
    });

  const linkedSpouse = parentLink?.marriage?.spouse ?? parentLink?.unregistered_spouse;
  const fatherFullName = joinNameParts(form.father_last_name, form.father_first_name);
  const spouseAlreadyLinked = !!(linkedSpouse && fatherFullName === linkedSpouse.full_name);

  return (
    <div className="w-full space-y-5">
      {/* Delivery Receipt View */}
      {result && (
        <Card
          title={
            <span className="flex flex-wrap items-center gap-2">
              {t('hospital.recordedAs')}
              <span className="rounded bg-primary-50 px-2 py-0.5 font-mono text-sm text-primary-700">{result.baby_ref}</span>
              {result.tracking_number && (
                <span className="text-sm font-normal text-[#4A5568]">
                  · {t('reg.trackingNo')} <span className="font-mono font-semibold text-[#1d1d1f]">{result.tracking_number}</span>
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
                {t('hospital.linkedReceipt', { notice: result.linked.notice_id, child: result.linked.child_id })}
              </Alert>
            )}
            <div className="grid gap-3">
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
            <p className="text-xs text-[#596579]">{t('hospital.nextStepNote')}</p>
            {result.deliveries.some((d: Delivery) => d.status !== 'delivered') && (
              <Button variant="secondary" icon="refresh" busy={busy === 'retry'} onClick={retry}>
                {t('hospital.retryFailed')}
              </Button>
            )}
          </div>
        </Card>
      )}

      {/* Calm Facility Strip + Single Compact Demo Dropdown */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-white px-4 py-3.5 shadow-2xs sm:px-5">
        <div className="flex flex-wrap items-center gap-2.5 text-sm">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
            <Icon name="hospital" className="h-4 w-4" />
          </span>
          <div>
            <p className="font-bold text-[#1D1D1F]">{facility ? label(facility.name) : '…'}</p>
            <p className="flex items-center gap-1.5 text-xs text-[#525B6B]">
              <span className="font-mono font-semibold">{facility?.code ?? '…'}</span>
              <span>·</span>
              <span>{facility ? t(facility.type === 'private' ? 'hn.facility.private' : 'hn.facility.public') : ''}</span>
            </p>
          </div>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
          {demo.demo && mothers.length > 0 && (
            <div className="w-full sm:w-64">
              <Select
                value={current ?? ''}
                onChange={(key) => {
                  const found = mothers.find((m) => m.key === key);
                  if (found) fill(found);
                }}
                options={mothers.map((m) => ({
                  value: m.key,
                  label: `${m.label_km ? `${m.label_km} · ` : ''}${m.label}${m.docStatus && m.docStatus !== 'VALID' ? ' ⚠️' : ''}`,
                  sublabel: m.id || m.fatherId || undefined,
                }))}
                placeholder={t('hospital.demoMother')}
                ariaLabel={t('hospital.demoMother')}
              />
            </div>
          )}
          <DataSourceBadge info={source} />
        </div>
      </div>

      {/* 3-Step Guided Wizard Bar */}
      <nav aria-label={t('hospital.wizardAria')} className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <StepPill step={1} active={step === 1} done={step1Done} title={t('hospital.cardMother')} onSelect={() => setStep(1)} />
        <StepPill step={2} active={step === 2} done={step2Done} title={t('hospital.cardBaby')} onSelect={() => setStep(2)} />
        <StepPill step={3} active={step === 3} done={form.consent_given} title={t('hospital.cardFather')} onSelect={() => setStep(3)} />
      </nav>

      {/* Focused Single-Step Card */}
      <form onSubmit={submit} noValidate className="min-w-0 space-y-5">
        {stepError && <Alert tone="amber">{stepError}</Alert>}

        {step === 1 && (
          <Card
            title={t('hospital.cardMother')}
            subtitle={t('hospital.cardMotherSub')}
            icon="mother"
            action={<LegalBasis refs={LEGAL.noticeFields} />}
          >
            <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="min-w-0 sm:col-span-2">
                <label className="label min-w-0">
                  {t('hospital.nationalId')} <span className="hint">· {t('hn.notOnNotice')}</span>
                </label>
                <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                  <input
                    id="nid"
                    className="field !mt-0 font-mono tracking-wider sm:flex-1"
                    autoComplete="off"
                    pattern="(\d{9,12}|DOC-\d{4,6})"
                    placeholder="DOC-0184"
                    value={form.mother_national_id}
                    onChange={(e) => {
                      set({
                        mother_national_id: e.target.value.toUpperCase().replace(/[^\dDOC-]/g, '').slice(0, 12),
                        mother_place_of_birth: '',
                      });
                      editedMother();
                      setCurrent(undefined);
                    }}
                    onBlur={() => lookupParentLink(form.mother_national_id, form.father_national_id)}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    icon={identity?.matched ? 'check' : identity ? 'alert' : 'shield'}
                    busy={verifying}
                    onClick={onVerify}
                    className={cx(
                      'max-w-full shrink-0 !min-h-[44px] whitespace-normal text-center sm:px-5',
                      identity?.matched && '!border-emerald-300 !bg-emerald-50 !text-emerald-800 hover:!bg-emerald-100',
                      identity && !identity.matched && '!border-amber-300 !bg-amber-50 !text-amber-900 hover:!bg-amber-100',
                    )}
                  >
                    {verifying
                      ? t('hospital.verifyingShort')
                      : identity?.matched
                        ? t('hospital.verifiedMatchShort')
                        : identity
                          ? identity.document_status === null
                            ? t('hospital.verifyNoRecordShort')
                            : identity.incorrect_fields.length
                              ? t('hospital.ekycMismatch', {
                                  fields: identity.incorrect_fields.map((f) => t(`hospital.ekyc.${f}` as TranslationKey)).join(', '),
                                })
                              : t('hospital.verifyDocShort', { status: t(`hospital.doc.${identity.document_status}` as TranslationKey) })
                          : t('hospital.verifyId')}
                  </Button>
                </div>
              </div>

              {currentMother?.noMotherId && !form.mother_national_id && (
                <div className="sm:col-span-2"><Alert tone="amber">{t('hospital.demoNoMotherId')}</Alert></div>
              )}

              <label className="label min-w-0">
                {t('hospital.motherLastNameKh')}
                <input className="field" maxLength={30} placeholder="ទេព" value={form.mother_last_name_kh} onChange={(e) => set({ mother_last_name_kh: e.target.value })} />
              </label>
              <label className="label min-w-0">
                {t('hospital.motherFirstNameKh')}
                <input className="field" maxLength={30} placeholder="សុជាតា" value={form.mother_first_name_kh} onChange={(e) => set({ mother_first_name_kh: e.target.value })} />
              </label>

              <label className="label min-w-0">
                {t('hospital.motherLastName')}
                <input className="field" maxLength={40} placeholder="TEP" value={form.mother_last_name} onChange={(e) => { set({ mother_last_name: e.target.value }); editedMother(); }} />
              </label>
              <label className="label min-w-0">
                {t('hospital.motherFirstName')}
                <input className="field" maxLength={40} placeholder="Socheata" value={form.mother_first_name} onChange={(e) => { set({ mother_first_name: e.target.value }); editedMother(); }} />
              </label>

              <div className="min-w-0 sm:col-span-2">
                <span className="label">{t('hospital.motherDob')}</span>
                <DatePicker value={form.mother_dob} onChange={(v) => { set({ mother_dob: v }); editedMother(); }} ariaLabel={t('hospital.motherDob')} />
              </div>

              <label className="label min-w-0 sm:col-span-2">
                {t('hospital.motherIdAddress')} <span className="hint">{t('hospital.idAddressHint')}</span>
                <input
                  className="field"
                  maxLength={180}
                  placeholder="Veal Vong, Prampir Meakkakra, Phnom Penh, Cambodia"
                  value={form.mother_id_address}
                  onChange={(e) => set({ mother_id_address: e.target.value })}
                />
              </label>

              <div className="min-w-0 sm:col-span-2">
                <span className="label">{t('hn.residence')}</span>
                <Select
                  value={form.village_code}
                  onChange={(code) => set({ village_code: code })}
                  options={villageOptions}
                  searchable
                  placeholder={t('hospital.chooseVillage')}
                  searchPlaceholder={t('hospital.searchVillage')}
                  ariaLabel={t('hn.residence')}
                />
              </div>

              {/* Inline marriage discovery or validation warning (no separate e-KYC match banner) */}
              {(verifyNote || linkedSpouse) && (
                <div className="space-y-2.5 sm:col-span-2">
                  {verifyNote && <Alert tone="amber">{verifyNote}</Alert>}
                  {linkedSpouse && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50/70 px-4 py-3 text-sm">
                      <p className="font-semibold text-[#1D1D1F]">
                        {parentLink?.marriage
                          ? t('hospital.spouseLinkedTitle', {
                              spouse: `${linkedSpouse.full_name_kh ? `${linkedSpouse.full_name_kh} · ` : ''}${linkedSpouse.full_name}`,
                              cert: parentLink.marriage.certificate_ref ?? 'MOI',
                            })
                          : t('hospital.spouseLinkedUnmarried', {
                              spouse: `${linkedSpouse.full_name_kh ? `${linkedSpouse.full_name_kh} · ` : ''}${linkedSpouse.full_name}`,
                            })}
                      </p>
                      <Pill tone={spouseAlreadyLinked ? 'green' : 'blue'}>
                        {spouseAlreadyLinked ? t('hospital.spouseLinkedDone') : t('hospital.spouseAvailable')}
                      </Pill>
                    </div>
                  )}
                </div>
              )}

              <details className="sm:col-span-2 rounded-xl border border-[#E2E8F0] bg-[#FAFBFD] px-4 py-3">
                <summary className="cursor-pointer list-none text-xs font-semibold text-primary-600 hover:underline">
                  + {t('hospital.moreMotherDetails')}
                </summary>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="label min-w-0">
                    {t('hn.motherPhone')}
                    <input className="field" inputMode="tel" maxLength={20} value={form.mother_phone} onChange={(e) => set({ mother_phone: e.target.value })} />
                  </label>
                  <label className="label min-w-0">
                    {t('rec.motherPlace')} <span className="hint">· {t(hasDemoBirthplace ? 'hospital.demoBirthplace' : 'hospital.recordHint')}</span>
                    <input className="field" maxLength={100} value={form.mother_place_of_birth} onChange={(e) => set({ mother_place_of_birth: e.target.value })} />
                  </label>
                </div>
              </details>
            </div>

            <div className="mt-6 flex justify-end border-t border-[#E2E8F0] pt-4">
              <Button type="button" icon="arrow" onClick={() => setStep(2)} className="!min-h-[44px] px-5">
                {t('hospital.nextBaby')}
              </Button>
            </div>
          </Card>
        )}

        {step === 2 && (
          <Card title={t('hospital.cardBaby')} subtitle={t('hospital.cardBabySub')} icon="baby">
            {notice && notice.kind === 'link' && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50/70 px-4 py-3 text-sm">
                <div>
                  <p className="font-semibold text-[#1D1D1F]">
                    {t('hospital.noticeLinkTitle', {
                      notice: notice.notice_id,
                      child: label(notice.child_name ?? notice.child_id, notice.child_name_kh ?? undefined),
                      date: notice.birth_date,
                      facility: notice.facility_name ?? '—',
                      via: t(notice.via === 'father' ? 'hospital.viaFather' : 'hospital.viaMother'),
                    })}
                  </p>
                  <p className="text-xs text-[#525B6B]">
                    {t('hospital.noticeLinkBody', {
                      notice: notice.notice_id,
                      date: notice.birth_date,
                      facility: notice.facility_name ?? '—',
                      via: t(notice.via === 'father' ? 'hospital.viaFather' : 'hospital.viaMother'),
                    })}
                  </p>
                </div>
                <Button type="button" variant="secondary" icon="check" className="text-xs" onClick={() => applyNotice(notice)}>
                  {t('hospital.noticeUse')}
                </Button>
              </div>
            )}

            {notice && notice.kind === 'registered' && (
              <p className="mb-4 text-xs font-medium text-[#525B6B]">
                {t('hospital.noticeSibling', {
                  notice: notice.notice_id,
                  child: label(notice.child_name ?? notice.child_id, notice.child_name_kh ?? undefined),
                  date: notice.birth_date,
                })}
              </p>
            )}

            <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="label min-w-0">
                {t('hospital.babyLastNameKh')} <span className="hint">{t('hospital.babyNameHint')}</span>
                <input className="field" maxLength={30} placeholder="ទេព" value={form.baby_last_name_kh} onChange={(e) => set({ baby_last_name_kh: e.target.value })} />
              </label>
              <label className="label min-w-0">
                {t('hospital.babyFirstNameKh')} <span className="hint">{t('hospital.babyNameHint')}</span>
                <input className="field" maxLength={30} placeholder="ដារ៉ា" value={form.baby_first_name_kh} onChange={(e) => set({ baby_first_name_kh: e.target.value })} />
              </label>
              <label className="label min-w-0">
                {t('hospital.babyLastName')} <span className="hint">{t('hospital.babyNameHint')}</span>
                <input className="field" maxLength={30} placeholder="TEP" value={form.baby_last_name} onChange={(e) => set({ baby_last_name: e.target.value })} />
              </label>
              <label className="label min-w-0">
                {t('hospital.babyFirstName')} <span className="hint">{t('hospital.babyNameHint')}</span>
                <input className="field" maxLength={30} placeholder="Dara" value={form.baby_first_name} onChange={(e) => set({ baby_first_name: e.target.value })} />
              </label>

              <div className="min-w-0">
                <span className="label">{t('hospital.sex')}</span>
                <Choice
                  name="sex"
                  value={form.baby_sex}
                  onChange={(v) => set({ baby_sex: v })}
                  options={[['F', t('sex.F')], ['M', t('sex.M')]]}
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
                    value={form.weight_grams}
                    onChange={(e) => set({ weight_grams: e.target.value })}
                  />
                  <span className="pointer-events-none absolute top-1/2 right-3 mt-0.5 -translate-y-1/2 text-xs font-medium text-[#596579]">
                    {t('hospital.grams')}
                  </span>
                </div>
              </label>

              <div className="min-w-0">
                <span className="label">
                  {t('hospital.bornAt')} <span className="hint">· {ZONE_LABEL}</span>
                </span>
                <DateTimePicker value={form.born_at} onChange={(v) => set({ born_at: v })} ariaLabel={t('hospital.bornAt')} />
              </div>
              <div className="min-w-0">
                <span className="label">{t('hn.birthType')}</span>
                <Select
                  value={form.birth_type}
                  onChange={(v) => set({ birth_type: v })}
                  ariaLabel={t('hn.birthType')}
                  options={[
                    { value: 'single', label: t('hn.birth.single') },
                    { value: 'twin', label: t('hn.birth.twin') },
                    { value: 'triplet', label: t('hn.birth.triplet') },
                    { value: 'quadruplet', label: t('hn.birth.quadruplet') },
                    { value: 'other', label: t('hn.birth.other') },
                  ]}
                />
              </div>

              {form.birth_type === 'other' && (
                <label className="label min-w-0 sm:col-span-2">
                  {t('hn.describe')}
                  <input className="field" minLength={2} maxLength={60} value={form.birth_type_other} onChange={(e) => set({ birth_type_other: e.target.value })} />
                </label>
              )}

              <details
                open={form.place_of_birth_type !== 'facility' || form.attendant_type === 'other'}
                className="sm:col-span-2 rounded-xl border border-[#E2E8F0] bg-[#FAFBFD] px-4 py-3"
              >
                <summary className="cursor-pointer list-none text-xs font-semibold text-primary-600 hover:underline">
                  + {t('hospital.moreDeliveryDetails')}
                </summary>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="min-w-0">
                    <span className="label">{t('hn.placeType')}</span>
                    <Select
                      value={form.place_of_birth_type}
                      onChange={(v) => set({ place_of_birth_type: v })}
                      ariaLabel={t('hn.placeType')}
                      options={[
                        { value: 'facility', label: t('hn.place.facility') },
                        { value: 'home', label: t('hn.place.home') },
                        { value: 'other', label: t('hn.place.other') },
                      ]}
                    />
                  </div>
                  <div className="min-w-0">
                    <span className="label">{t('hn.attendant')}</span>
                    <Select
                      value={form.attendant_type}
                      onChange={(v) => set({ attendant_type: v })}
                      ariaLabel={t('hn.attendant')}
                      options={[
                        { value: 'midwife', label: t('hn.att.midwife') },
                        { value: 'doctor', label: t('hn.att.doctor') },
                        { value: 'surgeon', label: t('hn.att.surgeon') },
                        { value: 'other', label: t('hn.att.other') },
                      ]}
                    />
                  </div>
                  {form.place_of_birth_type !== 'facility' && (
                    <>
                      {form.place_of_birth_type === 'other' && (
                        <label className="label min-w-0 sm:col-span-2">
                          {t('hn.placeOther')}
                          <input className="field" minLength={2} maxLength={60} value={form.place_of_birth_other} onChange={(e) => set({ place_of_birth_other: e.target.value })} />
                        </label>
                      )}
                      <div className="min-w-0 sm:col-span-2">
                        <span className="label">{t('hn.placeVillage')}</span>
                        <Select
                          value={form.place_village_code}
                          onChange={(code) => set({ place_village_code: code })}
                          options={villageOptions}
                          searchable
                          placeholder={t('hospital.chooseVillage')}
                          searchPlaceholder={t('hospital.searchVillage')}
                          ariaLabel={t('hn.placeVillage')}
                        />
                      </div>
                    </>
                  )}
                  {form.attendant_type === 'other' && (
                    <label className="label min-w-0 sm:col-span-2">
                      {t('hn.describe')}
                      <input className="field" minLength={2} maxLength={60} value={form.attendant_other} onChange={(e) => set({ attendant_other: e.target.value })} />
                    </label>
                  )}
                </div>
              </details>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-4">
              <Button type="button" variant="secondary" onClick={() => setStep(1)} className="!min-h-[44px]">
                {t('common.back')}
              </Button>
              <Button type="button" icon="arrow" onClick={() => setStep(3)} className="!min-h-[44px] px-5">
                {t('hospital.nextFather')}
              </Button>
            </div>
          </Card>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <Card title={t('hospital.cardFather')} subtitle={t('hospital.cardFatherSub')} icon="father">
              <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
                {linkedSpouse && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50/70 px-4 py-3 text-sm sm:col-span-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#1D1D1F]">
                        {parentLink?.marriage
                          ? t('hospital.spouseLinkedTitle', {
                              spouse: `${linkedSpouse.full_name_kh ? `${linkedSpouse.full_name_kh} · ` : ''}${linkedSpouse.full_name}`,
                              cert: parentLink.marriage.certificate_ref ?? 'MOI',
                            })
                          : t('hospital.spouseLinkedUnmarried', {
                              spouse: `${linkedSpouse.full_name_kh ? `${linkedSpouse.full_name_kh} · ` : ''}${linkedSpouse.full_name}`,
                            })}
                      </p>
                      {linkedSpouse.address && (
                        <p className="mt-0.5 text-xs text-[#525B6B]">{linkedSpouse.address}</p>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant={spouseAlreadyLinked ? 'ghost' : 'secondary'}
                      icon="check"
                      className="!min-h-[44px] text-xs md:!min-h-[40px]"
                      disabled={spouseAlreadyLinked}
                      onClick={() => {
                        const sp = splitFullName(linkedSpouse.full_name);
                        const spKh = splitFullName(linkedSpouse.full_name_kh);
                        set({
                          parents_married: parentLink?.marriage ? 'yes' : 'no',
                          father_last_name: linkedSpouse.last_name_en ?? sp.last,
                          father_first_name: linkedSpouse.first_name_en ?? sp.first,
                          father_last_name_kh: linkedSpouse.last_name_kh ?? spKh.last,
                          father_first_name_kh: linkedSpouse.first_name_kh ?? spKh.first,
                          father_national_id: linkedSpouse.national_id ?? form.father_national_id,
                          father_id_address: linkedSpouse.address ?? form.father_id_address,
                          father_dob: linkedSpouse.dob ?? form.father_dob,
                          father_place_of_birth: linkedSpouse.national_id === form.father_national_id
                            ? form.father_place_of_birth
                            : (demo.demo ? DEMO_FATHER_BIRTHPLACES[linkedSpouse.national_id ?? ''] : undefined) ?? '',
                          father_nationality: 'khmer',
                        });
                        if (linkedSpouse.national_id) lookupParentLink(form.mother_national_id, linkedSpouse.national_id);
                      }}
                    >
                      {spouseAlreadyLinked ? t('hospital.spouseLinkedDone') : t('hospital.spouseLinkedAction')}
                    </Button>
                  </div>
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

                <label className="label min-w-0">
                  {t('hospital.fatherLastNameKh')} <span className="hint">{t('hospital.optional')}</span>
                  <input className="field" maxLength={30} placeholder="ចាន់" value={form.father_last_name_kh} onChange={(e) => set({ father_last_name_kh: e.target.value })} />
                </label>
                <label className="label min-w-0">
                  {t('hospital.fatherFirstNameKh')} <span className="hint">{t('hospital.optional')}</span>
                  <input className="field" maxLength={30} placeholder="វិចិត្រ" value={form.father_first_name_kh} onChange={(e) => set({ father_first_name_kh: e.target.value })} />
                </label>

                <label className="label min-w-0">
                  {t('hospital.fatherLastName')} <span className="hint">{t('hospital.optional')}</span>
                  <input className="field" maxLength={30} placeholder="CHAN" value={form.father_last_name} onChange={(e) => set({ father_last_name: e.target.value })} />
                </label>
                <label className="label min-w-0">
                  {t('hospital.fatherFirstName')} <span className="hint">{t('hospital.optional')}</span>
                  <input className="field" maxLength={30} placeholder="Vichet" value={form.father_first_name} onChange={(e) => set({ father_first_name: e.target.value })} />
                </label>

                <label className="label min-w-0">
                  {t('hospital.fatherId')} <span className="hint">{t('hospital.optional')} · {t('hospital.fatherIdHint')}</span>
                  <input
                    className="field font-mono tracking-wider"
                    autoComplete="off"
                    disabled={!fatherFullName}
                    pattern="(\d{9,12}|DOC-\d{4,6})"
                    value={form.father_national_id}
                    onChange={(e) => {
                      const fatherId = e.target.value.toUpperCase().replace(/[^\dDOC-]/g, '').slice(0, 12);
                      set({
                        father_national_id: fatherId,
                        father_place_of_birth: form.father_national_id && form.father_national_id !== fatherId ? '' : form.father_place_of_birth,
                      });
                    }}
                    onBlur={() => {
                      lookupNotice(form.mother_national_id, form.father_national_id);
                      lookupParentLink(form.mother_national_id, form.father_national_id);
                    }}
                  />
                </label>

                <label className="label min-w-0">
                  {t('hospital.fatherIdAddress')} <span className="hint">{t('hospital.optional')}</span>
                  <input
                    className="field"
                    maxLength={180}
                    disabled={!fatherFullName}
                    placeholder="Veal Vong, Prampir Meakkakra, Phnom Penh, Cambodia"
                    value={form.father_id_address}
                    onChange={(e) => set({ father_id_address: e.target.value })}
                  />
                </label>

                {form.parents_married === 'no' && (
                  <div className="min-w-0 sm:col-span-2">
                    {fatherFullName ? (
                      <Checkbox
                        checked={form.paternity_acknowledged}
                        onChange={(checked) => set({ paternity_acknowledged: checked })}
                        className="rounded-lg border border-[#E2E8F0] p-3.5"
                      >
                        <span>
                          <strong>{t('hn.ack', { father: fatherFullName })}</strong>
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

                {fatherFullName && (
                  <details className="sm:col-span-2 rounded-xl border border-[#E2E8F0] bg-[#FAFBFD] px-4 py-3">
                    <summary className="cursor-pointer list-none text-xs font-semibold text-primary-600 hover:underline">
                      + {t('hospital.moreFatherDetails')}
                    </summary>
                    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="label min-w-0">
                        {t('hn.fatherPhone')}
                        <input
                          className="field"
                          inputMode="tel"
                          maxLength={20}
                          value={form.father_phone}
                          onChange={(e) => set({ father_phone: e.target.value })}
                        />
                      </label>
                      <div className="min-w-0">
                        <span className="label">{t('rec.fatherDob')}</span>
                        <DatePicker value={form.father_dob} onChange={(v) => set({ father_dob: v })} ariaLabel={t('rec.fatherDob')} />
                      </div>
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
                      <label className="label min-w-0 sm:col-span-2">
                        {t('rec.fatherPlace')} {hasDemoFatherBirthplace && <span className="hint">· {t('hospital.demoBirthplace')}</span>}
                        <input className="field" maxLength={100} value={form.father_place_of_birth} onChange={(e) => set({ father_place_of_birth: e.target.value })} />
                      </label>
                    </div>
                  </details>
                )}
              </div>
            </Card>

            {/* Compact Summary + Consent + Primary Submit */}
            <Card>
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-[#E2E8F0] bg-[#FAFBFD] px-4 py-2.5 text-xs text-[#4A5568]">
                  <span>
                    <strong className="text-[#1D1D1F]">{t('parent.mother')}:</strong>{' '}
                    {form.mother_last_name} {form.mother_first_name} ({form.mother_national_id || '—'})
                  </span>
                  <span>·</span>
                  <span>
                    <strong className="text-[#1D1D1F]">{t('gfx.childName')}:</strong>{' '}
                    {[form.baby_last_name.trim(), form.baby_first_name.trim()].filter(Boolean).join(' ') || t('commune.notNamedYet')} ({form.baby_sex === 'F' ? t('sex.F') : t('sex.M')})
                  </span>
                  {form.village_code && (
                    <>
                      <span>·</span>
                      <span>{villageLabelFor(form.village_code)}</span>
                    </>
                  )}
                </div>

                <Checkbox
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
                  <Alert tone="amber" title={t('hospital.dupTitle')}>
                    <p>{t('hospital.dupBody')}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button variant="secondary" className="text-xs" busy={busy === 'send'} onClick={() => submit(undefined, true)}>{t('hospital.dupSendAnyway')}</Button>
                      <Button variant="ghost" className="text-xs" onClick={() => setDuplicate(false)}>{t('hospital.dupCancel')}</Button>
                    </div>
                  </Alert>
                )}
                {error && <Alert tone="red">{error}</Alert>}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Button type="button" variant="secondary" onClick={() => setStep(2)} className="!min-h-[44px]">
                    {t('common.back')}
                  </Button>
                  <Button type="submit" busy={busy === 'send'} icon="arrow" className="w-full !min-h-[44px] px-6 sm:w-auto">
                    {t('hospital.submitBirth')}
                  </Button>
                </div>
              </div>
            </Card>
          </div>
        )}
      </form>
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
          (b.baby_name_kh ?? '').toLowerCase().includes(term) ||
          b.mother_name.toLowerCase().includes(term) ||
          (b.mother_name_kh ?? '').toLowerCase().includes(term) ||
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
                  {b.baby_name_kh ? `${b.baby_name_kh} · ` : ''}
                  {b.baby_name ?? <span className="font-normal text-[#596579]">{t('hospital.noNameYet')}</span>}
                </div>
                <div className="font-mono text-xs text-[#596579]">
                  {b.baby_ref} · {b.baby_sex === 'F' ? t('sex.F') : t('sex.M')}
                </div>
              </td>
              <td className="td whitespace-nowrap">{formatDateTime(b.born_at)}</td>
              <td className="td">
                {b.mother_name_kh ? <span className="block font-semibold text-[#1D1D1F]">{b.mother_name_kh}</span> : null}
                <span>{b.mother_name}</span>
              </td>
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
  const count: number | undefined = births.data?.items?.length;

  useEffect(() => {
    onCount(count);
  }, [count, onCount]);

  if (tab === 'sent') return <Births session={session} data={births.data} error={births.error} refresh={births.refresh} />;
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
      ]}
      activeNav={tab}
      onNavChange={(id) => setTab(id as HospitalTab)}
    >
      {(session) => <Workspace session={session} tab={tab} onCount={setSentCount} />}
    </AgencyShell>
  );
}
