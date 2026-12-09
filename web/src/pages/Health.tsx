import { api, date } from '../lib/api.ts';
import { Alert, Card, Empty, Pill, StaffPortal, Stat, Table, usePoll } from '../lib/ui.tsx';

function Schedule() {
  const { data, error } = usePoll<any>(() => api('/api/immunization/newborns'), 2000);
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  const items: any[] = data?.items ?? [];
  const dueToday = items.filter((n) => n.next?.due === today).length;
  const done = items.filter((n) => !n.next).length;
  return (
    <>
      <Alert title="Health sees only a baby reference, birth date, sex and facility">No names, no parents' IDs, no benefit status.</Alert>
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Newborns in your province" value={items.length} tone="blue" />
        <Stat label="Vaccination due today" value={dueToday} tone="amber" />
        <Stat label="Schedule completed" value={done} tone="green" />
      </div>
      {error && <Alert tone="red">{error}</Alert>}
      <Card title="Newborn vaccination schedule" icon="health" flush action={data && <span className="text-xs text-amber-700">{data.note}</span>}>
        {!items.length ? (
          <Empty>No newborns yet.</Empty>
        ) : (
          <Table head={['Baby reference', 'Date of birth', 'Sex', 'Birth facility', 'Next due', 'Vaccines', 'Full schedule']}>
            {items.map((n: any) => (
              <tr key={n.baby_ref} className="rise hover:bg-slate-50/60">
                <td className="td font-mono text-xs">{n.baby_ref}</td>
                <td className="td whitespace-nowrap">{date(n.date_of_birth)}</td>
                <td className="td">{n.sex === 'F' ? 'Female' : 'Male'}</td>
                <td className="td">{n.facility_name}</td>
                <td className="td">
                  {n.next ? <Pill tone={n.next.due === today ? 'amber' : 'blue'}>{n.next.due === today ? 'Today' : date(n.next.due)}</Pill> : <Pill tone="green">Completed</Pill>}
                </td>
                <td className="td max-w-xs whitespace-normal">{n.next?.vaccines.join(', ')}</td>
                <td className="td">
                  <details>
                    <summary className="cursor-pointer text-sm font-semibold text-accent">Show</summary>
                    <ul className="mt-2 space-y-1 text-xs text-slate-600">
                      {n.visits.map((v: any) => (
                        <li key={v.label}>
                          <strong>{v.label}</strong> ({date(v.due)}): {v.vaccines.join(', ')}
                        </li>
                      ))}
                    </ul>
                  </details>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}

export default function Health() {
  return (
    <StaffPortal
      base="/api/immunization"
      icon="health"
      agency="Immunization programme"
      title="Newborn vaccinations"
      subtitle="Every hospital birth appears here the same day, with its vaccination schedule already worked out."
      facts={['You see only newborns in your own province', 'No names or parents’ details are shared with Health']}
      accounts={[{ username: 'officer.health', label: 'Vaccination officer · Province one' }, { username: 'officer.health2', label: 'Vaccination officer · Province two' }]}
    >
      {() => <Schedule />}
    </StaffPortal>
  );
}
