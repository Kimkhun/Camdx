import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { api } from '../lib/api.ts';
import { useI18n } from '../lib/i18n/index.tsx';
import type { TranslationKey } from '../lib/i18n/index.tsx';
import { serviceError } from '../lib/i18n/service-text.ts';
import {
  AgencyShell,
  Alert,
  Button,
  Card,
  Checkbox,
  DatePicker,
  DateTimePicker,
  Empty,
  Icon,
  Pill,
  Prefilled,
  Select,
  Table,
  cx,
  useAction,
  useDemo,
  usePoll,
} from '../lib/ui.tsx';
import type { StaffSession } from '../lib/ui.tsx';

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

const DEMO_MOTHERS = [
  { label: 'Chan Sreymom', sex: 'M', id: '000100004521', father: 'Sok Vibol', baby: 'Sok Dara', weight: '3250', commune: 0, village: 0 },
  { label: 'Keo Bopha', sex: 'F', id: '000100001002', father: 'Ly Sambath', baby: 'Ly Sreyroth', weight: '2980', commune: 0, village: 1 },
  { label: 'Lim Sreyneang', sex: 'M', id: '000100001003', father: 'Chhun Piseth', baby: 'Chhun Vireak', weight: '3420', commune: 1, village: 0 },
  { label: 'Ouk Chantrea', sex: 'M', id: '000100001004', father: '', baby: 'Ouk Sovan', weight: '3100', commune: 0, village: 2 },
];
type DemoMother = (typeof DEMO_MOTHERS)[number];
type Village = { code: string; label: string; label_km?: string; commune_code: string };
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

