import { useCallback, useEffect, useRef, useState } from 'react';
import { api, time } from '../lib/api.ts';
import { Alert, Button, Card, Empty, Icon, Pill, StaffPortal, Stat, Tabs, cx, useAction, usePoll } from '../lib/ui.tsx';
import type { StaffSession } from '../lib/ui.tsx';

type Entry = { seq: number; ts: string; client: string; service: string; purpose: string; result: 'ALLOWED' | 'DENIED' | 'ERROR'; status_code: number; reason: string; request_hash: string; entry_hash: string; user_id: string; stripped_fields: string };
type Policy = { members: Record<string, { id: string; label: string }>; purposes: Record<string, string>; rules: { client: string; service: string; purposes: string[]; request_fields: string[]; response_fields: string[] }[] };

// ───────────────────────── Live flow diagram ─────────────────────────
const NODES: Record<string, { x: number; y: number; title: string; sub: string }> = {
  hospital: { x: 100, y: 190, title: 'Hospital', sub: 'MoH' },
  registry: { x: 800, y: 60, title: 'Civil Registry', sub: 'MoI · commune' },
  nsaf: { x: 800, y: 190, title: 'NSAF', sub: 'Family Package' },
  immunization: { x: 800, y: 320, title: 'Immunization', sub: 'MoH' },
  'national-id': { x: 290, y: 45, title: 'National ID', sub: 'MoI' },
  idpoor: { x: 290, y: 335, title: 'IDPoor', sub: 'MoP' },
};
const HUB = { x: 450, y: 190 };
const COLOR = { ALLOWED: '#0b4fb3', DENIED: '#dc2626', ERROR: '#d97706' };

type Pulse = { key: number; entry: Entry; delay: number };

function Dot({ pulse, done }: { pulse: Pulse; done: () => void }) {
  const ref = useRef<SVGGElement>(null);
  useEffect(() => {
    const from = NODES[pulse.entry.client] ?? { x: HUB.x, y: 20 };
    const to = NODES[pulse.entry.service.split('/')[0]];
    const at = (p: { x: number; y: number }) => `translate(${p.x}px, ${p.y}px)`;
    // A refused request stops at the exchange: it never reaches the other agency.
    const path = pulse.entry.result === 'DENIED' || !to ? [from, HUB, HUB] : [from, HUB, to];
    const animation = ref.current!.animate(
      path.map((p, i) => ({ transform: at(p), opacity: i === 2 ? 0.2 : 1 })),
      { duration: 1300, delay: pulse.delay, easing: 'ease-in-out', fill: 'both' },
    );
    animation.onfinish = done;
    return () => animation.cancel();
  }, []);
  return (
    <g ref={ref} style={{ opacity: 0 }}>
      <circle r={pulse.entry.result === 'DENIED' ? 13 : 9} fill={COLOR[pulse.entry.result]} />
      {pulse.entry.result === 'DENIED' && (
        <text textAnchor="middle" dy="5" fill="#fff" fontSize="15" fontWeight="700">
          ✕
        </text>
      )}
    </g>
  );
}

function Flow({ pulses, remove, active }: { pulses: Pulse[]; remove: (key: number) => void; active: Record<string, string> }) {
  const box = (id: string, n: { x: number; y: number; title: string; sub: string }, wide = 150) => (
    <g key={id}>
      <rect x={n.x - wide / 2} y={n.y - 32} width={wide} height={64} rx={12} fill={active[id] ? '#eef4fc' : '#fff'} stroke={active[id] ?? '#cbd5e1'} strokeWidth={active[id] ? 3 : 1.5} style={{ transition: 'all .3s' }} />
      <text x={n.x} y={n.y - 4} textAnchor="middle" fontSize="16" fontWeight="700" fill="#0f172a">
        {n.title}
      </text>
      <text x={n.x} y={n.y + 17} textAnchor="middle" fontSize="12" fill="#64748b">
        {n.sub}
      </text>
    </g>
  );
  return (
    <svg viewBox="0 0 900 390" className="h-auto w-full" role="img" aria-label="Live message flow between agencies through the exchange">
      {Object.entries(NODES).map(([id, n]) => (
        <line key={id} x1={n.x} y1={n.y} x2={HUB.x} y2={HUB.y} stroke={active[id] ?? '#e2e8f0'} strokeWidth={active[id] ? 3 : 2} strokeDasharray={active[id] ? undefined : '5 6'} />
      ))}
      {Object.entries(NODES).map(([id, n]) => box(id, n))}
      <circle cx={HUB.x} cy={HUB.y} r={68} fill="#0a2a5e" stroke="#c9a447" strokeWidth={3} />
      <text x={HUB.x} y={HUB.y - 6} textAnchor="middle" fontSize="18" fontWeight="800" fill="#fff">
        Exchange
      </text>
      <text x={HUB.x} y={HUB.y + 16} textAnchor="middle" fontSize="11" fill="#bfdbfe">
        verify · policy · filter
      </text>
      <text x={HUB.x} y={HUB.y + 31} textAnchor="middle" fontSize="11" fill="#bfdbfe">
        log (no payloads)
      </text>
      {pulses.map((p) => (
        <Dot key={p.key} pulse={p} done={() => remove(p.key)} />
      ))}
    </svg>
  );
}

