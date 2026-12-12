import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.ts';
import { useI18n } from '../lib/i18n/index.tsx';
import type { TranslationKey } from '../lib/i18n/index.tsx';
import { auditReason } from '../lib/i18n/service-text.ts';
import {
  AgencyCrest,
  AgencyShell,
  Alert,
  Button,
  Card,
  ConfirmDialog,
  Empty,
  Icon,
  Pill,
  SegmentedControl,
  Select,
  cx,
  useAction,
  usePoll,
} from '../lib/ui.tsx';
import type { AgencyKey, StaffSession } from '../lib/ui.tsx';

type ExchangeNav = 'monitor' | 'audit' | 'policy' | 'sources';

type Warmup = { state: 'waking' | 'ready' | 'partial' | 'failed'; ms?: number; down?: string[] };

/**
 * Wakes every agency system when the console opens (GET /api/gateway/warmup), so the first real exchange call of a demo
 * does not land on a system that is still starting. Runs before sign-in too: it sends no data.
 */
function useWarmup(): [Warmup, () => void] {
  const [warm, setWarm] = useState<Warmup>({ state: 'waking' });
  const wake = useCallback(() => {
    setWarm({ state: 'waking' });
    api<{ ok: boolean; ms: number; services: { member: string; ok: boolean }[] }>('/api/gateway/warmup')
      .then((r) => setWarm({ state: r.ok ? 'ready' : 'partial', ms: r.ms, down: r.services.filter((s) => !s.ok).map((s) => s.member) }))
      .catch(() => setWarm({ state: 'failed' }));
  }, []);
  useEffect(wake, [wake]);
  return [warm, wake];
}

function WarmupStrip({ warm, retry }: { warm: Warmup; retry: () => void }) {
  const { t } = useI18n();
  if (warm.state === 'waking') return <Alert tone="blue">{t('exchange.warmWaking')}</Alert>;
  if (warm.state === 'ready') {
    return (
      <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
        <Icon name="check" className="h-3.5 w-3.5" /> {t('exchange.warmReady', { sec: ((warm.ms ?? 0) / 1000).toFixed(1) })}
      </p>
    );
  }
  return (
    <Alert tone="amber">
      {warm.state === 'partial' ? t('exchange.warmPartial', { systems: (warm.down ?? []).join(', ') }) : t('exchange.warmFailed')}{' '}
      <button type="button" className="cursor-pointer font-semibold underline" onClick={retry}>
        {t('exchange.warmRetry')}
      </button>
    </Alert>
  );
}

type Entry = {
  seq: number;
  ts: string;
  client: string;
  service: string;
  purpose: string;
  result: 'ALLOWED' | 'DENIED' | 'ERROR';
  status_code: number;
  reason: string;
  request_hash: string;
  entry_hash: string;
  user_id: string;
  stripped_fields: string;
  /** Feature F: the EventNotification envelope as JSON, '' if the message had none. */
  event?: string;
};

type Policy = {
  members: Record<string, { id: string; label: string }>;
  purposes: Record<string, string>;
  rules: { client: string; service: string; purposes: string[]; request_fields: string[]; response_fields: string[] }[];
};

const NODE_COORDS: Record<string, { x: number; y: number; titleKey: TranslationKey; subKey: TranslationKey }> = {
  hospital: { x: 100, y: 190, titleKey: 'exchange.nodeHospital', subKey: 'exchange.nodeHospitalSub' },
  registry: { x: 800, y: 60, titleKey: 'exchange.nodeRegistry', subKey: 'exchange.nodeRegistrySub' },
  nsaf: { x: 800, y: 190, titleKey: 'exchange.nodeNsaf', subKey: 'exchange.nodeNsafSub' },
  immunization: { x: 800, y: 320, titleKey: 'exchange.nodeImmunization', subKey: 'exchange.nodeImmunizationSub' },
  'national-id': { x: 290, y: 45, titleKey: 'exchange.nodeNationalId', subKey: 'exchange.nodeNationalIdSub' },
  idpoor: { x: 290, y: 335, titleKey: 'exchange.nodeIdpoor', subKey: 'exchange.nodeIdpoorSub' },
};
const HUB = { x: 450, y: 190 };
const COLOR = { ALLOWED: '#014f99', DENIED: '#dc2626', ERROR: '#d97706' };

type Pulse = { key: number; entry: Entry; delay: number };

