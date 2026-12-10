import { Fragment, useEffect, useState } from 'react';
import { api } from '../lib/api.ts';
import { useI18n, type TranslationKey } from '../lib/i18n/index.tsx';
import { AgencyShell, Alert, Card, Empty, Icon, Pill, cx, usePoll } from '../lib/ui.tsx';

type HealthFilter = 'all' | 'today' | 'upcoming' | 'done';
type Counts = Record<HealthFilter, number>;

const VISIT_LABEL_KEYS: Partial<Record<number, TranslationKey>> = {
  0: 'health.visitAtBirth',
  42: 'health.visit6Weeks',
  70: 'health.visit10Weeks',
  98: 'health.visit14Weeks',
  270: 'health.visit9Months',
};

function Schedule({
  filter,
  query,
  onQueryChange,
  onCounts,
}: {
  filter: HealthFilter;
  query: string;
  onQueryChange: (q: string) => void;
  onCounts: (c: Counts) => void;
}) {
  const { t, label, formatDate } = useI18n();
  const { data, error } = usePoll<any>(() => api('/api/immunization/newborns'), 2000);
  const [expanded, setExpanded] = useState<string | null>(null);

  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  const items: any[] = data?.items ?? [];
  const visitLabel = ({ days, label }: { days: number; label: string }) => {
    const key = VISIT_LABEL_KEYS[days];
    return key ? t(key) : label;
  };

  const isToday = (n: any) => n.next?.due === today;
  const isDone = (n: any) => !n.next;
  const isUpcoming = (n: any) => !!n.next && n.next.due !== today;

  const countAll = items.length;
  const countToday = items.filter(isToday).length;
  const countUpcoming = items.filter(isUpcoming).length;
  const countDone = items.filter(isDone).length;

  useEffect(() => {
    onCounts({
      all: countAll,
      today: countToday,
      upcoming: countUpcoming,
      done: countDone,
    });
  }, [countAll, countToday, countUpcoming, countDone, onCounts]);

  const term = query.trim().toLowerCase();
  const filtered = items.filter((n) => {
    if (filter === 'today' && !isToday(n)) return false;
    if (filter === 'upcoming' && !isUpcoming(n)) return false;
    if (filter === 'done' && !isDone(n)) return false;
    if (term && !n.baby_ref.toLowerCase().includes(term) && !n.facility_name.toLowerCase().includes(term) && !label(n.facility_name).toLowerCase().includes(term)) return false;
    return true;
  });

  return (
    <div className="space-y-4">
      {error && <Alert tone="red">{error}</Alert>}
      <Alert tone="amber">{t('health.illustrative')}</Alert>

      <Card
        title={t('health.tableTitle')}
        subtitle={t('health.privacyInline')}
        icon="health"
        flush
        action={
          <div className="relative w-full sm:w-72">
            <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#596579]" />
            <input
              type="search"
              className="field !mt-0 pl-9"
              placeholder={t('health.searchPlaceholder')}
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              aria-label={t('health.searchPlaceholder')}
            />
          </div>
        }
      >
        {!filtered.length ? (
          <Empty icon="health">{t('health.empty')}</Empty>
        ) : (
          <>
            <ul className="divide-y divide-[#E2E8F0] md:hidden">
              {filtered.map((n: any) => {
                const isOpen = expanded === n.baby_ref;
                return (
                  <li key={n.baby_ref} className={cx('p-4 transition', isOpen && 'bg-primary-50/35')}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-sm font-bold text-[#1d1d1f]">{n.baby_ref}</p>
                        <p className="mt-0.5 text-xs text-[#596579]">
                          {formatDate(n.date_of_birth)} · {n.sex === 'F' ? t('sex.F') : t('sex.M')}
                        </p>
                      </div>
                      {n.next ? (
                        <Pill tone={n.next.due === today ? 'amber' : 'blue'}>
                          {n.next.due === today ? t('health.today') : formatDate(n.next.due)}
                        </Pill>
                      ) : (
                        <Pill tone="green">{t('health.completed')}</Pill>
                      )}
                    </div>
                    <p className="mt-2 text-xs font-medium text-[#4A5568]">{label(n.facility_name)}</p>
                    <p className="mt-1 text-xs text-[#596579]">{n.next?.vaccines.map((vaccine: string) => label(vaccine)).join(', ') ?? '—'}</p>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setExpanded(isOpen ? null : n.baby_ref)}
                      className="mt-2.5 inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold text-primary-600 ring-1 ring-[#E2E8F0] bg-white hover:bg-primary-50"
                    >
                      {isOpen ? t('health.hide') : t('health.show')}
                      <Icon name="chevronDown" className={cx('h-4 w-4 transition-transform', isOpen && 'rotate-180')} />
                    </button>
                    {isOpen && (
                      <div className="mt-3 grid grid-cols-1 gap-2">
                        {n.visits.map((v: any) => (
                          <div key={v.label} className="rounded-lg border border-[#E2E8F0] bg-white p-3 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-[#1d1d1f]">{visitLabel(v)}</span>
                              <span className="font-medium text-[#596579]">{formatDate(v.due)}</span>
                            </div>
                            <p className="mt-1 text-[#4A5568]">{v.vaccines.map((vaccine: string) => label(vaccine)).join(', ')}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse">
                <thead className="border-b border-[#E2E8F0] bg-[#f8fafc]">
                  <tr>
                    {[
                      t('health.colRef'),
                      t('health.colDob'),
                      t('health.colSex'),
                      t('health.colFacility'),
                      t('health.colNextDue'),
                      t('health.colVaccines'),
                      t('health.colSchedule'),
                    ].map((h) => (
                      <th key={h} className="th">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]/70">
                  {filtered.map((n: any) => {
                    const isOpen = expanded === n.baby_ref;
                    return (
                      <Fragment key={n.baby_ref}>
                        <tr className={cx('rise transition hover:bg-primary-50/35', isOpen && 'bg-primary-50/40')}>
                          <td className="td font-mono text-sm font-semibold text-[#1d1d1f]">{n.baby_ref}</td>
                          <td className="td whitespace-nowrap">{formatDate(n.date_of_birth)}</td>
                          <td className="td">{n.sex === 'F' ? t('sex.F') : t('sex.M')}</td>
                          <td className="td">{label(n.facility_name)}</td>
                          <td className="td">
                            {n.next ? (
                              <Pill tone={n.next.due === today ? 'amber' : 'blue'}>
                                {n.next.due === today ? t('health.today') : formatDate(n.next.due)}
                              </Pill>
                            ) : (
                              <Pill tone="green">{t('health.completed')}</Pill>
                            )}
                          </td>
                          <td className="td max-w-xs whitespace-normal text-sm text-[#4A5568]">
                            {n.next?.vaccines.map((vaccine: string) => label(vaccine)).join(', ') ?? '—'}
                          </td>
                          <td className="td">
                            <button
                              type="button"
                              aria-expanded={isOpen}
                              onClick={() => setExpanded(isOpen ? null : n.baby_ref)}
                              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-sm font-semibold text-primary-600 hover:bg-primary-50"
                            >
                              {isOpen ? t('health.hide') : t('health.show')}
                              <Icon name="chevronDown" className={cx('h-4 w-4 transition-transform', isOpen && 'rotate-180')} />
                            </button>
                          </td>
                        </tr>
                        {isOpen && (
                          <tr className="bg-[#f8fafc]">
                            <td colSpan={7} className="px-4 py-3 sm:px-6 sm:py-4">
                              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                                {n.visits.map((v: any) => (
                                  <div key={v.label} className="rounded-lg border border-[#E2E8F0] bg-white p-3 text-xs">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-bold text-[#1d1d1f]">{visitLabel(v)}</span>
                                      <span className="font-medium text-[#596579]">{formatDate(v.due)}</span>
                                    </div>
                                    <p className="mt-1.5 text-[#4A5568]">{v.vaccines.map((vaccine: string) => label(vaccine)).join(', ')}</p>
                                  </div>
                                ))}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}

export default function Health() {
  const { t } = useI18n();
  const [filter, setFilter] = useState<HealthFilter>('all');
  const [query, setQuery] = useState('');
  const [counts, setCounts] = useState<Counts>();

  useEffect(() => {
    document.title = `${t('health.title')} — ${t('health.agency')}`;
  }, [t]);

  return (
    <AgencyShell
      base="/api/immunization"
      agencyKey="immunization"
      systemName={t('health.agency')}
      systemSub={t('health.title')}
      accounts={[
        { username: 'officer.health', label: t('health.acc1') },
        { username: 'officer.health2', label: t('health.acc2') },
      ]}
      navItems={[
        { id: 'all', label: t('health.filterAll'), icon: 'health', count: counts?.all },
        { id: 'today', label: t('health.filterToday'), icon: 'alert', count: counts?.today },
        { id: 'upcoming', label: t('health.filterUpcoming'), icon: 'calendar', count: counts?.upcoming },
        { id: 'done', label: t('health.filterDone'), icon: 'check', count: counts?.done },
      ]}
      activeNav={filter}
      onNavChange={(id) => setFilter(id as HealthFilter)}
    >
      {() => <Schedule filter={filter} query={query} onQueryChange={setQuery} onCounts={setCounts} />}
    </AgencyShell>
  );
}
