import { useCallback, useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { api } from '../lib/api.ts';
import { useI18n } from '../lib/i18n/index.tsx';
import type { TranslationKey } from '../lib/i18n/index.tsx';
import {
  Alert,
  Button,
  CopyButton,
  DocChecklist,
  Footer,
  Icon,
  Navbar,
  Pill,
  Prefilled,
  Qr,
  SandboxTag,
  cx,
  useAction,
  useDemo,
  usePoll,
  useScrollToTopOnChange,
} from '../lib/ui.tsx';
import type { ChecklistRow, IconName } from '../lib/ui.tsx';

const PACKAGE_TONE: Record<string, 'green' | 'amber' | 'gray' | 'red' | 'blue'> = {
  flagged: 'amber',
  ready_for_payment: 'blue',
  paid: 'green',
  not_eligible: 'gray',
  stopped: 'red',
  unknown: 'gray',
  unavailable: 'gray',
};

const PURPOSE_KEYS: Record<string, TranslationKey> = {
  CIVIL_REGISTRATION: 'parent.purposeCivil',
  FAMILY_PACKAGE_ELIGIBILITY: 'parent.purposeNsaf',
};

const AGENCY_KEYS: Record<string, TranslationKey> = {
  hospital: 'agency.hospital',
  'national-id': 'agency.nationalId',
  idpoor: 'agency.idpoor',
  nsaf: 'agency.nsaf',
};

const DEMO_PARENTS: [string, TranslationKey][] = [
  ['DOC-0184', 'parent.demo1'],
  ['DOC-1009', 'parent.demo2'],
  ['DOC-1014', 'parent.demo3'],
  ['DOC-1016', 'parent.demo4'],
  ['DOC-1023', 'parent.demo5'],
  ['DOC-1015', 'parent.demo6'],
];

function Section({
  title,
  icon,
  action,
  children,
}: {
  title: string;
  icon?: IconName;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-md border border-[#E2E8F0] bg-white p-5 shadow-xs">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-bold text-[#2D3748]">
          {icon && <Icon name={icon} className="h-4 w-4 shrink-0 text-primary-500" />}
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function SignIn({ onDone }: { onDone: (s: { display_name: string; csrf: string }) => void }) {
  const { t } = useI18n();
  const demo = useDemo();
  const [id, setId] = useState('');
  const [challenge, setChallenge] = useState<{ challenge_id: string; demo_otp?: string }>();
  const [otp, setOtp] = useState('');
  const { busy, error, run } = useAction();

  useEffect(() => {
    if (demo.demo) setId((v) => v || DEMO_PARENTS[0][0]);
  }, [demo.demo]);

  const start = (e: FormEvent) => {
    e.preventDefault();
    void run('start', async () => {
      const c = await api('/api/registry/parent/start', { body: { national_id: id } });
      setChallenge(c);
      if (c.demo_otp) setOtp(c.demo_otp);
    });
  };
  const verify = (e: FormEvent) => {
    e.preventDefault();
    void run('verify', async () =>
      onDone(await api('/api/registry/parent/verify', { body: { challenge_id: challenge!.challenge_id, otp } })),
    );
  };

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-[#E2E8F0] bg-white p-6 text-center shadow-xs">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-primary-50 text-primary-500">
          <Icon name="key" className="h-7 w-7" />
        </div>
        <h1 className="text-xl font-bold text-[#2D3748]">{t('parent.signIn')}</h1>
      </div>

      {!challenge ? (
        <form onSubmit={start} className="space-y-4 rounded-md border border-[#E2E8F0] bg-white p-5 shadow-xs">
          <label className="label">
            {t('parent.nationalId')} {demo.demo && id === DEMO_PARENTS[0][0] && <Prefilled />}
            <input
              className="field font-mono text-lg tracking-wider"
              autoComplete="off"
              required
              pattern="(\d{9,12}|DOC-\d{4,6})"
              value={id}
              onChange={(e) => setId(e.target.value.toUpperCase().replace(/[^\dDOC-]/g, '').slice(0, 12))}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            {DEMO_PARENTS.map(([value, labelKey]) => (
              <button
                key={value}
                type="button"
                onClick={() => setId(value)}
                className={cx(
                  'min-h-[36px] cursor-pointer rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                  id === value
                    ? 'border-primary-500 bg-primary-500 text-white'
                    : 'border-[#E2E8F0] bg-[#f8fafc] text-[#4A5568] hover:border-primary-500 hover:text-primary-500',
                )}
              >
                {t(labelKey)}
              </button>
            ))}
          </div>
          {error && <Alert tone="red">{error}</Alert>}
          <Button type="submit" icon="arrow" busy={busy === 'start'} className="w-full">
            {t('parent.continue')}
          </Button>
        </form>
      ) : (
        <form onSubmit={verify} className="space-y-4 rounded-md border border-[#E2E8F0] bg-white p-5 shadow-xs">
          {challenge.demo_otp && (
            <Alert tone="amber">
              {t('parent.demoCode')} <strong className="font-mono text-lg tracking-widest">{challenge.demo_otp}</strong>
            </Alert>
          )}
          <label className="label">
            {t('parent.code')}
            <input
              className="field text-center font-mono text-2xl tracking-[0.5em]"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              pattern="\d{6}"
              autoFocus
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
            />
          </label>
          {error && <Alert tone="red">{error}</Alert>}
          <Button type="submit" busy={busy === 'verify'} className="w-full">
            {t('parent.verify')}
          </Button>
          <Button variant="ghost" className="w-full" onClick={() => setChallenge(undefined)}>
            {t('parent.back')}
          </Button>
        </form>
      )}
    </div>
  );
}

/** Shrinks a phone photo to at most 1200 px on its long side and re-encodes it as JPEG, so it fits the upload limit. */
async function shrinkPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    const scale = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function UploadForm({ child, row, csrf, onChange }: { child: any; row: ChecklistRow; csrf: string; onChange: () => void }) {
  const { t } = useI18n();
  const [type, setType] = useState(row.accepted[0] ?? '');
  const [file, setFile] = useState<File | null>(null);
  const { busy, error, run, setError } = useAction();
  return (
    <form
      className="mt-2.5 space-y-2 border-t border-amber-200 pt-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!file) return;
        void run('upload', async () => {
          let image: string;
          try {
            image = await shrinkPhoto(file);
          } catch {
            setError(t('pd.badPhoto'));
            return;
          }
          await api(`/api/registry/parent/children/${child.id}/uploads`, { csrf, body: { category: row.category, document_type: type, image } });
          onChange();
        });
      }}
    >
      <label className="label text-xs">
        {t('pd.uploadType')}
        <select className="field" value={type} onChange={(e) => setType(e.target.value)}>
          {row.accepted.map((d) => (
            <option key={d} value={d}>
              {t(`doc.type.${d}` as TranslationKey)}
            </option>
          ))}
        </select>
      </label>
      <label className="label text-xs">
        {t('pd.choosePhoto')}
        <input
          className="field py-1.5"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          required
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </label>
      {error && <Alert tone="red">{error}</Alert>}
      <Button type="submit" icon="arrow" busy={busy === 'upload'} disabled={!file}>
        {t('pd.upload')}
      </Button>
    </form>
  );
}

function Documents({ child, csrf, onChange }: { child: any; csrf: string; onChange: () => void }) {
  const { t } = useI18n();
  const rows: ChecklistRow[] = child.checklist;
  const allDone = rows.every((r) => r.status === 'verified' || r.status === 'not_required');
  const anyMissing = rows.some((r) => r.status === 'missing');
  return (
    <Section title={t('pd.title')} icon="file">
      {allDone ? (
        <Alert tone="green">{t('pd.noneNeeded')}</Alert>
      ) : (
        <div className="space-y-3">
          {anyMissing && <p className="text-sm text-[#4A5568]">{t('pd.someMissing')}</p>}
          <DocChecklist
            rows={rows}
            extra={(row) => (
              <>
                {row.status === 'review' && <p className="mt-1 text-xs font-semibold text-sky-800">{t('pd.inReview')}</p>}
                {row.status === 'missing' && (row.category === 'paternity' || row.category === 'father_identity') && (
                  <p className="mt-1 text-xs text-[#596579]">{t('pd.paternityOptional')}</p>
                )}
                {row.status === 'missing' && <UploadForm child={child} row={row} csrf={csrf} onChange={onChange} />}
              </>
            )}
          />
        </div>
      )}
    </Section>
  );
}

function Child({ child, csrf, onChange }: { child: any; csrf: string; onChange: () => void }) {
  const { t, label, formatDate, formatDateTime } = useI18n();
  const pack = usePoll<any>(() => api(`/api/registry/parent/children/${child.id}/family-package`), 8000, [child.id, child.status]);
  const access = usePoll<any>(() => api(`/api/registry/parent/children/${child.id}/access-log`), 15000, [child.id, child.status]);
  const [name, setName] = useState('');
  const [all, setAll] = useState(false);
  const { busy, error, run } = useAction();
  const cert = child.certificate;
  const payment = pack.data?.payment_status as keyof typeof PACKAGE_TONE | undefined;
  const entries: any[] = access.data?.items ?? [];

  const paymentLabel = (status: string) => {
    const map: Record<string, TranslationKey> = {
      flagged: 'parent.flagged',
      ready_for_payment: 'parent.ready_for_payment',
      paid: 'parent.paid',
      not_eligible: 'parent.not_eligible',
      stopped: 'parent.stopped',
      unknown: 'parent.unknown',
      unavailable: 'parent.unavailable',
    };
    return map[status] ? t(map[status]) : status;
  };

  return (
    <div className="space-y-4">
      {cert && !cert.revoked && (
        <div className="rise flex items-center gap-3 rounded-md bg-emerald-700 p-4 text-white shadow-xs">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/20">
            <Icon name="check" className="h-5 w-5" strokeWidth={2.8} />
          </span>
          <p className="text-sm leading-snug">
            <strong>{child.baby_name}</strong> {t('parent.registeredAt')} <strong>{label(child.commune_name, child.commune_name_km)}</strong>.
          </p>
        </div>
      )}

      {cert ? (
        <section className="overflow-hidden rounded-md border border-[#E2E8F0] bg-white shadow-xs">
          <div className="flex items-center gap-3 bg-primary-500 px-5 py-4 text-white">
            <img src="/images/born-registered-mark.png" alt="" width={96} height={96} className="h-9 w-9 rounded bg-white p-1" />
            <div className="min-w-0">
              <p className="text-xs font-semibold tracking-wider text-primary-100 uppercase">
                {t('parent.certificate')} · {t('common.demoTag')}
              </p>
              <p className="truncate text-xl font-bold">{child.baby_name}</p>
            </div>
          </div>
          <div className="flex flex-col items-center gap-4 p-5">
            {cert.revoked && <Alert tone="red">{t('parent.revoked')}</Alert>}
            <div className={cx('rounded-md border border-[#E2E8F0] bg-white p-2.5', cert.revoked && 'opacity-20')}>
              <Qr value={cert.qr} size={200} />
            </div>
            <p className="font-mono text-sm tracking-wide text-[#596579]">{cert.number}</p>
            <dl className="grid w-full grid-cols-1 gap-x-4 gap-y-3 border-t border-[#E2E8F0] pt-4 text-sm sm:grid-cols-2">
              {[
                [t('parent.born'), formatDate(child.date_of_birth)],
                [t('parent.issued'), formatDate(cert.issued_on)],
                [t('parent.mother'), child.mother_name],
                [t('parent.father'), child.father_name ?? '—'],
                ...(child.uic ? [[t('rec.uic'), child.uic]] : []),
                ...(child.child_nationality ? [[t('rec.childNationality'), t(`rec.nat.${child.child_nationality}` as TranslationKey)]] : []),
              ].map(([k, v]) => (
                <div key={k} className="min-w-0">
                  <dt className="text-xs font-semibold text-[#596579] uppercase">{k}</dt>
                  <dd className="mt-0.5 break-words font-bold text-[#2D3748]">{v}</dd>
                </div>
              ))}
            </dl>
            <CopyButton value={cert.qr}>{t('parent.copy')}</CopyButton>
          </div>
        </section>
      ) : (
        <Section title={child.baby_name ?? t('parent.unnamed')} icon="baby">
          <p className="text-sm text-[#4A5568]">
            {t('parent.born')} {formatDate(child.date_of_birth)} · {label(child.facility_name)}
          </p>
          <div className="mt-3">
            {child.status === 'waiting_for_name' ? (
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run('name', async () => {
                    await api(`/api/registry/parent/children/${child.id}/name`, { csrf, body: { name } });
                    onChange();
                  });
                }}
              >
                <Alert tone="amber">{t('parent.needName')}</Alert>
                <label className="label">
                  {t('parent.babyName')}
                  <input className="field" required minLength={2} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
                </label>
                {error && <Alert tone="red">{error}</Alert>}
                <Button type="submit" busy={busy === 'name'} className="w-full">
                  {t('parent.confirmName')}
                </Button>
              </form>
            ) : child.status === 'needs_documents' ? (
              <Alert tone="amber">{t('parent.needsDocs')}</Alert>
            ) : (
              <Pill tone="blue">
                <Icon name="clock" className="h-3.5 w-3.5" />
                {t('parent.waiting')}
              </Pill>
            )}
          </div>
          {child.tracking_number && (
            <p className="mt-3 text-xs text-[#596579]">
              {t('pd.tracking')}: <span className="font-mono font-semibold text-[#2D3748]">{child.tracking_number}</span>
            </p>
          )}
        </Section>
      )}

      {!cert && child.checklist && <Documents child={child} csrf={csrf} onChange={onChange} />}

      <Section title={t('parent.package')} icon="wallet">
        {/* Step by step: IDPoor and NSAF hear about the baby only after the commune registers the birth. */}
        {!cert ? (
          <p className="text-sm text-[#4A5568]">{t('parent.benefitsAfterRegistration')}</p>
        ) : (
          <Pill tone={payment ? PACKAGE_TONE[payment] : 'gray'}>
            {payment ? paymentLabel(payment) : '…'}
          </Pill>
        )}
        {/* IDPoor: added automatically to the household's card once the birth is registered (when the family is IDPoor). */}
        {pack.data?.idpoor?.added && (
          <p className="mt-3 flex flex-wrap items-center gap-1.5 text-sm text-[#2D3748]">
            <Icon name="check" className="h-4 w-4 text-emerald-700" />
            {pack.data.idpoor.card_valid_until
              ? t('parent.idpoorAddedUntil', { date: formatDate(pack.data.idpoor.card_valid_until) })
              : t('parent.idpoorAdded')}
            {pack.data.idpoor.data_source === 'sandbox' && <SandboxTag />}
          </p>
        )}
      </Section>

      <Section
        title={t('parent.viewed')}
        icon="eye"
        action={
          <button
            type="button"
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 text-xs font-semibold text-primary-600 hover:underline"
            onClick={() => void access.refresh()}
          >
            <Icon name="refresh" className="h-3.5 w-3.5" /> {t('parent.refresh')}
          </button>
        }
      >
        <ol className="relative ml-2 border-l border-[#E2E8F0]">
          {(all ? entries : entries.slice(0, 5)).map((e, i) => (
            <li key={`${e.accessed_at}-${i}`} className="rise mb-3.5 ml-4">
              <span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border-2 border-white bg-primary-500" />
              <p className="text-sm font-bold text-[#2D3748]">{label(e.actor)}</p>
              <p className="text-sm text-[#4A5568]">{label(e.action)}</p>
              <p className="text-xs font-medium text-[#596579]">
                {formatDateTime(e.accessed_at)} · {PURPOSE_KEYS[e.purpose] ? t(PURPOSE_KEYS[e.purpose]) : label(e.purpose)}
              </p>
            </li>
          ))}
        </ol>
        {entries.length > 5 && (
          <button
            type="button"
            className="cursor-pointer text-xs font-semibold text-primary-600 hover:underline"
            onClick={() => setAll(!all)}
          >
            {all ? t('parent.showLess') : t('parent.showAll', { count: entries.length })}
          </button>
        )}
        {access.data?.unavailable?.length > 0 && (
          <p className="mt-2 text-xs text-amber-800">{t('parent.couldNotReach', { list: access.data.unavailable.map((agency: string) => AGENCY_KEYS[agency] ? t(AGENCY_KEYS[agency]) : agency).join(', ') })}</p>
        )}
      </Section>
    </div>
  );
}