function useFlow(entries: Entry[] | undefined) {
  const [pulses, setPulses] = useState<Pulse[]>([]);
  const [active, setActive] = useState<Record<string, string>>({});
  const seen = useRef<number>(undefined);

  useEffect(() => {
    if (!entries) return;
    const top = entries[0]?.seq ?? 0;
    if (seen.current === undefined || top < seen.current) {
      seen.current = top; // first load, or the log was reset
      return;
    }
    const fresh = entries.filter((e) => e.seq > seen.current!).reverse().slice(-14);
    seen.current = top;
    if (!fresh.length) return;
    setPulses((p) => [...p, ...fresh.map((entry, i) => ({ key: entry.seq * 1000 + (Date.now() % 1000), entry, delay: i * 220 }))]);
    fresh.forEach((e, i) => {
      const ids = [e.client, ...(e.result === 'DENIED' ? [] : [e.service.split('/')[0]])];
      setTimeout(() => setActive((a) => ({ ...a, ...Object.fromEntries(ids.map((id) => [id, COLOR[e.result]])) })), i * 220);
      setTimeout(() => setActive((a) => Object.fromEntries(Object.entries(a).filter(([k]) => !ids.includes(k)))), i * 220 + 1600);
    });
  }, [entries]);

  return { pulses, active, remove: useCallback((key: number) => setPulses((p) => p.filter((x) => x.key !== key)), []) };
}

