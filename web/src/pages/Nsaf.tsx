import { useEffect, useState } from 'react';
import { api } from '../lib/api.ts';
import { useI18n } from '../lib/i18n/index.tsx';
import type { TranslationKey } from '../lib/i18n/index.tsx';
import { AgencyShell, Alert, Button, Card, DataSourceBadge, Empty, Pill, SandboxTag, Table, useAction, usePoll } from '../lib/ui.tsx';
import type { StaffSession, Tone } from '../lib/ui.tsx';

const PAYMENT_KEYS: Record<string, [Tone, TranslationKey]> = {
  ready_for_payment: ['blue', 'nsaf.ready_for_payment'],
  flagged: ['amber', 'nsaf.flagged'],
  paid: ['green', 'nsaf.paid'],
  stopped: ['red', 'nsaf.stopped'],
};

type FilterKey = 'all' | 'ready_for_payment' | 'flagged' | 'paid' | 'stopped';
type Counts = Record<FilterKey, number>;

function Queue({
  session,
  filter,
  onCounts,
}: {
  session: StaffSession;
  filter: FilterKey;
  onCounts: (c: Counts) => void;
}) {
  const { t, label, formatDate } = useI18n();
  const { data, error, refresh } = usePoll<any>(() => api('/api/nsaf/cases'), 2000);
  const action = useAction();

  const items: any[] = data?.items ?? [];
  const countAll = items.length;
  const countReady = items.filter((i) => i.payment_status === 'ready_for_payment').length;
  const countFlagged = items.filter((i) => i.payment_status === 'flagged').length;
  const countPaid = items.filter((i) => i.payment_status === 'paid').length;
  const countStopped = items.filter((i) => i.payment_status === 'stopped').length;

  useEffect(() => {
    onCounts({
      all: countAll,
      ready_for_payment: countReady,
      flagged: countFlagged,
      paid: countPaid,
      stopped: countStopped,
    });
  }, [countAll, countReady, countFlagged, countPaid, countStopped, onCounts]);

  const shown = filter === 'all' ? items : items.filter((i) => i.payment_status === filter);

  return (
    <div className="space-y-4">
      {(error || action.error) && <Alert tone="red">{error || action.error}</Alert>}

      <Card
        title={t('nsaf.queueTitle')}
        subtitle={t('nsaf.privacyInline')}
        icon="wallet"
        flush
        action={
          data && (
            <span className="flex flex-wrap items-center gap-2">
              <DataSourceBadge info={data} />
              <span className="rounded-full bg-[#f8fafc] px-3 py-1 text-xs font-medium text-[#596579] ring-1 ring-[#E2E8F0]">
                {t('nsaf.notEligibleCount', { count: data.not_eligible_count })}
              </span>
            </span>
          )
        }
      >
        {!shown.length ? (
          <Empty icon="wallet">{t('nsaf.empty')}</Empty>
        ) : (
          <Table
            head={[
              t('nsaf.colBabyDob'),
              t('nsaf.colCommune'),
              t('nsaf.colMotherId'),
              t('nsaf.colStatus'),
              t('nsaf.colAction'),
            ]}
          >
            {shown.map((c) => {
              const meta = PAYMENT_KEYS[c.payment_status];
              return (
                <tr key={c.id} className="rise transition hover:bg-primary-50/35">
                  <td className="td">
                    <div className="font-mono text-sm font-semibold text-[#1d1d1f]">{c.baby_ref}</div>
                    <div className="text-xs text-[#596579]">{formatDate(c.date_of_birth)}</div>
                  </td>
                  <td className="td">
                    <div className="font-medium text-[#1d1d1f]">{label(c.commune_name, c.commune_name_km)}</div>
                    <div className="font-mono text-xs text-[#596579]">{c.commune_code}</div>
                  </td>
                  <td className="td font-mono text-sm text-[#4A5568]">{c.mother_id_masked}</td>
                  <td className="td">
                    <Pill tone={meta?.[0]}>{meta ? t(meta[1]) : c.payment_status}</Pill>
                    {/* Feature E: the yes/no came from CamDX sandbox coverage (IDPoor or Family Package). Never why. */}
                    {c.data_source === 'sandbox' && <SandboxTag />}
                    <div className="mt-1 text-xs text-[#596579]">
                      {c.registration === 'registered' ? t('nsaf.regRegistered') : t('nsaf.regAwaiting')}
                    </div>
                  </td>
                  <td className="td">
                    {c.payment_status === 'ready_for_payment' ? (
                      <Button
                        icon="check"
                        busy={action.busy === c.id}
                        onClick={() =>
                          action.run(c.id, async () => {
                            await api(`/api/nsaf/cases/${c.id}/pay`, { csrf: session.csrf, method: 'POST' });
                            await refresh();
                          })
                        }
                      >
                        {t('nsaf.payBtn')}
                      </Button>
                    ) : c.payment_status === 'flagged' ? (
                      <span className="text-xs font-medium text-[#596579]">{t('nsaf.unlocksAfterReg')}</span>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </Card>
    </div>
  );
}

export default function Nsaf() {
  const { t } = useI18n();
  const [filter, setFilter] = useState<FilterKey>('all');
  const [counts, setCounts] = useState<Counts>();

  useEffect(() => {
    document.title = `${t('nsaf.title')} — ${t('nsaf.agency')}`;
  }, [t]);

  return (
    <AgencyShell
      base="/api/nsaf"
      agencyKey="nsaf"
      systemName={t('nsaf.agency')}
      systemSub={t('nsaf.title')}
      accounts={[{ username: 'officer.nsaf', label: t('nsaf.acc1') }]}
      navItems={[
        { id: 'all', label: t('nsaf.filterAll'), icon: 'wallet', count: counts?.all },
        { id: 'ready_for_payment', label: t('nsaf.ready_for_payment'), icon: 'check', count: counts?.ready_for_payment },
        { id: 'flagged', label: t('nsaf.flagged'), icon: 'info', count: counts?.flagged },
        { id: 'paid', label: t('nsaf.paid'), icon: 'check', count: counts?.paid },
        { id: 'stopped', label: t('nsaf.stopped'), icon: 'x', count: counts?.stopped },
      ]}
      activeNav={filter}
      onNavChange={(id) => setFilter(id as FilterKey)}
    >
      {(session) => <Queue session={session} filter={filter} onCounts={setCounts} />}
    </AgencyShell>
  );
}