function Dot({ pulse, done }: { pulse: Pulse; done: () => void }) {
  const ref = useRef<SVGGElement>(null);
  useEffect(() => {
    const from = NODE_COORDS[pulse.entry.client] ?? { x: HUB.x, y: 20 };
    const to = NODE_COORDS[pulse.entry.service.split('/')[0]];
    const at = (p: { x: number; y: number }) => `translate(${p.x}px, ${p.y}px)`;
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
  const { t } = useI18n();
  const box = (id: string, n: { x: number; y: number; titleKey: TranslationKey; subKey: TranslationKey }, wide = 160) => (
    <g key={id}>
      <rect
        x={n.x - wide / 2}
        y={n.y - 32}
        width={wide}
        height={64}
        rx={12}
        fill={active[id] ? '#f2f8fc' : '#fff'}
        stroke={active[id] ?? '#CBD5E0'}
        strokeWidth={active[id] ? 2.5 : 1.5}
        style={{ transition: 'all .3s' }}
      />
      <text x={n.x} y={n.y - 4} textAnchor="middle" fontSize="15" fontWeight="700" fill="#1d1d1f">
        {t(n.titleKey)}
      </text>
      <text x={n.x} y={n.y + 17} textAnchor="middle" fontSize="12" fill="#596579">
        {t(n.subKey)}
      </text>
    </g>
  );

  return (
    <svg viewBox="0 0 900 390" className="h-auto w-full" role="img" aria-label={t('exchange.liveFlowTitle')}>
      {Object.entries(NODE_COORDS).map(([id, n]) => (
        <line
          key={id}
          x1={n.x}
          y1={n.y}
          x2={HUB.x}
          y2={HUB.y}
          stroke={active[id] ?? '#E2E8F0'}
          strokeWidth={active[id] ? 3 : 2}
          strokeDasharray={active[id] ? undefined : '5 6'}
        />
      ))}
      {Object.entries(NODE_COORDS).map(([id, n]) => box(id, n))}
      <circle cx={HUB.x} cy={HUB.y} r={70} fill="#014f99" stroke="#83c7fc" strokeWidth={3} />
      <text x={HUB.x} y={HUB.y - 7} textAnchor="middle" fontSize="17" fontWeight="700" fill="#fff">
        {t('exchange.hubTitle')}
      </text>
      <text x={HUB.x} y={HUB.y + 14} textAnchor="middle" fontSize="11" fill="#b1e1ff">
        {t('exchange.hubSub1')}
      </text>
      <text x={HUB.x} y={HUB.y + 30} textAnchor="middle" fontSize="11" fill="#b1e1ff">
        {t('exchange.hubSub2')}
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
      seen.current = top;
      return;
    }
    const fresh = entries.filter((e) => e.seq > seen.current!).reverse().slice(-14);
    seen.current = top;
    if (!fresh.length) return;
    setPulses((p) => [...p, ...fresh.map((entry, i) => ({ key: entry.seq * 1000 + (Date.now() % 1000), entry, delay: i * 220 }))]);
    fresh.forEach((e, i) => {
      const ids = [e.client, ...(e.result === 'DENIED' ? [] : [e.service.split('/')[0]])];
      setTimeout(() => setActive((a) => ({ ...a, ...Object.fromEntries(ids.map((id) => [id, COLOR[e.result]])) })), i * 220);
      setTimeout(
        () => setActive((a) => Object.fromEntries(Object.entries(a).filter(([k]) => !ids.includes(k)))),
        i * 220 + 1600,
      );
    });
  }, [entries]);

  return { pulses, active, remove: useCallback((key: number) => setPulses((p) => p.filter((x) => x.key !== key)), []) };
}

const MEMBER_CREST: Record<string, AgencyKey> = {
  hospital: 'hospital',
  registry: 'registry',
  'national-id': 'nationalId',
  nsaf: 'nsaf',
  idpoor: 'idpoor',
  immunization: 'immunization',
};

function MemberBadge({ id, label }: { id: string; label: string }) {
  const crest = MEMBER_CREST[id];
  return (
    <span className="inline-flex items-center gap-2">
      {crest && <AgencyCrest agency={crest} className="h-6 w-6 shrink-0" />}
      <span className="font-semibold text-[#1d1d1f]">{label}</span>
    </span>
  );
}

function FieldChips({ fields, tone }: { fields: string[]; tone: 'send' | 'receive' }) {
  const { t } = useI18n();
  if (!fields.length) {
    return <span className="text-xs italic text-[#596579]">{t('exchange.policyNoFields')}</span>;
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {fields.map((f) => (
        <span
          key={f}
          className={cx(
            'inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium',
            tone === 'send'
              ? 'border-[#E2E8F0] bg-[#f8f9fb] text-[#333333]'
              : 'border-primary-200 bg-primary-50/70 text-primary-800',
          )}
        >
          {f.replace('items.', '')}
        </span>
      ))}
    </div>
  );
}

