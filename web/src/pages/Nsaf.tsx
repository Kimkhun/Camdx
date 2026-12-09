import { api, date } from '../lib/api.ts';
import { Alert, Button, Card, Empty, Pill, StaffPortal, Stat, Table, useAction, usePoll } from '../lib/ui.tsx';
import type { StaffSession, Tone } from '../lib/ui.tsx';

const PAYMENT: Record<string, [Tone, string]> = {
  flagged: ['amber', 'Awaiting registration'],
  ready_for_payment: ['blue', 'Ready for payment'],
  paid: ['green', 'Paid (demo)'],
  stopped: ['red', 'Stopped'],
};

function Queue({ session }: { session: StaffSession }) {
  const { data, error, refresh } = usePoll<any>(() => api('/api/nsaf/cases'), 2000);
  const action = useAction();
  const items: any[] = data?.items ?? [];
  return (
    <>
      <Alert title="NSAF sees only what is needed to confirm eligibility">
        No names, no address, no medical details, no poverty category — and only the last four digits of the mother's ID.
      </Alert>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Object.entries(PAYMENT).map(([key, [tone, label]]) => (
          <Stat key={key} label={label} tone={tone} value={items.filter((i) => i.payment_status === key).length} />
        ))}
      </div>
      {(error || action.error) && <Alert tone="red">{error || action.error}</Alert>}
      <Card title="Family Package queue — IDPoor-eligible babies only" icon="wallet" flush action={data && <span className="text-xs text-slate-500">{data.not_eligible_count} births not eligible — nothing about them is kept here</span>}>
        {!items.length ? (
          <Empty>No eligible babies yet.</Empty>
        ) : (
          <Table head={['Baby reference', 'Date of birth', 'Commune', "Mother's ID", 'Registration', 'Payment', 'Action']}>
            {items.map((c) => (
              <tr key={c.id} className="rise hover:bg-slate-50/60">
                <td className="td font-mono text-xs">{c.baby_ref}</td>
                <td className="td whitespace-nowrap">{date(c.date_of_birth)}</td>
                <td className="td">
                  {c.commune_name}
                  <div className="font-mono text-xs text-slate-400">{c.commune_code}</div>
                </td>
                <td className="td font-mono">{c.mother_id_masked}</td>
                <td className="td">{c.registration === 'registered' ? <Pill tone="green">Registered</Pill> : <Pill>Awaiting</Pill>}</td>
                <td className="td">
                  <Pill tone={PAYMENT[c.payment_status]?.[0]}>{PAYMENT[c.payment_status]?.[1] ?? c.payment_status}</Pill>
                </td>
                <td className="td">
                  {c.payment_status === 'ready_for_payment' ? (
                    <Button
                      icon="check"
                      busy={action.busy === c.id}
                      onClick={() => action.run(c.id, async () => {
                        await api(`/api/nsaf/cases/${c.id}/pay`, { csrf: session.csrf, method: 'POST' });
                        await refresh();
                      })}
                    >
                      Confirm and pay
                    </Button>
                  ) : c.payment_status === 'flagged' ? (
                    <span className="text-xs text-slate-400">Unlocks after registration</span>
                  ) : null}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <p className="text-sm text-slate-500">Design rule: payment waits for civil registration. It blocks fraud and gives families a reason to register.</p>
    </>
  );
}

export default function Nsaf() {
  return (
    <StaffPortal
      base="/api/nsaf"
      icon="wallet"
      agency="National Social Assistance Fund"
      title="Family Package benefits"
      subtitle="Eligible newborns appear automatically. Payment unlocks the moment the commune registers the birth."
      facts={['Eligibility is checked with IDPoor — you see yes or no, not the category', 'No names or addresses are stored here']}
      accounts={[{ username: 'officer.nsaf', label: 'Benefits officer · National queue' }]}
    >
      {(session) => <Queue session={session} />}
    </StaffPortal>
  );
}