const localNow = () => {
  const d = new Date(Date.now() - 25 * 60_000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

const emptyForm = () => ({
  mother_national_id: '',
  mother_name: '',
  baby_sex: 'F',
  born_at: localNow(),
  weight_grams: '3100',
  baby_name: '',
  father_name: '',
  village_code: '',
  consent_given: false,
});
type Form = ReturnType<typeof emptyForm>;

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

function NewBirth({ session, onSent }: { session: StaffSession; onSent: () => void }) {
  const { t, label, lang } = useI18n();
  const demo = useDemo();
  const [form, setForm] = useState(emptyForm);
  const [submission, setSubmission] = useState(newId);
  const [identity, setIdentity] = useState<{ valid: boolean; full_name?: string; date_of_birth?: string }>();
  const [result, setResult] = useState<any>();
  const [villages, setVillages] = useState<Village[]>([]);
  const [demoCommunes, setDemoCommunes] = useState<string[]>([]);
  const [current, setCurrent] = useState<string>();
  const next = useRef(0);
  const { busy, error, run } = useAction();

  useEffect(() => {
    void run('villages', async () => {
      const data = await api('/api/hospital/villages');
      setVillages(data.villages);
      setDemoCommunes(data.demo_communes);
    });
  }, [run]);

  const villageOptions = useMemo(
    () => villages.map((v) => ({ value: v.code, label: label(v.label, v.label_km), sublabel: v.code })),
    [villages, label],
  );

  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));

  const verifyId = useCallback(
    (nationalId: string) =>
      run('verify', async () => {
        const data = await api('/api/hospital/verify-mother', { csrf: session.csrf, body: { national_id: nationalId } });
        setIdentity(data);
        if (data.valid) setForm((f) => (f.mother_national_id === nationalId ? { ...f, mother_name: data.full_name } : f));
      }),
    [run, session.csrf],
  );

  const fill = useCallback(
    (m: DemoMother) => {
      const inCommune = villages.filter((v) => v.commune_code === demoCommunes[m.commune]);
      setIdentity(undefined);
      setCurrent(m.id);
      next.current = (DEMO_MOTHERS.indexOf(m) + 1) % DEMO_MOTHERS.length;
      setForm({
        ...emptyForm(),
        mother_national_id: m.id,
        father_name: m.father,
        baby_name: m.baby,
        baby_sex: m.sex,
        weight_grams: m.weight,
        village_code: inCommune[m.village % inCommune.length]?.code ?? '',
      });
      void verifyId(m.id);
    },
    [villages, demoCommunes, verifyId],
  );

  const started = useRef(false);
  useEffect(() => {
    if (!demo.demo || !villages.length || started.current) return;
    started.current = true;
    fill(DEMO_MOTHERS[0]);
  }, [demo.demo, villages, fill]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run('send', async () => {
      const data = await api('/api/hospital/births', {
        csrf: session.csrf,
        body: {
          ...form,
          submission_id: submission,
          born_at: new Date(form.born_at).toISOString(),
          weight_grams: Number(form.weight_grams),
          baby_name: form.baby_name.trim() || null,
          father_name: form.father_name.trim() || null,
        },
      });
      setResult(data);
      setSubmission(newId());
      onSent();
      if (demo.demo) fill(DEMO_MOTHERS[next.current]);
      else {
        setForm(emptyForm());
        setIdentity(undefined);
        setCurrent(undefined);
      }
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
            <span className="flex items-center gap-2">
              {t('hospital.recordedAs')}
              <span className="rounded bg-primary-50 px-2 py-0.5 font-mono text-sm text-primary-700">{result.baby_ref}</span>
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
                  {result.fields_sent && (
                    <details className="mt-2 text-xs text-[#4A5568]">
                      <summary className="cursor-pointer font-semibold text-primary-600 hover:underline">
                        {t('hospital.fieldsSent', { count: result.fields_sent[d.agency].length })}
                      </summary>
                      <p className="mt-1 leading-5 text-[#596579]">{result.fields_sent[d.agency].map((field: string) => label(field)).join(', ')}</p>
                    </details>
                  )}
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
            {DEMO_MOTHERS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => fill(m)}
                className={cx(
                  'min-h-[32px] cursor-pointer rounded-full border px-3 py-1 font-semibold transition',
                  current === m.id
                    ? 'border-primary-500 bg-primary-500 text-white'
                    : 'border-[#E2E8F0] bg-[#f8fafc] text-[#4A5568] hover:border-primary-500 hover:text-primary-500',
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
        }
      >
        <form onSubmit={submit} className="min-w-0 space-y-6">
          <SectionBlock n={1} title={t('hospital.stepMother')} aside={prefilled && <Prefilled />}>
            <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="min-w-0 sm:col-span-2">
                <label className="label" htmlFor="nid">
                  {t('hospital.nationalId')}
                </label>
                <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                  <input
                    id="nid"
                    className="field !mt-0 min-w-0 flex-1 font-mono tracking-wider"
                    inputMode="numeric"
                    autoComplete="off"
                    pattern="\d{9,12}"
                    title={t('hospital.nationalIdHint')}
                    required
                    value={form.mother_national_id}
                    onChange={(e) => {
                      set({
                        mother_national_id: e.target.value.replace(/\D/g, '').slice(0, 12),
                        mother_name: identity?.valid ? '' : form.mother_name,
                      });
                      setIdentity(undefined);
                      setCurrent(undefined);
                    }}
                  />
                  <Button
                    variant="secondary"
                    className="shrink-0"
                    icon="shield"
                    busy={busy === 'verify'}
                    disabled={form.mother_national_id.length < 9}
                    onClick={() => void verifyId(form.mother_national_id)}
                  >
                    {t('hospital.verifyId')}
                  </Button>
                </div>
                {identity && (
                  <div className="mt-2.5">
                    {identity.valid ? (
                      <Alert tone="green">
                        {t('hospital.idVerified', { name: identity.full_name ?? '', dob: identity.date_of_birth ?? '' })}
                      </Alert>
                    ) : (
                      <Alert tone="amber">{t('hospital.idNotVerified')}</Alert>
                    )}
                  </div>
                )}
              </div>

              <label className="label min-w-0">
                {t('hospital.motherName')}
                <input
                  className="field"
                  required
                  minLength={2}
                  value={form.mother_name}
                  readOnly={identity?.valid}
                  placeholder={busy === 'verify' ? t('hospital.motherNameChecking') : t('hospital.motherNamePlaceholder')}
                  onChange={(e) => set({ mother_name: e.target.value })}
                />
              </label>

              <label className="label min-w-0">
                {t('hospital.fatherName')} <span className="hint">{t('hospital.optional')}</span>
                <input className="field" value={form.father_name} onChange={(e) => set({ father_name: e.target.value })} />
              </label>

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
            </div>
          </SectionBlock>

          <SectionBlock n={2} title={t('hospital.stepBaby')} aside={prefilled && <Prefilled />}>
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
                <span className="label">{t('hospital.bornAt')}</span>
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
            </div>
          </SectionBlock>

          <SectionBlock n={3} title={t('hospital.stepConsent')}>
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

            {error && busy !== 'verify' && (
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
const DEMO_DEATH = { deceased_national_id: '000100001010', deceased_name: 'Kong Sreypov', cause: 'Heart failure' };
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
              inputMode="numeric"
              pattern="\d{9,12}"
              required
              autoComplete="off"
              value={form.deceased_national_id}
              onChange={(e) => set({ deceased_national_id: e.target.value.replace(/\D/g, '').slice(0, 12) })}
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
  onCount: (n: number) => void;
}) {
  const [version, setVersion] = useState(0);
  const births = usePoll<any>(() => api('/api/hospital/births'), 2500, [version]);
  const count = births.data?.items?.length ?? 0;

  useEffect(() => {
    onCount(count);
  }, [count, onCount]);

  if (tab === 'sent') return <Births session={session} data={births.data} error={births.error} refresh={births.refresh} />;
  if (tab === 'death') return <Death session={session} />;
  return <NewBirth session={session} onSent={() => setVersion((v) => v + 1)} />;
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
        { id: 'sent', label: t('hospital.tabSent'), icon: 'file', count: sentCount },
        { id: 'death', label: t('hospital.tabDeath'), icon: 'alert' },
      ]}
      activeNav={tab}
      onNavChange={(id) => setTab(id as HospitalTab)}
    >
      {(session) => <Workspace session={session} tab={tab} onCount={setSentCount} />}
    </AgencyShell>
  );
}
