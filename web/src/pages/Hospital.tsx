import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { api, dateTime } from '../lib/api.ts';
import { Alert, Button, Card, Empty, Icon, Pill, Prefilled, StaffPortal, Table, Tabs, cx, useAction, useDemo, usePoll } from '../lib/ui.tsx';
import type { StaffSession } from '../lib/ui.tsx';

const AGENCY: Record<string, string> = { registry: 'Civil registry', nsaf: 'NSAF', immunization: 'Health' };
const PURPOSE: Record<string, string> = { registry: 'to register the birth', nsaf: 'to check Family Package eligibility', immunization: 'to plan vaccinations' };

const DEMO_MOTHERS = [
  { label: 'Chan Sreymom', sex: 'M', id: '000100004521', father: 'Sok Vibol', baby: 'Sok Dara', weight: '3250', commune: 0, village: 0 },
  { label: 'Keo Bopha', sex: 'F', id: '000100001002', father: 'Ly Sambath', baby: 'Ly Sreyroth', weight: '2980', commune: 0, village: 1 },
  { label: 'Lim Sreyneang', sex: 'M', id: '000100001003', father: 'Chhun Piseth', baby: 'Chhun Vireak', weight: '3420', commune: 1, village: 0 },
  { label: 'Ouk Chantrea', sex: 'M', id: '000100001004', father: '', baby: 'Ouk Sovan', weight: '3100', commune: 0, village: 2 },
];
type DemoMother = (typeof DEMO_MOTHERS)[number];
type Village = { code: string; label: string; commune_code: string };
type Delivery = { agency: string; status: string; error: string | null };

function Deliveries({ items }: { items: Delivery[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((d) => (
        <span key={d.agency} title={d.error ?? ''}>
          <Pill tone={d.status === 'delivered' ? 'green' : d.status === 'failed' ? 'red' : 'gray'}>
            {AGENCY[d.agency]} {d.status === 'delivered' ? 'received' : d.status}
          </Pill>
        </span>
      ))}
    </div>
  );
}

