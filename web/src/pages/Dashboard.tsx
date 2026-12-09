import { api } from '../lib/api.ts';
import { Alert, Card, Empty, PublicPage, Table, usePoll } from '../lib/ui.tsx';

function Bar({ part, whole }: { part: number | null; whole: number | null }) {
  if (part === null || whole === null || whole === 0) return null;
  return (
    <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-slate-100">
      <div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.round((part / whole) * 100)}%` }} />
    </div>
  );
}

export default function Dashboard() {
  const { data, error } = usePoll<any>(() => api('/api/registry/public/statistics'), 5000);
  const cell = (n: number | null) => (n === null ? <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500">hidden</span> : <span className="tabular-nums">{n}</span>);
  return (
    <PublicPage icon="chart" title="Birth registration statistics" description="How many hospital births each commune registered within 30 days. Counts only — this page never sees a name, ID or record.">
      <Alert title="Privacy protection on every number">
        Counts below {data?.minimum_cell ?? 3} are hidden so a number can never point at one family, and a second figure is hidden with them so it cannot be worked out by subtraction.
      </Alert>
      {error && <Alert tone="red">{error}</Alert>}
      <Card title="Registration within 30 days, by commune" icon="commune" flush>
        {!data?.items.length ? (
          <Empty>No data yet.</Empty>
        ) : (
          <Table head={['Commune', 'Code', 'Births notified', 'Registered within 30 days', 'Registered late', 'Not yet registered']}>
            {data.items.map((r: any) => (
              <tr key={r.commune_code} className="hover:bg-slate-50/60">
                <td className="td font-semibold">{r.commune_name}</td>
                <td className="td font-mono text-xs text-slate-500">{r.commune_code}</td>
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
      <p className="text-xs text-slate-500">Mock data. These numbers describe the demo records only, not Cambodia.</p>
    </PublicPage>
  );
}
