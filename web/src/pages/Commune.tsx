import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { api, date, dateTime } from '../lib/api.ts';
import { Alert, Button, Card, CopyButton, Empty, Icon, Pill, Qr, StaffPortal, Stat, Tabs, cx, useAction, usePoll } from '../lib/ui.tsx';
import type { StaffSession, Tone } from '../lib/ui.tsx';

const STATUS: Record<string, [Tone, string]> = {
  new: ['blue', 'New'],
  needs_documents: ['amber', 'Needs documents'],
  waiting_for_name: ['gray', 'Waiting for name'],
  registered: ['green', 'Registered'],
};

const REASONS = {
  documents: ['Proof of residence in this commune', 'Copy of the marriage certificate', "Copy of the mother's ID card"],
  revoke: ['Issued in error — wrong date of birth', 'Duplicate of an existing record'],
};

const Status = ({ value, revoked }: { value: string; revoked?: boolean }) =>
  revoked ? <Pill tone="red">Revoked</Pill> : <Pill tone={STATUS[value]?.[0]}>{STATUS[value]?.[1] ?? value}</Pill>;

/** Calendar date in Cambodia, as YYYY-MM-DD for a date input. */
const khDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Phnom_Penh' });

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="grid grid-cols-[10rem_1fr] gap-3 px-1 py-2 text-sm">
    <dt className="text-slate-500">{label}</dt>
    <dd className="font-medium text-slate-900">{children}</dd>
  </div>
);

function Check({ ok, warn, children }: { ok: boolean; warn?: boolean; children: ReactNode }) {
  return (
    <li className="flex items-center gap-2 text-sm">
      <span className={cx('flex h-5 w-5 items-center justify-center rounded-full text-white', ok ? 'bg-emerald-600' : warn ? 'bg-amber-500' : 'bg-red-600')}>
        <Icon name={ok ? 'check' : warn ? 'info' : 'x'} className="h-3 w-3" strokeWidth={3} />
      </span>
      {children}
    </li>
  );
}