const localNow = () => {
  const d = new Date(Date.now() - 25 * 60_000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

const emptyForm = () => ({ mother_national_id: '', mother_name: '', baby_sex: 'F', born_at: localNow(), weight_grams: '3100', baby_name: '', father_name: '', village_code: '', consent_given: false });
type Form = ReturnType<typeof emptyForm>;

/** A searchable village list: a hospital's catchment can hold over a thousand villages. */
function VillagePicker({ villages, value, onChange }: { villages: Village[]; value: string; onChange: (code: string) => void }) {
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const matches = term ? villages.filter((v) => v.label.toLowerCase().includes(term) || v.code.startsWith(term)) : villages;
  const shown = matches.slice(0, 300);
  const selected = villages.find((v) => v.code === value);
  if (selected && !shown.includes(selected)) shown.unshift(selected);
  return (
    <div className="mt-1.5 space-y-1.5">
      <input type="search" className="field !mt-0" placeholder="Search by village, commune, district or code…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search villages" />
      <select className="field !mt-0" required value={value} onChange={(e) => onChange(e.target.value)} aria-label="Village">
        <option value="">{matches.length ? `Choose a village (${matches.length.toLocaleString()} match${matches.length === 1 ? '' : 'es'})…` : 'No village matches that search'}</option>
        {shown.map((v) => (
          <option key={v.code} value={v.code}>
            {v.label} · {v.code}
          </option>
        ))}
      </select>
      {matches.length > 300 && <p className="text-xs text-slate-400">Showing the first 300 — type to narrow the list.</p>}
    </div>
  );
}

function Step({ n, title, children, aside }: { n: number; title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <fieldset className="border-t border-slate-200 pt-5 first:border-t-0 first:pt-0">
      <legend className="sr-only">{title}</legend>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2.5 text-sm font-semibold">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-navy text-xs font-bold text-white">{n}</span>
          {title}
        </h3>
        {aside}
      </div>
      {children}
    </fieldset>
  );
}

function NewBirth({ session, onSent }: { session: StaffSession; onSent: () => void }) {
  const demo = useDemo();
  const [form, setForm] = useState(emptyForm);
  const [submission, setSubmission] = useState(newId);
  const [identity, setIdentity] = useState<{ valid: boolean; full_name?: string; date_of_birth?: string }>();
  const [result, setResult] = useState<any>();
  const [villages, setVillages] = useState<Village[]>([]);
  const [demoCommunes, setDemoCommunes] = useState<string[]>([]);
  const [source, setSource] = useState('');
  const [current, setCurrent] = useState<string>();
  const next = useRef(0);
  const { busy, error, run } = useAction();

  useEffect(() => {
    void run('villages', async () => {
      const data = await api('/api/hospital/villages');
      setVillages(data.villages);
      setDemoCommunes(data.demo_communes);
      setSource(data.source);
    });
  }, [run]);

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
      setForm({ ...emptyForm(), mother_national_id: m.id, father_name: m.father, baby_name: m.baby, baby_sex: m.sex, weight_grams: m.weight, village_code: inCommune[m.village % inCommune.length]?.code ?? '' });
      void verifyId(m.id); // the nurse would press Verify ID; the demo does it for them
    },
    [villages, demoCommunes, verifyId],
  );

  // Demo mode: open the form already filled in with the first demo mother.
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
    <div className="grid items-start gap-5 lg:grid-cols-[3fr_2fr]">
      <Card
        title="Birth notification"
        icon="baby"
        action={
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
            <span className="mr-1">Demo mother</span>
            {DEMO_MOTHERS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => fill(m)}
                className={cx('rounded-full border px-2.5 py-1 font-medium transition', current === m.id ? 'border-accent bg-accent text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-accent hover:text-accent')}
              >
                {m.label}
              </button>
            ))}
          </div>
        }
      >
        <form onSubmit={submit} className="space-y-5">
          <Step n={1} title="Mother" aside={prefilled && <Prefilled />}>
            <label className="label" htmlFor="nid">
              National ID number
            </label>
            <div className="flex gap-2">
              <input
                id="nid"
                className="field font-mono tracking-wider"
                inputMode="numeric"
                autoComplete="off"
                pattern="\d{9,12}"
                title="9 to 12 digits"
                required
                value={form.mother_national_id}
                onChange={(e) => {
                  set({ mother_national_id: e.target.value.replace(/\D/g, '').slice(0, 12), mother_name: identity?.valid ? '' : form.mother_name });
                  setIdentity(undefined);
                  setCurrent(undefined);
                }}
              />
              <Button variant="secondary" className="mt-1.5 shrink-0" icon="shield" busy={busy === 'verify'} disabled={form.mother_national_id.length < 9} onClick={() => void verifyId(form.mother_national_id)}>
                Verify ID
              </Button>
            </div>
            {identity && (
              <div className="mt-2">
                {identity.valid ? (
                  <Alert tone="green">
                    <strong>{identity.full_name}</strong>, born {identity.date_of_birth} — confirmed by the national ID service
                  </Alert>
                ) : (
                  <Alert tone="amber">ID not verified. Type the mother's name; the commune registrar will check the identity by hand.</Alert>
                )}
              </div>
            )}
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <label className="label">
                Mother's full name
                <input className="field" required minLength={2} value={form.mother_name} readOnly={identity?.valid} placeholder={busy === 'verify' ? 'Checking…' : 'Filled in after Verify ID'} onChange={(e) => set({ mother_name: e.target.value })} />
              </label>
              <label className="label">
                Father's full name <span className="hint">(optional)</span>
                <input className="field" value={form.father_name} onChange={(e) => set({ father_name: e.target.value })} />
              </label>
              <div className="sm:col-span-2">
                <span className="label">
                  Home village{' '}
                  {source === 'demo' ? (
                    <span className="font-normal text-amber-700">(fake DEMO codes — run npm run dataef for the official list)</span>
                  ) : (
                    source && <span className="ml-1 rounded-sm bg-emerald-50 px-1.5 py-px text-[10px] font-semibold tracking-wide text-emerald-800 uppercase ring-1 ring-emerald-200">Official DataEF codes 2025</span>
                  )}
                </span>
                <VillagePicker villages={villages} value={form.village_code} onChange={(code) => set({ village_code: code })} />
              </div>
            </div>
          </Step>

          <Step n={2} title="Baby" aside={prefilled && <Prefilled />}>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="label">
                Baby's name <span className="hint">(optional — parents can add it later)</span>
                <input className="field" value={form.baby_name} onChange={(e) => set({ baby_name: e.target.value })} />
              </label>
              <div>
                <span className="label">Sex</span>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  {[['F', 'Female'], ['M', 'Male']].map(([v, l]) => (
                    <label key={v} className={cx('flex cursor-pointer items-center justify-center rounded-md border py-2 text-sm font-semibold transition', form.baby_sex === v ? 'border-accent bg-accent-soft text-accent-dark ring-1 ring-accent' : 'border-slate-300 text-slate-600 hover:border-slate-400')}>
                      <input type="radio" name="sex" className="sr-only" checked={form.baby_sex === v} onChange={() => set({ baby_sex: v })} />
                      {l}
                    </label>
                  ))}
                </div>
              </div>
              <label className="label">
                Date and time of birth
                <input className="field" type="datetime-local" required value={form.born_at} onChange={(e) => set({ born_at: e.target.value })} />
              </label>
              <label className="label">
                Weight
                <div className="relative">
                  <input className="field pr-14" type="number" min={300} max={7000} required value={form.weight_grams} onChange={(e) => set({ weight_grams: e.target.value })} />
                  <span className="pointer-events-none absolute top-1/2 right-3 mt-0.5 -translate-y-1/2 text-xs text-slate-400">grams</span>
                </div>
              </label>
            </div>
          </Step>

          <Step n={3} title="Consent and send">
            <label className={cx('flex cursor-pointer items-start gap-3 rounded-md border p-3.5 text-sm transition', form.consent_given ? 'border-emerald-300 bg-emerald-50' : 'border-amber-300 bg-amber-50')}>
              <input type="checkbox" required className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]" checked={form.consent_given} onChange={(e) => set({ consent_given: e.target.checked })} />
              <span>
                <strong>I informed the mother</strong> that this birth will be shared with the commune, NSAF and Health for registration, benefits and vaccination.
                <span className="mt-1 block text-xs text-slate-500">Never ticked in advance — the nurse confirms it for every birth.</span>
              </span>
            </label>
            {error && busy !== 'verify' && <div className="mt-3"><Alert tone="red">{error}</Alert></div>}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button type="submit" busy={busy === 'send'} icon="arrow" className="px-5 py-2.5">
                Record birth and send
              </Button>
              <span className="text-xs text-slate-500">Sent through the exchange to three agencies, each with its own field list.</span>
            </div>
          </Step>
        </form>
      </Card>

      <div className="space-y-5 lg:sticky lg:top-4">
        <Card title="Delivery receipts" icon="exchange">
          {!result ? (
            <div className="space-y-3 text-sm">
              <p className="text-slate-500">After you send, each agency's receipt appears here. One entry, three separate messages:</p>
              <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
                {Object.keys(AGENCY).map((a) => (
                  <li key={a} className="flex items-center justify-between gap-2 px-3 py-2.5">
                    <span className="font-semibold">{AGENCY[a]}</span>
                    <span className="text-xs text-slate-500">{PURPOSE[a]}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="rise space-y-3">
              <div className="rounded-md bg-slate-50 px-3 py-2.5 text-sm ring-1 ring-slate-200">
                Birth recorded as <strong className="font-mono">{result.baby_ref}</strong>
              </div>
              {!result.mother_id_verified && <Alert tone="amber">ID not verified — the record goes to the registrar marked for a manual check.</Alert>}
              <ul className="space-y-2">
                {result.deliveries.map((d: Delivery) => (
                  <li key={d.agency} className={cx('rounded-md border p-3', d.status === 'delivered' ? 'border-emerald-200 bg-emerald-50/50' : 'border-red-200 bg-red-50/50')}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-sm font-semibold">
                        <span className={cx('flex h-6 w-6 items-center justify-center rounded-full text-white', d.status === 'delivered' ? 'bg-emerald-600' : 'bg-red-600')}>
                          <Icon name={d.status === 'delivered' ? 'check' : 'x'} className="h-3.5 w-3.5" strokeWidth={3} />
                        </span>
                        {AGENCY[d.agency]}
                      </span>
                      <span className="text-xs text-slate-500">{d.status === 'delivered' ? 'Received' : 'Not delivered'}</span>
                    </div>
                    {d.error && <p className="mt-1 text-xs text-red-700">{d.error}</p>}
                    {result.fields_sent && (
                      <details className="mt-1.5 text-xs text-slate-500">
                        <summary className="cursor-pointer font-medium">Only {result.fields_sent[d.agency].length} fields sent</summary>
                        <p className="mt-1 font-mono leading-5">{result.fields_sent[d.agency].join(', ')}</p>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
              {result.deliveries.some((d: Delivery) => d.status !== 'delivered') && (
                <Button variant="secondary" icon="refresh" busy={busy === 'retry'} onClick={retry}>
                  Retry failed deliveries
                </Button>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

// randomUUID only exists on HTTPS or localhost.
function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function Births({ session, version }: { session: StaffSession; version: number }) {
  const { data, error, refresh } = usePoll<any>(() => api('/api/hospital/births'), 2000, [version]);
  const { busy, run } = useAction();
  return (
    <Card title={`Births sent today${data ? ` · ${data.items.length}` : ''}`} icon="file" flush>
      {error && <div className="p-4"><Alert tone="red">{error}</Alert></div>}
      {!data?.items.length ? (
        <Empty>No births sent yet today.</Empty>
      ) : (
        <Table head={['Baby', 'Born', 'Mother', 'Mother ID', 'Delivery']}>
          {data.items.map((b: any) => (
            <tr key={b.id} className="hover:bg-slate-50/60">
              <td className="td">
                <div className="font-semibold">{b.baby_name ?? <span className="font-normal text-slate-400">No name yet</span>}</div>
                <div className="font-mono text-xs text-slate-500">
                  {b.baby_ref} · {b.baby_sex === 'F' ? 'Female' : 'Male'}
                </div>
              </td>
              <td className="td whitespace-nowrap">{dateTime(b.born_at)}</td>
              <td className="td">{b.mother_name}</td>
              <td className="td">
                <div className="font-mono">{b.mother_id_masked}</div>
                {!b.mother_id_verified && <Pill tone="amber">ID not verified</Pill>}
              </td>
              <td className="td">
                <Deliveries items={b.deliveries} />
                {b.deliveries.some((d: Delivery) => d.status !== 'delivered') && (
                  <Button variant="ghost" icon="refresh" className="mt-1 -ml-2" busy={busy === b.id} onClick={() => run(b.id, async () => {
                    await api(`/api/hospital/births/${b.id}/retry`, { csrf: session.csrf, method: 'POST' });
                    await refresh();
                  })}>
                    Retry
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
const DEMO_DEATH = { deceased_national_id: '000100001010', deceased_name: 'Kong Sreypov', cause: 'Heart failure (mock)' };
const emptyDeath = () => ({ deceased_national_id: '', deceased_name: '', died_on: cambodiaToday(), village_code: '', cause: '' });

function Death({ session }: { session: StaffSession }) {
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
    <div className="grid items-start gap-5 lg:grid-cols-[3fr_2fr]">
      <Card title="Death notification" icon="file" action={<Button variant="ghost" onClick={prefill}>Fill demo record</Button>}>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <label className="label">
            National ID of the deceased {form.deceased_national_id === DEMO_DEATH.deceased_national_id && <Prefilled />}
            <input className="field font-mono tracking-wider" inputMode="numeric" pattern="\d{9,12}" required autoComplete="off" value={form.deceased_national_id} onChange={(e) => set({ deceased_national_id: e.target.value.replace(/\D/g, '').slice(0, 12) })} />
          </label>
          <label className="label">
            Full name
            <input className="field" required minLength={2} value={form.deceased_name} onChange={(e) => set({ deceased_name: e.target.value })} />
          </label>
          <label className="label">
            Date of death
            <input className="field" type="date" required value={form.died_on} onChange={(e) => set({ died_on: e.target.value })} />
          </label>
          <div className="sm:col-span-2">
            <span className="label">Home village</span>
            <VillagePicker villages={villages} value={form.village_code} onChange={(code) => set({ village_code: code })} />
          </div>
          <label className="label sm:col-span-2">
            Cause of death <span className="hint">(stays in this hospital — never sent)</span>
            <input className="field" maxLength={200} value={form.cause} onChange={(e) => set({ cause: e.target.value })} />
          </label>
          {error && <div className="sm:col-span-2"><Alert tone="red">{error}</Alert></div>}
          {done !== undefined && <div className="sm:col-span-2"><Alert tone={done ? 'green' : 'red'}>{done ? 'Sent to the commune registrar.' : 'The registry could not be reached. Try again.'}</Alert></div>}
          <div className="sm:col-span-2">
            <Button type="submit" icon="arrow" busy={busy === 'send'}>
              Send death notification
            </Button>
          </div>
        </form>
      </Card>
      <Card title="What happens next" icon="info">
        <ol className="space-y-3 text-sm text-slate-600">
          {['The commune registrar receives the name, ID, date and village — not the cause.', 'Once approved, NSAF stops any benefit payments to that person.', 'IDPoor is told so the household record stays correct.'].map((t, i) => (
            <li key={t} className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-bold text-accent">{i + 1}</span>
              {t}
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}

function Workspace({ session }: { session: StaffSession }) {
  const [tab, setTab] = useState<'birth' | 'death'>('birth');
  const [version, setVersion] = useState(0);
  return (
    <>
      <Tabs value={tab} onChange={setTab} options={[['birth', 'Birth notification'], ['death', 'Death notification']]} />
      {tab === 'birth' ? (
        <>
          <NewBirth session={session} onSent={() => setVersion((v) => v + 1)} />
          <Births session={session} version={version} />
        </>
      ) : (
        <Death session={session} />
      )}
    </>
  );
}

export default function Hospital() {
  return (
    <StaffPortal
      base="/api/hospital"
      icon="hospital"
      agency="Health facility system"
      title="Birth & death notification"
      subtitle="Record a birth once at the bedside. It travels to every office that needs it — and only the part each one needs."
      facts={['The mother’s ID is checked against the national ID service', 'Medical details never leave the hospital']}
      accounts={[{ username: 'nurse.sophea', label: 'Nurse · Referral Hospital' }, { username: 'nurse.vanna', label: 'Midwife · Health Centre' }]}
    >
      {(session) => <Workspace session={session} />}
    </StaffPortal>
  );
}