function ChildrenView({ csrf }: { csrf: string }) {
  const { t } = useI18n();
  const { data, error, refresh } = usePoll<any>(() => api('/api/registry/parent/children'), 2500);
  const [selected, setSelected] = useState('');
  const items: any[] = data?.items ?? [];
  const child = items.find((c) => c.id === selected) ?? items[0];

  if (error) return <Alert tone="red">{error}</Alert>;
  if (!data) return null;
  if (!child) {
    return (
      <Section title={t('parent.certificate')} icon="file">
        <p className="text-sm text-[#596579]">{t('parent.none')}</p>
      </Section>
    );
  }

  return (
    <>
      {items.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {items.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelected(c.id)}
              className={cx(
                'min-h-[40px] cursor-pointer rounded-full px-4 py-1.5 text-sm font-semibold whitespace-nowrap transition',
                c.id === child.id
                  ? 'bg-primary-500 text-white'
                  : 'border border-[#E2E8F0] bg-white text-[#2D3748] hover:border-primary-500',
              )}
            >
              {c.baby_name ?? t('parent.unnamed')}
            </button>
          ))}
        </div>
      )}
      <Child key={child.id} child={child} csrf={csrf} onChange={refresh} />
    </>
  );
}

export default function Parent() {
  const { t } = useI18n();
  const [session, setSession] = useState<{ display_name: string; csrf: string } | null>();
  const load = useCallback(() => api('/api/registry/parent/me').then(setSession, () => setSession(null)), []);

  useEffect(() => {
    document.title = t('parent.pageTitle');
  }, [t]);

  useScrollToTopOnChange(Boolean(session), (wasSignedIn, isSignedIn) => !wasSignedIn && isSignedIn);

  useEffect(() => {
    void load();
    const out = () => setSession(null);
    window.addEventListener('br:signed-out', out);
    return () => window.removeEventListener('br:signed-out', out);
  }, [load]);

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <Navbar
        rightSlot={
          session ? (
            <Button
              variant="secondary"
              icon="logout"
              aria-label={t('parent.signOut')}
              title={t('parent.signOut')}
              className="!px-3 text-sm"
              onClick={() =>
                void api('/api/registry/parent/logout', { csrf: session.csrf, method: 'POST' }).finally(() =>
                  setSession(null),
                )
              }
            >
              <span className="hidden sm:inline">{t('parent.signOut')}</span>
            </Button>
          ) : undefined
        }
      />

      <main className="mx-auto w-full max-w-[480px] flex-1 space-y-4 px-4 py-6">
        {session === null && <SignIn onDone={setSession} />}
        {session && (
          <>
            <div className="flex items-center gap-3 rounded-md border border-[#E2E8F0] bg-white p-4 shadow-xs">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-50 text-primary-500">
                <Icon name="user" />
              </span>
              <p className="text-sm text-[#596579]">
                {t('parent.hello')},<br />
                <strong className="text-base text-[#2D3748]">{session.display_name}</strong>
              </p>
            </div>
            <ChildrenView csrf={session.csrf} />
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
