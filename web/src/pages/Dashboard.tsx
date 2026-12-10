import { api } from '../lib/api.ts';
import { useI18n } from '../lib/i18n/index.tsx';
import { Alert, Card, Empty, PublicPage, Table, usePoll } from '../lib/ui.tsx';

function Bar({ part, whole }: { part: number | null; whole: number | null }) {
  if (part === null || whole === null || whole === 0) return null;
  const pct = Math.round((part / whole) * 100);
  return (
    <div className="mt-1.5 flex items-center gap-2">
      <div className="h-2 w-24 overflow-hidden rounded-full bg-[#E2E8F0]">
        <div className="h-full rounded-full bg-primary-500" style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs font-medium text-[#596579] tabular-nums">{pct}%</span>
    </div>
  );
}

export default function Dashboard() {
  const { t, label } = useI18n();
  const { data, error } = usePoll<any>(() => api('/api/registry/public/statistics'), 5000);
  const cell = (n: number | null) =>
    n === null ? (
      <span className="rounded bg-[#EDF2F7] px-2 py-0.5 text-xs font-semibold text-[#596579]">
        {t('dashboard.hidden')}
      </span>
    ) : (
      <span className="font-medium tabular-nums">{n}</span>
    );

  return (
    <PublicPage
      title={t('dashboard.title')}
      pageTitle={t('dashboard.pageTitle')}
      description={t('dashboard.subtitle')}
    >
      <Alert title={t('dashboard.privacyTitle')}>
        {t('dashboard.privacyBody', { min: data?.minimum_cell ?? 3 })}
      </Alert>
      {error && <Alert tone="red">{error}</Alert>}
      <Card title={t('dashboard.tableTitle')} icon="commune" flush>
        {!data?.items.length ? (
          <Empty>{t('dashboard.empty')}</Empty>
        ) : (
          <Table
            head={[
              t('dashboard.colCommune'),
              t('dashboard.colCode'),
              t('dashboard.colBirths'),
              t('dashboard.colWithin30'),
              t('dashboard.colLate'),
              t('dashboard.colPending'),
            ]}
          >
            {data.items.map((r: any) => (
              <tr key={r.commune_code} className="hover:bg-[#f8fafc]">
                <td className="td font-semibold text-[#2D3748]">{label(r.commune_name, r.commune_name_km)}</td>
                <td className="td font-mono text-xs text-[#596579]">{r.commune_code}</td>
                <td className="td">{cell(r.births)}</td>
                <td className="td">
                  {cell(r.within_30_days)}
                  <Bar part={r.within_30_days} whole={r.births} />
                </td>
                <td className="td">{cell(r.late)}</td>
                <td className="td">{cell(r.pending)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </PublicPage>
  );
}