function Detail({ id, session, onChange }: { id: string; session: StaffSession; onChange: () => void }) {
  const { data: r, error: loadError, refresh } = usePoll<any>(() => api(`/api/registry/records/${id}`), 2000, [id]);
  const [reason, setReason] = useState('');
  const [mode, setMode] = useState<'' | 'documents' | 'revoke'>('');
  const [documents, setDocuments] = useState(false);
  const [manual, setManual] = useState(false);
  const [fix, setFix] = useState<null | { baby_name: string; baby_sex: string; date_of_birth: string; reason: string }>(null);
  const { busy, error, run, setError } = useAction();

  useEffect(() => {
    setReason('');
    setMode('');
    setFix(null);
    setDocuments(false);
    setManual(false);
    setError('');
  }, [id, setError]);

  if (loadError) return <Alert tone="red">{loadError}</Alert>;
  if (!r || r.id !== id) return <Card><Empty>Loading…</Empty></Card>;

  const post = (name: string, path: string, body: object = {}) =>
    run(name, async () => {
      await api(`/api/registry/records/${id}/${path}`, { csrf: session.csrf, body });
      setMode('');
      setReason('');
      await refresh();
      onChange();
    });

  const open = (m: 'documents' | 'revoke') => {
    setMode(mode === m ? '' : m);
    setReason(REASONS[m][0]);
  };

  const blocked = !r.baby_name || (r.status === 'needs_documents' && !documents) || (!r.mother_id_verified && !manual);

  return (
    <Card title={<span>Birth record <span className="font-mono font-normal text-slate-500">{r.baby_ref}</span></span>} icon="file" action={<Status value={r.status} revoked={!!r.revoked_at} />}>
      <ul className="mb-4 grid gap-2 rounded-md bg-slate-50 p-3 ring-1 ring-slate-200 sm:grid-cols-2">
        <Check ok={r.mother_id_verified}>{r.mother_id_verified ? 'Mother ID verified by national ID service' : 'Mother ID not verified — check by hand'}</Check>
        <Check ok>Birth confirmed by the hospital</Check>
        <Check ok={r.has_marriage_certificate} warn>{r.has_marriage_certificate ? 'Marriage certificate on file' : 'No marriage certificate on file'}</Check>
        <Check ok={!!r.baby_name} warn>{r.baby_name ? 'Baby has a name' : 'Waiting for the parents to name the baby'}</Check>
      </ul>
      {r.status_reason && r.status !== 'registered' && (
        <div className="mb-4">
          <Alert tone="amber" title="Waiting for documents">{r.status_reason}</Alert>
        </div>
      )}

      <p className="eyebrow mb-1 flex items-center gap-1.5 text-slate-400">
        <Icon name="hospital" className="h-3.5 w-3.5" /> Prefilled by the hospital — nothing to retype
      </p>
      <dl className="divide-y divide-slate-100 border-y border-slate-100">
        <Row label="Baby's name">{r.baby_name ?? <span className="font-normal text-slate-400">Not named yet</span>}</Row>
        <Row label="Sex">{r.baby_sex === 'F' ? 'Female' : 'Male'}</Row>
        <Row label="Date of birth">{dateTime(r.born_at)} · {r.weight_grams} g</Row>
        <Row label="Place of birth">{r.facility_name}</Row>
        <Row label="Mother">{r.mother_name}{r.mother_dob && <span className="font-normal text-slate-500"> · born {r.mother_dob}</span>}</Row>
        <Row label="Mother's national ID"><span className="font-mono tracking-wider">{r.mother_national_id}</span></Row>
        <Row label="Father">{r.father_name ?? <span className="font-normal text-slate-400">Not given</span>}</Row>
        <Row label="Home address">{r.mother_address}</Row>
        <Row label="Commune code"><span className="font-mono">{r.commune_code}</span></Row>
      </dl>

      {r.status !== 'registered' && (
        <div className="mt-5 space-y-3">
          {r.status === 'needs_documents' && (
            <label className="flex items-center gap-2.5 rounded-md border border-slate-200 px-3 py-2.5 text-sm">
              <input type="checkbox" className="h-4 w-4 accent-[var(--color-accent)]" checked={documents} onChange={(e) => setDocuments(e.target.checked)} /> I received and checked the missing documents
            </label>
          )}
          {!r.mother_id_verified && (
            <label className="flex items-center gap-2.5 rounded-md border border-slate-200 px-3 py-2.5 text-sm">
              <input type="checkbox" className="h-4 w-4 accent-[var(--color-accent)]" checked={manual} onChange={(e) => setManual(e.target.checked)} /> I checked the mother's identity by hand
            </label>
          )}
          {!r.baby_name && <p className="text-sm text-slate-500">Approval unlocks when the parents add the name in their portal.</p>}
          <div className="flex flex-wrap gap-2">
            <Button variant="success" icon="check" className="px-5 py-2.5" busy={busy === 'approve'} disabled={blocked} onClick={() => post('approve', 'approve', { documents_confirmed: documents || undefined, manual_id_check_confirmed: manual || undefined })}>
              Approve and issue certificate
            </Button>
            <Button variant="secondary" icon="file" onClick={() => open('documents')}>
              Request documents
            </Button>
          </div>
        </div>
      )}

      {r.status === 'registered' && (
        <div className="rise pattern-light mt-5 rounded-lg border-2 border-double border-gold/70 bg-white p-5">
          <div className="flex items-center justify-between border-b border-gold/40 pb-2">
            <p className="eyebrow text-navy">Birth certificate · mock</p>
            <p className="font-mono text-xs text-slate-500">{r.certificate_number}</p>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-5">
            <div className={cx('rounded-md bg-white p-2 ring-1 ring-slate-200', r.revoked_at && 'opacity-30')}>
              <Qr value={r.qr_payload} size={140} />
            </div>
            <div className="min-w-48 flex-1 text-sm">
              <p className="text-xl font-bold text-navy">{r.baby_name}</p>
              <p className="text-slate-600">Born {date(r.born_at)} · {r.facility_name}</p>
              <p className="mt-1 text-slate-600">Issued {date(r.registered_at)} by {r.commune_name}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <CopyButton value={r.qr_payload} />
                {!r.revoked_at && (
                  <Button variant="danger" onClick={() => open('revoke')}>
                    Revoke
                  </Button>
                )}
              </div>
            </div>
          </div>
          {r.revoked_at && (
            <div className="mt-3 space-y-3">
              <Alert tone="red" title="Revoked">{r.revoke_reason}</Alert>
              {!fix ? (
                <Button icon="file" onClick={() => setFix({ baby_name: r.baby_name ?? '', baby_sex: r.baby_sex, date_of_birth: khDay(r.born_at), reason: 'Date of birth corrected from the hospital record' })}>
                  Correct the record and issue a new certificate
                </Button>
              ) : (
                <div className="rise rounded-md border border-slate-200 bg-slate-50 p-4">
                  <p className="mb-3 text-sm text-slate-600">The old number stops verifying. The family sees the new certificate in their portal straight away.</p>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="label sm:col-span-3">
                      Baby's name
                      <input className="field" value={fix.baby_name} maxLength={60} onChange={(e) => setFix({ ...fix, baby_name: e.target.value })} />
                    </label>
                    <label className="label">
                      Sex
                      <select className="field" value={fix.baby_sex} onChange={(e) => setFix({ ...fix, baby_sex: e.target.value })}>
                        <option value="F">Female</option>
                        <option value="M">Male</option>
                      </select>
                    </label>
                    <label className="label sm:col-span-2">
                      Date of birth
                      <input type="date" className="field" value={fix.date_of_birth} onChange={(e) => setFix({ ...fix, date_of_birth: e.target.value })} />
                    </label>
                    <label className="label sm:col-span-3">
                      What was corrected and why
                      <input className="field" value={fix.reason} maxLength={200} onChange={(e) => setFix({ ...fix, reason: e.target.value })} />
                    </label>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <Button variant="success" icon="check" busy={busy === 'reissue'} disabled={fix.baby_name.trim().length < 2 || fix.reason.trim().length < 3 || !fix.date_of_birth} onClick={() => post('reissue', 'reissue', fix).then((ok) => ok && setFix(null))}>
                      Issue corrected certificate
                    </Button>
                    <Button variant="ghost" onClick={() => setFix(null)}>Cancel</Button>
                  </div>
                </div>
              )}
            </div>
          )}
          {r.replaced_certificates?.length > 0 && (
            <ul className="mt-3 space-y-1 text-xs text-slate-500">
              {r.replaced_certificates.map((c: any) => (
                <li key={c.certificate_number}>
                  Replaces <span className="font-mono line-through">{c.certificate_number}</span> — {c.correction_reason}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 border-t border-slate-100 pt-3 text-xs">
            {r.nsaf_notified ? (
              <span className="inline-flex items-center gap-1 text-emerald-700"><Icon name="check" className="h-3.5 w-3.5" strokeWidth={2.6} /> NSAF told the birth is registered — the Family Package can now be paid</span>
            ) : (
              <span className="text-red-700">
                NSAF has not been told yet.{' '}
                <button type="button" className="font-semibold underline" onClick={() => post('retry', 'retry-nsaf')}>
                  Retry
                </button>
              </span>
            )}
          </p>
        </div>
      )}

      {mode && (
        <div className="rise mt-4 rounded-md border border-slate-200 bg-slate-50 p-4">
          <label className="label">
            {mode === 'revoke' ? 'Why is this certificate revoked?' : 'Which documents are missing?'}
            <input className="field" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
          </label>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {REASONS[mode].map((s) => (
              <button key={s} type="button" onClick={() => setReason(s)} className={cx('rounded-full border px-2.5 py-1 text-xs', reason === s ? 'border-accent bg-accent-soft text-accent-dark' : 'border-slate-300 bg-white text-slate-600 hover:border-accent')}>
                {s}
              </button>
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            <Button variant={mode === 'revoke' ? 'danger' : 'primary'} disabled={reason.trim().length < 3} busy={busy === mode} onClick={() => post(mode, mode === 'revoke' ? 'revoke' : 'needs-documents', { reason })}>
              {mode === 'revoke' ? 'Confirm revocation' : 'Send request to the family'}
            </Button>
            <Button variant="ghost" onClick={() => setMode('')}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      {error && (
        <div className="mt-3">
          <Alert tone="red">{error}</Alert>
        </div>
      )}
    </Card>
  );
}

function Births({ session }: { session: StaffSession }) {
  const { data, error, refresh } = usePoll<any>(() => api('/api/registry/records'), 2000);
  const [selected, setSelected] = useState('');
  const [filter, setFilter] = useState('all');
  const items: any[] = data?.items ?? [];
  const count = (s: string) => items.filter((i) => i.status === s).length;
  const shown = items.filter((i) => filter === 'all' || i.status === filter);

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Stat label="All records" value={items.length} tone="gray" active={filter === 'all'} onClick={() => setFilter('all')} />
        {Object.entries(STATUS).map(([k, [tone, label]]) => (
          <Stat key={k} label={label} value={count(k)} tone={tone} active={filter === k} onClick={() => setFilter(k)} />
        ))}
      </div>
      {error && <Alert tone="red">{error}</Alert>}
      <div className="grid items-start gap-5 lg:grid-cols-[2fr_3fr]">
        <Card title="Inbox — your commune only" icon="commune" flush>
          {!shown.length ? (
            <Empty>Nothing here.</Empty>
          ) : (
            <ul className="max-h-[72vh] divide-y divide-slate-100 overflow-auto">
              {shown.map((i) => (
                <li key={i.id}>
                  <button type="button" onClick={() => setSelected(i.id)} className={cx('rise flex w-full items-start justify-between gap-3 border-l-4 px-4 py-3 text-left transition hover:bg-slate-50', selected === i.id ? 'border-l-accent bg-accent-soft hover:bg-accent-soft' : 'border-l-transparent')}>
                    <span>
                      <span className="block text-sm font-semibold">{i.baby_name ?? <span className="text-slate-500">No name yet</span>}</span>
                      <span className="block text-xs text-slate-500">
                        Born {dateTime(i.born_at)} · {i.facility_name}
                      </span>
                      <span className="block font-mono text-[11px] text-slate-400">{i.baby_ref}</span>
                    </span>
                    <span className="flex flex-col items-end gap-1">
                      <Status value={i.status} revoked={!!i.revoked_at} />
                      {!i.mother_id_verified && <Pill tone="red">Check ID</Pill>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {selected ? <Detail id={selected} session={session} onChange={refresh} /> : <Card><Empty icon="arrow">Select a record from the inbox to review it.</Empty></Card>}
      </div>
    </>
  );
}

function Deaths({ session }: { session: StaffSession }) {
  const { data, refresh } = usePoll<any>(() => api('/api/registry/deaths'), 2000);
  const { busy, error, run } = useAction();
  const [message, setMessage] = useState('');
  return (
    <Card title="Death notifications — your commune only" icon="file" flush>
      {(message || error) && (
        <div className="space-y-2 p-4 pb-0">
          {message && <Alert tone="green">{message}</Alert>}
          {error && <Alert tone="red">{error}</Alert>}
        </div>
      )}
      {!data?.items.length ? (
        <Empty>No death notifications.</Empty>
      ) : (
        <ul className="divide-y divide-slate-100">
          {data.items.map((d: any) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm">
              <span>
                <strong>{d.deceased_name}</strong> <span className="ml-1 font-mono text-slate-500">{d.id_masked}</span>
                <span className="block text-xs text-slate-500">Died {date(d.died_on)} · reported by {d.facility_name}</span>
              </span>
              {d.status === 'registered' && d.nsaf_notified && d.idpoor_notified ? (
                <Pill tone="green">Registered · agencies told</Pill>
              ) : (
                <Button
                  icon="check"
                  busy={busy === d.id}
                  onClick={() => run(d.id, async () => {
                    const r = await api(`/api/registry/deaths/${d.id}/approve`, { csrf: session.csrf, body: {} });
                    setMessage(`Death registered. NSAF payments stopped: ${r.payments_stopped}. IDPoor updated: ${r.idpoor_notified ? 'yes' : 'not yet'}.`);
                    await refresh();
                  })}
                >
                  {d.status === 'registered' ? 'Send again' : 'Approve death registration'}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Workspace({ session }: { session: StaffSession }) {
  const [tab, setTab] = useState<'births' | 'deaths'>('births');
  return (
    <>
      <Tabs value={tab} onChange={setTab} options={[['births', 'Birth registration'], ['deaths', 'Death registration']]} />
      {tab === 'births' ? <Births session={session} /> : <Deaths session={session} />}
    </>
  );
}

export default function Commune() {
  return (
    <StaffPortal
      base="/api/registry/staff"
      icon="commune"
      agency="Civil registry · commune office"
      title="Civil registration"
      subtitle="Births arrive already filled in by the hospital. Check, approve, and the certificate is issued and signed."
      facts={['You see only births in your own commune', 'Certificates are signed so anyone can verify them']}
      accounts={[{ username: 'registrar.a', label: 'Registrar · Commune A' }, { username: 'registrar.b', label: 'Registrar · Commune B' }, { username: 'registrar.c', label: 'Registrar · Commune C' }]}
    >
      {(session) => <Workspace session={session} />}
    </StaffPortal>
  );
}