function PolicyTable({ policy }: { policy: Policy }) {
  const { t, label: serviceLabel } = useI18n();
  const keys = Object.keys(policy.members);
  const label = useCallback((k: string) => serviceLabel(policy.members[k]?.label ?? k), [policy.members, serviceLabel]);
  const [selectedPair, setSelectedPair] = useState<{ client: string; provider: string } | null>(null);
  const [callerFilter, setCallerFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  const callerOptions = useMemo(
    () => [
      { value: 'all', label: t('exchange.policyAllCallers') },
      ...keys.map((k) => ({ value: k, label: label(k), sublabel: k })),
    ],
    [keys, label, t],
  );

  const term = search.trim().toLowerCase();
  const filteredRules = useMemo(
    () =>
      policy.rules.filter((r) => {
        const provider = r.service.split('/')[0];
        if (selectedPair && (r.client !== selectedPair.client || provider !== selectedPair.provider)) return false;
        if (callerFilter !== 'all' && r.client !== callerFilter) return false;
        if (term) {
          const hay = [
            r.client,
            label(r.client),
            provider,
            label(provider),
            r.service,
            ...r.purposes,
            ...r.request_fields,
            ...r.response_fields,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(term)) return false;
        }
        return true;
      }),
    [policy.rules, selectedPair, callerFilter, term, label],
  );

  const hasFilter = Boolean(selectedPair || callerFilter !== 'all' || term);
  const clearFilters = () => {
    setSelectedPair(null);
    setCallerFilter('all');
    setSearch('');
  };

  return (
    <div className="space-y-5 stagger-children">
      {/* 4-Metric Policy Posture Strip */}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#E2E8F0] shadow-2xs sm:grid-cols-4">
        <div className="bg-white px-4 py-3.5 sm:px-5">
          <p className="text-2xl font-bold text-[#1d1d1f] tabular-nums">{keys.length}</p>
          <p className="text-xs font-semibold text-[#596579]">{t('exchange.policyAgencies')}</p>
        </div>
        <div className="bg-white px-4 py-3.5 sm:px-5">
          <p className="text-2xl font-bold text-primary-600 tabular-nums">{policy.rules.length}</p>
          <p className="text-xs font-semibold text-[#596579]">{t('exchange.policyRulesCount')}</p>
        </div>
        <div className="bg-white px-4 py-3.5 sm:px-5">
          <p className="text-2xl font-bold text-emerald-700 tabular-nums">{Object.keys(policy.purposes).length}</p>
          <p className="text-xs font-semibold text-[#596579]">{t('exchange.policyPurposes')}</p>
        </div>
        <div className="flex flex-col justify-center bg-white px-4 py-3.5 sm:px-5">
          <div className="flex items-center">
            <Pill tone="red">{t('exchange.policyDenyDefault')}</Pill>
          </div>
          <p className="mt-1.5 text-xs font-semibold text-[#596579]">{t('exchange.policyPosture')}</p>
        </div>
      </div>

      {/* Interactive Trust Matrix */}
      <Card
        title={t('exchange.matrixTitle')}
        subtitle={t('exchange.matrixHint')}
        icon="shield"
        flush
        action={
          selectedPair && (
            <Button variant="ghost" icon="x" className="!min-h-[32px] !px-2.5 text-xs" onClick={() => setSelectedPair(null)}>
              {t('exchange.policyClearFilter')}
            </Button>
          )
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-max text-center">
            <thead className="border-b border-[#E2E8F0] bg-[#f8f9fb]">
              <tr>
                <th className="th sticky left-0 z-10 border-r border-[#E2E8F0]/80 bg-[#f8f9fb] px-3 text-left">
                  {t('exchange.matrixCorner')}
                </th>
                {keys.map((k) => (
                  <th key={k} className="th px-1.5 py-2.5 text-center text-[11px]">
                    <div className="inline-flex flex-col items-center gap-1">
                      {MEMBER_CREST[k] && <AgencyCrest agency={MEMBER_CREST[k]} className="h-6 w-6" />}
                      <span className="max-w-[88px] leading-tight whitespace-normal">{label(k)}</span>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]/70">
              {keys.map((client) => (
                <tr key={client} className="group transition-colors duration-150 ease-in-out hover:bg-[#f8f9fb]">
                  <th className="td sticky left-0 z-10 border-r border-[#E2E8F0]/80 bg-white px-3 text-left whitespace-nowrap group-hover:bg-[#f8f9fb]">
                    <MemberBadge id={client} label={label(client)} />
                  </th>
                  {keys.map((provider) => {
                    const rules = policy.rules.filter((r) => r.client === client && r.service.split('/')[0] === provider);
                    const active = selectedPair?.client === client && selectedPair?.provider === provider;
                    return (
                      <td key={provider} className="td px-2 py-3 text-center align-middle">
                        {rules.length ? (
                          <button
                            type="button"
                            onClick={() => setSelectedPair(active ? null : { client, provider })}
                            title={rules.map((r) => r.service).join('\n')}
                            className={cx(
                              'inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-xs font-bold transition-all duration-150 ease-in-out active:scale-95',
                              active
                                ? 'bg-primary-500 text-white shadow-xs ring-2 ring-primary-300'
                                : 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100',
                            )}
                          >
                            <Icon name="check" className="h-3.5 w-3.5" />
                            <span>{rules.length}</span>
                          </button>
                        ) : (
                          <span className="text-[#CBD5E0]">—</span>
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

      {/* Interactive Rule Inspector */}
      <Card
        title={t('exchange.rulesTitle', { count: filteredRules.length })}
        icon="file"
        flush
        action={
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="w-full sm:w-48">
              <Select
                compact
                value={callerFilter}
                onChange={setCallerFilter}
                options={callerOptions}
                className="!mt-0"
                ariaLabel={t('exchange.colCaller')}
              />
            </div>
            <div className="relative w-full sm:w-64">
              <Icon name="search" className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-[#596579]" />
              <input
                type="search"
                className="h-[34px] w-full rounded-lg border border-[#E2E8F0] bg-[#f8f9fb] pr-3 pl-8 text-sm text-[#1d1d1f] placeholder:text-[#596579] transition-colors duration-150 ease-in-out focus:border-primary-500 focus:bg-white focus:outline-none"
                placeholder={t('exchange.policySearchPlaceholder')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label={t('exchange.policySearchPlaceholder')}
              />
            </div>
            {hasFilter && (
              <Button variant="ghost" icon="x" className="!min-h-[34px] !px-2.5 text-xs" onClick={clearFilters}>
                {t('exchange.policyClearFilter')}
              </Button>
            )}
          </div>
        }
      >
        {selectedPair && (
          <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-primary-50/70 px-5 py-2.5 text-xs font-semibold text-primary-700">
            <span className="flex items-center gap-2">
              <Icon name="shield" className="h-4 w-4" />
              <span>
                {label(selectedPair.client)} → {label(selectedPair.provider)}
              </span>
            </span>
            <button type="button" onClick={() => setSelectedPair(null)} className="cursor-pointer underline hover:no-underline">
              {t('exchange.policyClearFilter')}
            </button>
          </div>
        )}

        {!filteredRules.length ? (
          <Empty icon="shield">{t('exchange.policyNoMatch')}</Empty>
        ) : (
          <div className="divide-y divide-[#E2E8F0]/80">
            {filteredRules.map((r) => {
              const provider = r.service.split('/')[0];
              const responseList = r.response_fields.filter(Boolean);
              const requestList = r.request_fields.filter(Boolean);
              return (
                <div key={`${r.client}-${r.service}`} className="space-y-3 p-5 transition-colors duration-150 ease-in-out hover:bg-[#f8fafc] sm:px-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <MemberBadge id={r.client} label={label(r.client)} />
                      <Icon name="arrow" className="h-4 w-4 text-[#596579]" />
                      <MemberBadge id={provider} label={label(provider)} />
                      <span className="max-w-full break-all rounded-md border border-[#E2E8F0] bg-[#f5f5f7] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#333333] sm:break-normal">
                        {r.service}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {r.purposes.map((p) => (
                        <Pill key={p} tone="blue">
                          <span title={serviceLabel(policy.purposes[p] ?? p)}>{p}</span>
                        </Pill>
                      ))}
                    </div>
                  </div>

                  {r.purposes[0] && policy.purposes[r.purposes[0]] && (
                    <p className="text-xs text-[#596579]">{serviceLabel(policy.purposes[r.purposes[0]])}</p>
                  )}

                  <div className="grid min-w-0 grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                    <div className="rounded-lg border border-[#E2E8F0]/80 bg-white p-3">
                      <div className="mb-2 flex items-center justify-between gap-2 text-xs font-semibold text-[#4A5568]">
                        <span>{t('exchange.colMaySend')}</span>
                        <span className="text-[11px] font-medium text-[#596579]">
                          {t('exchange.policyFieldsCount', { count: requestList.length })}
                        </span>
                      </div>
                      <FieldChips fields={requestList} tone="send" />
                    </div>
                    <div className="rounded-lg border border-[#E2E8F0]/80 bg-white p-3">
                      <div className="mb-2 flex items-center justify-between gap-2 text-xs font-semibold text-[#4A5568]">
                        <span>{t('exchange.colMayReceive')}</span>
                        <span className="text-[11px] font-medium text-[#596579]">
                          {t('exchange.policyFieldsCount', { count: responseList.length })}
                        </span>
                      </div>
                      <FieldChips fields={responseList} tone="receive" />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}

const ATTACK_KEYS: [string, TranslationKey][] = [
  ['mother_address', 'exchange.attackMotherAddress'],
  ['full_record', 'exchange.attackFullRecord'],
  ['wrong_purpose', 'exchange.attackWrongPurpose'],
  ['replay', 'exchange.attackReplay'],
  ['forged', 'exchange.attackForged'],
];

/** Feature F: the envelope a message carried. Logged whole because it holds no personal data. */
function EventChip({ json }: { json: string }) {
  const { t } = useI18n();
  let ev: { event_type: string; subject_type: string; subject_ref: string; subject_version: number; correlation_id: string };
  try {
    ev = JSON.parse(json);
  } catch {
    return null;
  }
  return (
    <div className="mt-1 text-[11px] text-[#596579]" title={`${t('exchange.eventHint')}
${json}`}>
      <span className="rounded bg-primary-50 px-1.5 py-0.5 font-mono text-primary-700">
        {t('exchange.eventTag', { type: ev.event_type, subject: ev.subject_type, ref: ev.subject_ref, version: ev.subject_version })}
      </span>
    </div>
  );
}

type SourceStatus = {
  member: string; reads_sandbox: boolean; unreachable?: boolean; data_source?: 'sandbox' | 'local'; requested?: boolean; online?: boolean;
  last_refresh?: string | null; last_error?: string | null; counts?: Record<string, number>;
};
type Sources = { snapshot: { api_version: string; dataset: string; schema: string; snapshot_date: string }; services: SourceStatus[] };

/** Feature G: which systems read the organizer's sandbox, online or not, how many records, last refresh. */
function DataSources() {
  const { t, label, formatDateTime } = useI18n();
  const { data, error } = usePoll<Sources>(() => api('/api/gateway/data-sources'), 30_000);
  if (error) return <Alert tone="red">{error}</Alert>;
  if (!data) return null;
  const s = data.snapshot;
  const status = (x: SourceStatus): [string, 'green' | 'amber' | 'gray' | 'red'] =>
    !x.reads_sandbox ? [t('exchange.sourcesNotUsed'), 'gray']
      : x.unreachable ? [t('exchange.sourcesUnreachable'), 'red']
        : x.data_source === 'sandbox' ? [t('exchange.sourcesOnline'), 'green']
          : x.requested ? [t('exchange.sourcesOffline'), 'amber'] : [t('exchange.sourcesLocal'), 'gray'];
  return (
    <Card title={t('exchange.sourcesTitle')} subtitle={t('exchange.sourcesIntro')} icon="exchange" flush>
      <p className="border-b border-[#E2E8F0] bg-[#f8fafc] px-5 py-2.5 text-xs text-[#4A5568]">
        {t('exchange.sourcesSnapshot', { api: s.api_version, dataset: s.dataset, schema: s.schema, date: s.snapshot_date })}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-max">
          <thead className="border-b border-[#E2E8F0] bg-[#f8fafc]">
            <tr>
              {[t('exchange.sourcesSystem'), t('exchange.sourcesStatus'), t('exchange.sourcesRecords'), t('exchange.sourcesRefreshed')].map((h) => (
                <th key={h} className="th">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]/70">
            {data.services.map((x) => {
              const [text, tone] = status(x);
              const node = NODE_COORDS[x.member];
              return (
                <tr key={x.member}>
                  <td className="td font-semibold text-[#1d1d1f]">{node ? t(node.titleKey) : label(x.member)}</td>
                  <td className="td">
                    <Pill tone={tone}>{text}</Pill>
                    {x.last_error && <div className="mt-1 max-w-xs text-[11px] whitespace-normal text-amber-800">{x.last_error}</div>}
                  </td>
                  <td className="td text-xs text-[#4A5568]">
                    {x.counts && Object.keys(x.counts).length ? (
                      <div className="flex max-w-md flex-wrap gap-1">
                        {Object.entries(x.counts).map(([k, n]) => (
                          <span key={k} className="rounded-full border border-[#E2E8F0] bg-white px-2 py-0.5 font-mono text-[11px]">{k} {n}</span>
                        ))}
                      </div>
                    ) : '—'}
                  </td>
                  <td className="td text-xs whitespace-nowrap text-[#4A5568]">{x.last_refresh ? formatDateTime(x.last_refresh) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t border-[#E2E8F0] px-5 py-2.5 text-xs text-[#596579]">{t('exchange.sourcesEvery')}</p>
    </Card>
  );
}

function AuditTable({
  rows,
  onlyDenied,
  brokenAt,
}: {
  rows: Entry[];
  onlyDenied: boolean;
  brokenAt?: number;
}) {
  const { t, lang, label, formatTime } = useI18n();
  if (!rows.length) {
    return <Empty>{onlyDenied ? t('exchange.noDenied') : t('exchange.noMessages')}</Empty>;
  }
  return (
    <div className="max-h-[36rem] overflow-auto">
      <table className="w-full min-w-max">
        <thead className="sticky top-0 border-b border-[#E2E8F0] bg-[#f8fafc]">
          <tr>
            {[
              t('exchange.colSeq'),
              t('exchange.colTime'),
              t('exchange.colFlow'),
              t('exchange.colPurpose'),
              t('exchange.colResult'),
              t('exchange.colReason'),
              t('exchange.colHash'),
            ].map((h) => (
              <th key={h} className="th">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E2E8F0]/70">
          {rows.map((e) => (
            <tr
              key={e.seq}
              className={cx(
                'hover:bg-primary-50/30',
                e.result === 'DENIED' && 'bg-red-50/60',
                brokenAt === e.seq && 'outline-2 outline-red-600',
              )}
            >
              <td className="td text-[#596579] tabular-nums">{e.seq}</td>
              <td className="td whitespace-nowrap tabular-nums">{formatTime(e.ts)}</td>
              <td className="td">
                <span className="font-bold text-[#1d1d1f]">{e.client}</span>
                <span className="mx-1.5 text-[#596579]">→</span>
                <span className="font-mono text-xs text-[#4A5568]">{e.service}</span>
                {e.event && <EventChip json={e.event} />}
              </td>
              <td className="td text-xs text-[#4A5568]">{label(e.purpose)}</td>
              <td className="td">
                <Pill tone={e.result === 'ALLOWED' ? 'green' : e.result === 'DENIED' ? 'red' : 'amber'}>
                  {label(e.result)} {e.status_code}
                </Pill>
              </td>
              <td className="td max-w-sm text-xs whitespace-normal" title={e.reason || undefined}>
                {auditReason(lang, e.reason)}{' '}
                {e.stripped_fields && (
                  <span className="text-amber-800">
                    {t('exchange.gatewayRemoved')} {e.stripped_fields}
                  </span>
                )}
              </td>
              <td className="td font-mono text-xs text-[#596579]" title={e.request_hash}>
                {e.request_hash.slice(0, 12)}…
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Console({
  session,
  nav,
  onNavChange,
  confirmReset,
  onCloseReset,
  onMeta,
  warm,
  rewarm,
}: {
  warm: Warmup;
  rewarm: () => void;
  session: StaffSession;
  nav: ExchangeNav;
  onNavChange: (n: ExchangeNav) => void;
  confirmReset: boolean;
  onCloseReset: () => void;
  onMeta: (m: { total: number; rules?: number }) => void;
}) {
  const { t, lang } = useI18n();
  const [onlyDenied, setOnlyDenied] = useState(false);
  const all = usePoll<{ items: Entry[]; total: number; denied: number }>(() => api('/api/gateway/audit'), 1200);
  const denied = usePoll<{ items: Entry[] }>(() => api('/api/gateway/audit?result=DENIED'), 2000);
  const policy = usePoll<Policy>(() => api('/api/gateway/policy'), 0);
  const [scenario, setScenario] = useState<string>(ATTACK_KEYS[0][0]);
  const [attempt, setAttempt] = useState<{ status: number; message: string }>();
  const [integrity, setIntegrity] = useState<{ intact: boolean; count: number; broken_at?: number; problem?: string }>();
  const [notice, setNotice] = useState('');
  const { busy, error, run } = useAction();
  const flow = useFlow(all.data?.items);

  const totalCount = all.data?.total ?? 0;
  const deniedCount = all.data?.denied ?? 0;
  const allowedCount = totalCount - deniedCount;
  const rulesCount = policy.data?.rules.length;

  useEffect(() => {
    onMeta({ total: totalCount, rules: rulesCount });
  }, [totalCount, rulesCount, onMeta]);

  const scenarioOptions = useMemo(
    () => ATTACK_KEYS.map(([key, labelKey]) => ({ value: key, label: t(labelKey) })),
    [t],
  );

  const post = <T,>(path: string, body: object = {}) => api<T>(`/api/gateway/${path}`, { csrf: session.csrf, body });
  const reload = () => Promise.all([all.refresh(), denied.refresh()]);

  const verify = () =>
    run('verify', async () => {
      setIntegrity(await post('verify-integrity'));
      await reload();
    });

  const handleReset = () =>
    void run('reset', async () => {
      const r = await post<{ ms: number }>('demo/reset');
      onCloseReset();
      setAttempt(undefined);
      setIntegrity(undefined);
      setNotice(t('exchange.resetSuccess', { sec: (r.ms / 1000).toFixed(1) }));
      setTimeout(() => setNotice(''), 4000);
      await reload();
    });

  const rows = (onlyDenied ? denied.data?.items : all.data?.items) ?? [];

  return (
    <div className="space-y-5">
      <ConfirmDialog
        open={confirmReset}
        title={t('exchange.resetConfirmTitle')}
        body={t('exchange.resetConfirmBody')}
        confirmLabel={t('exchange.resetConfirmAction')}
        busy={busy === 'reset'}
        onConfirm={handleReset}
        onCancel={onCloseReset}
      />

      <WarmupStrip warm={warm} retry={rewarm} />
      {notice && <Alert tone="green">{notice}</Alert>}
      {(error || all.error) && <Alert tone="red">{error || all.error}</Alert>}

      {nav === 'policy' && policy.data && <PolicyTable policy={policy.data} />}
      {nav === 'sources' && <DataSources />}

      {nav === 'audit' && (
        <Card
          title={t('exchange.auditTitle')}
          icon="file"
          flush
          action={
            <SegmentedControl<'all' | 'denied'>
              value={onlyDenied ? 'denied' : 'all'}
              onChange={(v) => setOnlyDenied(v === 'denied')}
              options={[
                { value: 'all', label: t('exchange.showAll'), count: totalCount },
                { value: 'denied', label: t('exchange.showDeniedOnly'), count: deniedCount },
              ]}
            />
          }
        >
          <AuditTable rows={rows} onlyDenied={onlyDenied} brokenAt={integrity?.broken_at} />
        </Card>
      )}

      {nav === 'monitor' && (
        <>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#E2E8F0] shadow-2xs sm:grid-cols-4">
            {[
              { label: t('exchange.statMessages'), value: totalCount, color: 'text-primary-600' },
              { label: t('exchange.statAllowed'), value: allowedCount, color: 'text-emerald-700' },
              { label: t('exchange.statDenied'), value: deniedCount, color: 'text-red-700' },
              { label: t('exchange.statRules'), value: rulesCount ?? '—', color: 'text-[#1d1d1f]' },
            ].map((k) => (
              <div key={k.label} className="bg-white px-4 py-3.5 sm:px-5">
                <p className={cx('text-2xl font-bold tabular-nums', k.color)}>{k.value}</p>
                <p className="text-xs font-semibold text-[#596579]">{k.label}</p>
              </div>
            ))}
          </div>

          <div className="grid min-w-0 grid-cols-1 items-start gap-5 xl:grid-cols-[1fr_360px]">
            <Card
              title={t('exchange.liveFlowTitle')}
              icon="exchange"
              action={<span className="text-xs font-medium text-[#596579]">{t('exchange.liveFlowLegend')}</span>}
            >
              <div className="overflow-x-auto pb-1">
                <div className="min-w-[600px] sm:min-w-0">
                  <Flow {...flow} />
                </div>
              </div>
            </Card>

            <Card title={t('exchange.attackTitle')} icon="shield">
              <div className="space-y-5">
                <div>
                  <span className="label">{t('exchange.attackLabel')}</span>
                  <Select
                    value={scenario}
                    onChange={setScenario}
                    options={scenarioOptions}
                    ariaLabel={t('exchange.attackLabel')}
                  />
                  <Button
                    className="mt-3 w-full"
                    variant="danger"
                    icon="alert"
                    busy={busy === 'attempt'}
                    onClick={() =>
                      run('attempt', async () => {
                        setAttempt(undefined);
                        const r = await post<{ status: number; error?: string }>('demo/attempt', { scenario });
                        setAttempt({ status: r.status, message: r.error ?? 'allowed' });
                        await reload();
                      })
                    }
                  >
                    {t('exchange.attackBtn')}
                  </Button>
                  {attempt && (
                    <div
                      className={cx(
                        'rise mt-3 overflow-hidden rounded-lg border',
                        attempt.status >= 400 ? 'border-red-300' : 'border-amber-300',
                      )}
                      role="alert"
                    >
                      <p
                        className={cx(
                          'flex items-center gap-2 px-3 py-2 text-sm font-bold text-white',
                          attempt.status >= 400 ? 'bg-red-700' : 'bg-amber-600',
                        )}
                      >
                        <Icon name={attempt.status >= 400 ? 'x' : 'alert'} className="h-4 w-4" />
                        {attempt.status >= 400
                          ? t('exchange.attackDenied', { status: attempt.status })
                          : t('exchange.attackAllowed', { status: attempt.status })}
                      </p>
                      <p className="bg-white px-3 py-2 text-xs text-[#333333]" title={attempt.message}>
                        {auditReason(lang, attempt.message)}
                      </p>
                    </div>
                  )}
                </div>

                <div className="border-t border-[#E2E8F0] pt-5">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-[#1d1d1f]">
                    <Icon name="lock" className="h-4 w-4 text-primary-500" />
                    {t('exchange.integrityTitle')}
                  </h3>
                  <p className="mt-1 text-xs text-[#596579]">{t('exchange.integrityDesc')}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button icon="shield" busy={busy === 'verify'} onClick={verify} className="text-sm">
                      {t('exchange.verifyIntegrityBtn')}
                    </Button>
                    <Button
                      variant="danger"
                      className="text-sm"
                      busy={busy === 'tamper'}
                      onClick={() =>
                        run('tamper', async () => {
                          const r = await post<{ tampered_seq: number }>('demo/tamper');
                          setIntegrity(undefined);
                          setNotice(t('exchange.tamperNotice', { seq: r.tampered_seq }));
                          setTimeout(() => setNotice(''), 8000);
                          await reload();
                        })
                      }
                    >
                      {t('exchange.tamperBtn')}
                    </Button>
                  </div>
                  {integrity && (
                    <div className="mt-3">
                      {integrity.intact ? (
                        <Alert tone="green" title={t('exchange.chainIntact', { count: integrity.count })} />
                      ) : (
                        <Alert tone="red" title={t('exchange.chainBroken', { seq: integrity.broken_at ?? 0 })}>
                          {integrity.problem}
                        </Alert>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </Card>
          </div>

          <Card
            title={t('exchange.recentActivity')}
            icon="file"
            flush
            action={
              <Button variant="ghost" icon="arrow" className="text-xs" onClick={() => onNavChange('audit')}>
                {t('exchange.viewAll')}
              </Button>
            }
          >
            <AuditTable rows={(all.data?.items ?? []).slice(0, 8)} onlyDenied={false} brokenAt={integrity?.broken_at} />
          </Card>
        </>
      )}
    </div>
  );
}

export default function Exchange() {
  const { t } = useI18n();
  const [nav, setNav] = useState<ExchangeNav>('monitor');
  const [confirmReset, setConfirmReset] = useState(false);
  const [meta, setMeta] = useState<{ total?: number; rules?: number }>({});
  const [warm, rewarm] = useWarmup();

  useEffect(() => {
    document.title = `${t('exchange.title')} — ${t('exchange.agency')}`;
  }, [t]);

  return (
    <AgencyShell
      base="/api/gateway"
      agencyKey="exchange"
      systemName={t('exchange.agency')}
      systemSub={t('exchange.title')}
      accounts={[{ username: 'admin.exchange', label: t('exchange.acc1') }]}
      navItems={[
        { id: 'monitor', label: t('exchange.navMonitor'), icon: 'exchange' },
        { id: 'audit', label: t('exchange.navAudit'), icon: 'file', count: meta.total },
        { id: 'policy', label: t('exchange.navPolicy'), icon: 'shield', count: meta.rules },
        { id: 'sources', label: t('exchange.navSources'), icon: 'info' },
      ]}
      activeNav={nav}
      onNavChange={(id) => setNav(id as ExchangeNav)}
      toolbarAction={
        <Button
          variant="secondary"
          icon="refresh"
          aria-label={t('exchange.resetBtn')}
          title={t('exchange.resetBtn')}
          className="!min-h-[36px] !px-2.5 !py-1.5 text-xs whitespace-nowrap"
          onClick={() => setConfirmReset(true)}
        >
          <span className="hidden sm:inline">{t('exchange.resetBtn')}</span>
        </Button>
      }
    >
      {(session) => (
        <Console
          session={session}
          nav={nav}
          onNavChange={setNav}
          confirmReset={confirmReset}
          onCloseReset={() => setConfirmReset(false)}
          onMeta={setMeta}
          warm={warm}
          rewarm={rewarm}
        />
      )}
    </AgencyShell>
  );
}