// ───────────────────────── Policy ─────────────────────────
function PolicyTable({ policy }: { policy: Policy }) {
  const keys = Object.keys(policy.members);
  const label = (k: string) => policy.members[k]?.label ?? k;
  return (
    <div className="space-y-4">
      <Card title="Who may call whom (deny by default)" icon="shield" flush>
        <div className="overflow-x-auto">
          <table className="w-full min-w-max text-center">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <th className="th">Caller ↓ · Provider →</th>
                {keys.map((k) => (
                  <th key={k} className="th text-center">
                    {label(k)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {keys.map((client) => (
                <tr key={client}>
                  <th className="td text-left font-semibold">{label(client)}</th>
                  {keys.map((provider) => {
                    const rules = policy.rules.filter((r) => r.client === client && r.service.split('/')[0] === provider);
                    return (
                      <td key={provider} className={cx('td', rules.length ? 'bg-emerald-50' : '')}>
                        {rules.length ? (
                          <span className="font-semibold text-emerald-700" title={rules.map((r) => r.service).join('\n')}>
                            ✓ {rules.length}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card title={`All ${policy.rules.length} rules — deploy/policies.yaml`} icon="file" flush>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                {['Caller', 'Service', 'Purpose', 'May send', 'May receive'].map((h) => (
                  <th key={h} className="th">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {policy.rules.map((r) => (
                <tr key={`${r.client}-${r.service}`}>
                  <td className="td font-semibold whitespace-nowrap">{label(r.client)}</td>
                  <td className="td font-mono text-xs whitespace-nowrap">{r.service}</td>
                  <td className="td text-xs">{r.purposes.join(', ')}</td>
                  <td className="td font-mono text-xs text-slate-500">{r.request_fields.join(', ')}</td>
                  <td className="td font-mono text-xs">{r.response_fields.map((f) => f.replace('items.', '')).join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

// ───────────────────────── Console ─────────────────────────
const ATTACKS = [
  ['mother_address', "NSAF asks the civil registry for the mother's address"],
  ['full_record', 'NSAF pretends to be the hospital and sends a birth to the registry'],
  ['wrong_purpose', 'NSAF uses a purpose it was not granted'],
  ['replay', 'A captured request is sent a second time'],
  ['forged', 'A request is changed after it was signed'],
] as const;

function Console({ session }: { session: StaffSession }) {
  const [onlyDenied, setOnlyDenied] = useState(false);
  const [tab, setTab] = useState<'live' | 'policy'>('live');
  const all = usePoll<{ items: Entry[]; total: number; denied: number }>(() => api('/api/gateway/audit'), 1200);
  const denied = usePoll<{ items: Entry[] }>(() => api('/api/gateway/audit?result=DENIED'), 2000);
  const policy = usePoll<Policy>(() => api('/api/gateway/policy'), 0);
  const [scenario, setScenario] = useState<string>(ATTACKS[0][0]);
  const [attempt, setAttempt] = useState<{ status: number; message: string }>();
  const [integrity, setIntegrity] = useState<{ intact: boolean; count: number; broken_at?: number; problem?: string }>();
  const [notice, setNotice] = useState('');
  const { busy, error, run } = useAction();
  const flow = useFlow(all.data?.items);
  const rows = (onlyDenied ? denied.data?.items : all.data?.items) ?? [];

  const post = <T,>(path: string, body: object = {}) => api<T>(`/api/gateway/${path}`, { csrf: session.csrf, body });

  const reload = () => Promise.all([all.refresh(), denied.refresh()]);
  const verify = () => run('verify', async () => {
    setIntegrity(await post('verify-integrity'));
    await reload();
  });

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs value={tab} onChange={setTab} options={[['live', 'Live exchange'], ['policy', 'Access policy']]} />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            icon="refresh"
            busy={busy === 'reset'}
            onClick={() => {
              if (!window.confirm('Reset all mock data and clear the audit log?')) return;
              void run('reset', async () => {
                const r = await post<{ ms: number }>('demo/reset');
                setAttempt(undefined);
                setIntegrity(undefined);
                setNotice(`Demo data reset in ${(r.ms / 1000).toFixed(1)} s`);
                setTimeout(() => setNotice(''), 4000);
              });
            }}
          >
            Reset demo
          </Button>
        </div>
      </div>
      {notice && <Alert tone="green">{notice}</Alert>}
      {(error || all.error) && <Alert tone="red">{error || all.error}</Alert>}

      {tab === 'policy' ? (
        policy.data && <PolicyTable policy={policy.data} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Messages through the exchange" value={all.data?.total ?? 0} tone="blue" />
            <Stat label="Allowed by policy" value={(all.data?.total ?? 0) - (all.data?.denied ?? 0)} tone="green" />
            <Stat label="Denied at the exchange" value={all.data?.denied ?? 0} tone="red" />
            <Stat label="Access rules (deny by default)" value={policy.data?.rules.length ?? '—'} tone="gray" />
          </div>
          <div className="grid items-start gap-4 xl:grid-cols-[3fr_2fr]">
            <Card title="Live flow" icon="exchange" action={<span className="text-xs text-slate-500">Blue = allowed · Red = denied at the exchange</span>}>
              <Flow {...flow} />
            </Card>
            <div className="space-y-4">
              <Card title="Try an unauthorised request" icon="alert">
                <select className="field !mt-0" value={scenario} onChange={(e) => setScenario(e.target.value)} aria-label="Attack scenario">
                  {ATTACKS.map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
                <Button
                  className="mt-3 w-full"
                  variant="danger"
                  icon="alert"
                  busy={busy === 'attempt'}
                  onClick={() => run('attempt', async () => {
                    setAttempt(undefined);
                    const r = await post<{ status: number; error?: string }>('demo/attempt', { scenario });
                    setAttempt({ status: r.status, message: r.error ?? 'allowed' });
                    await reload();
                  })}
                >
                  Send it (signed with NSAF's real key)
                </Button>
                {attempt && (
                  <div className={cx('rise mt-3 overflow-hidden rounded-md border', attempt.status >= 400 ? 'border-red-300' : 'border-amber-300')} role="alert">
                    <p className={cx('flex items-center gap-2 px-3 py-2 font-bold text-white', attempt.status >= 400 ? 'bg-red-700' : 'bg-amber-600')}>
                      <Icon name={attempt.status >= 400 ? 'x' : 'alert'} className="h-4 w-4" strokeWidth={3} />
                      {attempt.status >= 400 ? `${attempt.status} — DENIED at the exchange` : `${attempt.status} allowed`}
                    </p>
                    <p className="bg-white px-3 py-2 text-sm">{attempt.message}</p>
                  </div>
                )}
              </Card>
              <Card title="Audit log integrity" icon="lock">
                <p className="text-sm text-slate-500">Each entry stores the SHA-256 of the one before it, so editing history is detectable.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button icon="shield" busy={busy === 'verify'} onClick={verify}>
                    Verify log integrity
                  </Button>
                  <Button
                    variant="danger"
                    busy={busy === 'tamper'}
                    onClick={() => run('tamper', async () => {
                      const r = await post<{ tampered_seq: number }>('demo/tamper');
                      setIntegrity(undefined);
                      setNotice(`Demo: an insider quietly edited entry #${r.tampered_seq} in the database. Now verify.`);
                      setTimeout(() => setNotice(''), 8000);
                      await reload();
                    })}
                  >
                    Simulate tampering
                  </Button>
                </div>
                {integrity && (
                  <div className="mt-3">
                    {integrity.intact ? (
                      <Alert tone="green" title={`Chain intact — all ${integrity.count} entries check out`} />
                    ) : (
                      <Alert tone="red" title={`Chain broken at entry #${integrity.broken_at}`}>
                        {integrity.problem}
                      </Alert>
                    )}
                  </div>
                )}
              </Card>
            </div>
          </div>

          <Card
            title="Audit log — metadata only, never payloads"
            icon="file"
            flush
            action={
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="h-4 w-4 accent-[var(--color-accent)]" checked={onlyDenied} onChange={(e) => setOnlyDenied(e.target.checked)} /> Show denied only
              </label>
            }
          >
            {!rows.length ? (
              <Empty>{onlyDenied ? 'No denied requests.' : 'No messages yet. Record a birth in the hospital portal.'}</Empty>
            ) : (
              <div className="max-h-[28rem] overflow-auto">
                <table className="w-full min-w-max">
                  <thead className="sticky top-0 border-b border-slate-200 bg-slate-50">
                    <tr>
                      {['#', 'Time', 'Client', 'Service', 'Purpose', 'Result', 'Reason', 'Payload hash'].map((h) => (
                        <th key={h} className="th">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((e) => (
                      <tr key={e.seq} className={cx(e.result === 'DENIED' && 'bg-red-50', integrity?.broken_at === e.seq && 'outline-2 outline-red-600')}>
                        <td className="td text-slate-400">{e.seq}</td>
                        <td className="td whitespace-nowrap">{time(e.ts)}</td>
                        <td className="td font-semibold">{e.client}</td>
                        <td className="td font-mono text-xs">{e.service}</td>
                        <td className="td text-xs">{e.purpose}</td>
                        <td className="td">
                          <Pill tone={e.result === 'ALLOWED' ? 'green' : e.result === 'DENIED' ? 'red' : 'amber'}>
                            {e.result} {e.status_code}
                          </Pill>
                        </td>
                        <td className="td max-w-sm text-xs whitespace-normal">
                          {e.reason}
                          {e.stripped_fields && <span className="text-amber-700">gateway removed: {e.stripped_fields}</span>}
                        </td>
                        <td className="td font-mono text-xs text-slate-400" title={e.request_hash}>
                          {e.request_hash.slice(0, 12)}…
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </>
  );
}

export default function Exchange() {
  return (
    <StaffPortal
      wide
      base="/api/gateway"
      icon="exchange"
      agency="Data exchange operator"
      title="Exchange console"
      subtitle="Who talked to whom, when and why — never what. Every message is signed, checked against the access policy and logged."
      facts={['You see message metadata only, never personal data', 'The log is hash-chained, so edits are detectable']}
      accounts={[{ username: 'admin.exchange', label: 'Exchange operator' }]}
    >
      {(session) => <Console session={session} />}
    </StaffPortal>
  );
}
