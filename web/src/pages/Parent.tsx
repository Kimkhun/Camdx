import { useCallback, useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.ts';
import { useI18n } from '../lib/i18n/index.tsx';
import type { TranslationKey } from '../lib/i18n/index.tsx';
import {
  Alert,
  BirthCertificateCard,
  Button,
  CopyButton,
  DataSourceBadge,
  DocChecklist,
  Empty,
  Footer,
  Icon,
  Navbar,
  Pill,
  Qr,
  SandboxTag,
  SegmentedControl,
  Select,
  cx,
  useAction,
  useDemo,
  usePoll,
  useScrollToTopOnChange,
} from '../lib/ui.tsx';
import type { ChecklistRow, IconName } from '../lib/ui.tsx';
import { BirthReviewDetails } from '../lib/ui/birth-review.tsx';

type ParentTab = 'certificates' | 'access';

type ParentSession = {
  display_name: string;
  display_name_kh?: string | null;
  national_id?: string;
  csrf: string;
};

type DemoAccount = {
  person_id: string;
  national_id: string;
  full_name: string;
  full_name_kh: string | null;
  role: 'mother' | 'father';
  married: boolean;
  idpoor: string;
  document_status: string;
  scenario: string;
  data_source: 'sandbox' | 'local';
};

const PURPOSE_KEYS: Record<string, TranslationKey> = {
  CIVIL_REGISTRATION: 'parent.purposeCivil',
  FAMILY_PACKAGE_ELIGIBILITY: 'parent.purposeNsaf',
  HOUSEHOLD_UPDATE: 'parent.purposeHousehold',
  PARENT_SIGN_IN: 'parent.purposeSignIn',
  PARENT_SELF_SERVICE: 'parent.purposeSelfService',
};

const AGENCY_KEYS: Record<string, TranslationKey> = {
  hospital: 'agency.hospital',
  'national-id': 'agency.nationalId',
  idpoor: 'agency.idpoor',
  nsaf: 'agency.nsaf',
};

const ACTOR_STYLE: { match: RegExp; icon: IconName; tone: string }[] = [
  { match: /Hospital/i, icon: 'hospital', tone: 'bg-sky-50 text-sky-700 ring-sky-200' },
  { match: /Registrar|Civil Registry/i, icon: 'commune', tone: 'bg-indigo-50 text-indigo-700 ring-indigo-200' },
  { match: /National ID/i, icon: 'shield', tone: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  { match: /IDPoor/i, icon: 'user', tone: 'bg-amber-50 text-amber-800 ring-amber-200' },
  { match: /NSAF/i, icon: 'wallet', tone: 'bg-purple-50 text-purple-700 ring-purple-200' },
];

function actorVisual(actor: string): { icon: IconName; tone: string } {
  return ACTOR_STYLE.find((s) => s.match.test(actor)) ?? { icon: 'eye', tone: 'bg-slate-100 text-slate-700 ring-slate-200' };
}

function Section({
  title,
  icon,
  action,
  children,
  className,
}: {
  title: string;
  icon?: IconName;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cx('rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-2xs', className)}>
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-bold text-[#1D1D1F]">
          {icon && <Icon name={icon} className="h-[18px] w-[18px] shrink-0 text-primary-500" />}
          <span>{title}</span>
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function ChildPills({
  items,
  selectedId,
  onSelect,
  allowAll = false,
}: {
  items: any[];
  selectedId: string;
  onSelect: (id: string) => void;
  allowAll?: boolean;
}) {
  const { t, formatDate } = useI18n();
  if (items.length <= 1) return null;
  const certCount = items.filter((c) => c.certificate).length;
  return (
    <div className="rounded-2xl border border-[#E2E8F0] bg-white p-3.5 shadow-2xs">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 px-1">
        <span className="text-xs font-bold tracking-wide text-[#525B6B] uppercase">
          {t('parent.childrenCount', { count: items.length })}
        </span>
        {allowAll && certCount > 1 && (
          <span className="text-xs font-medium text-emerald-700">
            {t('parent.certsAvailableCount', { count: certCount })}
          </span>
        )}
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {allowAll && (
          <button
            type="button"
            onClick={() => onSelect('__all__')}
            className={cx(
              'flex min-h-[44px] shrink-0 cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold whitespace-nowrap transition',
              selectedId === '__all__'
                ? 'border-primary-500 bg-primary-500 text-white shadow-2xs'
                : 'border-[#E2E8F0] bg-[#FAFBFD] text-[#1D1D1F] hover:border-primary-500',
            )}
          >
            <Icon name="file" className="h-4 w-4 shrink-0" />
            <span>{t('parent.viewAllCerts', { count: items.length })}</span>
          </button>
        )}
        {items.map((c) => {
          const active = c.id === selectedId;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelect(c.id)}
              className={cx(
                'flex min-h-[44px] shrink-0 cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2 text-left transition',
                active
                  ? 'border-primary-500 bg-primary-500 text-white shadow-2xs'
                  : 'border-[#E2E8F0] bg-[#FAFBFD] text-[#1D1D1F] hover:border-primary-500',
              )}
            >
              <Icon name="baby" className={cx('h-4 w-4 shrink-0', active ? 'text-white' : 'text-primary-500')} />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">
                  {c.baby_name_kh ? `${c.baby_name_kh} · ` : ''}{c.baby_name ?? t('parent.unnamed')}
                </span>
                <span className={cx('block text-[11px]', active ? 'text-primary-100' : 'text-[#525B6B]')}>
                  {formatDate(c.date_of_birth)} · {c.certificate ? c.certificate.number : t('parent.pendingBadge')}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SignIn({ onDone }: { onDone: (s: ParentSession) => void }) {
  const { t } = useI18n();
  const demo = useDemo();
  const [qrChallenge, setQrChallenge] = useState<{ challenge_id: string; qr_payload: string; expires_at: string }>();
  const [demoAccounts, setDemoAccounts] = useState<{
    data_source: 'sandbox' | 'local';
    offline: boolean;
    items: DemoAccount[];
    local_workflows: { national_id: string; full_name: string; full_name_kh: string; scenario: string }[];
  }>();
  const [approvedId, setApprovedId] = useState<string | null>(null);
  const [id, setId] = useState('');
  const [otpChallenge, setOtpChallenge] = useState<{ challenge_id: string; demo_otp?: string }>();
  const [otp, setOtp] = useState('');
  const { busy, error, run } = useAction();

  const startQr = useCallback(() => {
    void run('qr', async () => {
      setQrChallenge(await api('/api/registry/parent/camdigikey/start', { body: {} }));
    });
  }, [run]);

  useEffect(() => {
    startQr();
  }, [startQr]);

  useEffect(() => {
    if (!demo.demo) return;
    api('/api/registry/parent/demo-accounts')
      .then(setDemoAccounts)
      .catch(() => {});
  }, [demo.demo]);

  const approveWithDemo = (nationalId: string) => {
    if (!qrChallenge) return;
    void run(`cdk-${nationalId}`, async () => {
      setApprovedId(nationalId);
      await new Promise((r) => setTimeout(r, 320));
      const res = await api<ParentSession>('/api/registry/parent/camdigikey/approve', {
        body: { challenge_id: qrChallenge.challenge_id, national_id: nationalId },
      });
      onDone(res);
    }).catch(() => setApprovedId(null));
  };

  const startOtp = (e: FormEvent) => {
    e.preventDefault();
    void run('start', async () => {
      const c = await api('/api/registry/parent/start', { body: { national_id: id } });
      setOtpChallenge(c);
      if (c.demo_otp) setOtp(c.demo_otp);
    });
  };
  const verifyOtp = (e: FormEvent) => {
    e.preventDefault();
    void run('verify', async () =>
      onDone(await api('/api/registry/parent/verify', { body: { challenge_id: otpChallenge!.challenge_id, otp } })),
    );
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-2">
      <header className="text-center">
        <div className="mx-auto mb-3 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-500 text-white shadow-sm">
          <Icon name="key" className="h-7 w-7" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1D1D1F] sm:text-3xl">{t('parent.signIn')}</h1>
        <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-[#525B6B]">{t('parent.cdkSubtitle')}</p>
      </header>

      <div className={cx('grid gap-5', demo.demo && demoAccounts ? 'md:grid-cols-2' : 'mx-auto max-w-md')}>
        {/* Left: CamDigiKey QR Code Card */}
        <section className="flex flex-col items-center rounded-2xl border border-[#E2E8F0] bg-white p-6 text-center shadow-2xs">
          <div className="flex w-full items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-50 px-3 py-1 text-xs font-bold text-primary-700">
              <Icon name="shield" className="h-3.5 w-3.5" />
              CamDigiKey
            </span>
            <span className="text-xs font-medium text-[#525B6B]">{t('parent.cdkExpires')}</span>
          </div>

          <h2 className="mt-4 text-lg font-bold text-[#1D1D1F]">{t('parent.cdkScanTitle')}</h2>

          <div className="relative mt-4 rounded-2xl border-2 border-primary-200 bg-white p-4 shadow-xs">
            <span aria-hidden="true" className="absolute top-2 left-2 h-4 w-4 rounded-tl border-t-2 border-l-2 border-primary-500" />
            <span aria-hidden="true" className="absolute top-2 right-2 h-4 w-4 rounded-tr border-t-2 border-r-2 border-primary-500" />
            <span aria-hidden="true" className="absolute bottom-2 left-2 h-4 w-4 rounded-bl border-b-2 border-l-2 border-primary-500" />
            <span aria-hidden="true" className="absolute right-2 bottom-2 h-4 w-4 rounded-br border-r-2 border-b-2 border-primary-500" />
            {qrChallenge ? (
              <div className={cx('transition-opacity duration-200', approvedId && 'opacity-25')}>
                <Qr value={qrChallenge.qr_payload} size={184} />
              </div>
            ) : (
              <div className="flex h-[184px] w-[184px] items-center justify-center rounded bg-[#F5F6F8] text-xs text-[#525B6B]">
                {t('common.loading')}
              </div>
            )}
            {approvedId && (
              <div className="absolute inset-0 flex flex-col items-center justify-center rounded-2xl bg-emerald-50/90 p-3 text-emerald-800">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-600 text-white">
                  <Icon name="check" className="h-6 w-6" strokeWidth={2.5} />
                </span>
                <span className="mt-2 text-xs font-bold">{t('parent.cdkApproved')}</span>
              </div>
            )}
          </div>

          <ol className="mt-4 w-full space-y-2 text-left text-xs text-[#525B6B]">
            {[t('parent.cdkStep1'), t('parent.cdkStep2'), t('parent.cdkStep3')].map((step, idx) => (
              <li key={step} className="flex items-center gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary-50 text-[11px] font-bold text-primary-700">
                  {idx + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>

          <Button
            variant="secondary"
            icon="refresh"
            busy={busy === 'qr'}
            onClick={startQr}
            className="mt-5 w-full !min-h-[44px] text-sm"
          >
            {t('parent.cdkRefreshQr')}
          </Button>
        </section>

        {/* Right: Demo Bypass Panel */}
        {demo.demo && demoAccounts && (
          <section className="flex flex-col rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-amber-900 uppercase">
                {t('common.demoTag')}
              </span>
              <div className="flex items-center gap-1.5">
                {demoAccounts.data_source === 'sandbox' && <SandboxTag />}
                <DataSourceBadge info={demoAccounts} />
              </div>
            </div>

            <h2 className="mt-3 text-lg font-bold text-[#1D1D1F]">{t('parent.cdkDemoTitle')}</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#525B6B]">{t('parent.cdkDemoSub')}</p>

            <div className="mt-4 grid gap-2.5">
              {demoAccounts.items.map((acc) => {
                const isBusy = busy === `cdk-${acc.national_id}`;
                const scenarioKey = `parent.scenario.${acc.scenario}` as TranslationKey;
                return (
                  <button
                    key={acc.national_id}
                    type="button"
                    disabled={!!busy || !qrChallenge}
                    onClick={() => approveWithDemo(acc.national_id)}
                    className={cx(
                      'flex min-h-[54px] w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition',
                      approvedId === acc.national_id
                        ? 'border-emerald-500 bg-emerald-50'
                        : 'border-[#E2E8F0] bg-[#FAFBFD] hover:border-primary-500 hover:bg-primary-50/50',
                    )}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#1D1D1F]">
                        {acc.full_name_kh ? `${acc.full_name_kh} · ` : ''}{acc.full_name}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#525B6B]">
                        <span className="font-mono font-semibold text-primary-700">{acc.national_id}</span>
                        <span>·</span>
                        <span>{t(scenarioKey)}</span>
                      </p>
                    </div>
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-primary-600 shadow-2xs ring-1 ring-[#E2E8F0]">
                      {isBusy ? (
                        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                      ) : (
                        <Icon name="arrow" className="h-4 w-4" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            {demoAccounts.local_workflows?.length > 0 && (
              <div className="mt-4 border-t border-[#E2E8F0] pt-3">
                <p className="mb-2 text-[11px] font-semibold tracking-wide text-[#525B6B] uppercase">
                  {t('parent.cdkDemoWorkflows')}
                </p>
                <div className="flex flex-wrap gap-2">
                  {demoAccounts.local_workflows.map((w) => (
                    <button
                      key={w.national_id}
                      type="button"
                      disabled={!!busy || !qrChallenge}
                      onClick={() => approveWithDemo(w.national_id)}
                      className="min-h-[44px] cursor-pointer rounded-full border border-[#E2E8F0] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1D1D1F] transition hover:border-primary-500 hover:text-primary-600 md:min-h-[36px]"
                    >
                      {w.full_name_kh} · {t(`parent.scenario.${w.scenario}` as TranslationKey)}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}
      </div>

      {error && (
        <div className="mx-auto max-w-xl">
          <Alert tone="red">{error}</Alert>
        </div>
      )}

      <details className="mx-auto max-w-xl rounded-xl border border-[#E2E8F0] bg-white px-5 py-3.5 shadow-2xs">
        <summary className="cursor-pointer list-none text-center text-xs font-semibold text-primary-600 hover:underline">
          {t('parent.cdkManualToggle')}
        </summary>
        {!otpChallenge ? (
          <form onSubmit={startOtp} className="mt-4 space-y-3 border-t border-[#E2E8F0] pt-4">
            <label className="label">
              {t('parent.nationalId')}
              <input
                className="field font-mono text-base tracking-wider"
                autoComplete="off"
                required
                pattern="(\d{9,12}|DOC-\d{4,6})"
                placeholder="DOC-0184"
                value={id}
                onChange={(e) => setId(e.target.value.toUpperCase().replace(/[^\dDOC-]/g, '').slice(0, 12))}
              />
            </label>
            <Button type="submit" icon="arrow" busy={busy === 'start'} className="w-full !min-h-[44px]">
              {t('parent.continue')}
            </Button>
          </form>
        ) : (
          <form onSubmit={verifyOtp} className="mt-4 space-y-3 border-t border-[#E2E8F0] pt-4">
            {otpChallenge.demo_otp && (
              <Alert tone="amber">
                {t('parent.demoCode')} <strong className="font-mono text-lg tracking-widest">{otpChallenge.demo_otp}</strong>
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
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
            </label>
            <Button type="submit" busy={busy === 'verify'} className="w-full !min-h-[44px]">
              {t('parent.verify')}
            </Button>
            <Button variant="ghost" className="w-full !min-h-[44px]" onClick={() => setOtpChallenge(undefined)}>
              {t('parent.back')}
            </Button>
          </form>
        )}
      </details>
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
      className="mt-2.5 space-y-2.5 border-t border-amber-200 pt-2.5"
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
      <div className="label text-xs">
        <span>{t('pd.uploadType')}</span>
        <Select
          value={type}
          onChange={setType}
          options={row.accepted.map((d) => ({ value: d, label: t(`doc.type.${d}` as TranslationKey) }))}
          ariaLabel={t('pd.uploadType')}
        />
      </div>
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
      <Button type="submit" icon="arrow" busy={busy === 'upload'} disabled={!file} className="w-full !min-h-[44px]">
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
          {anyMissing && <p className="text-sm text-[#525B6B]">{t('pd.someMissing')}</p>}
          <DocChecklist
            rows={rows}
            extra={(row) => (
              <>
                {row.status === 'review' && <p className="mt-1 text-xs font-semibold text-sky-800">{t('pd.inReview')}</p>}
                {row.status === 'missing' && (row.category === 'paternity' || row.category === 'father_identity') && (
                  <p className="mt-1 text-xs text-[#525B6B]">{t('pd.paternityOptional')}</p>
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

function ChildCertificateView({ child, csrf, onChange }: { child: any; csrf: string; onChange: () => void }) {
  const { t, label, formatDate, formatDateTime } = useI18n();
  const [lastName, setLastName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastNameKh, setLastNameKh] = useState('');
  const [firstNameKh, setFirstNameKh] = useState('');
  const { busy, error, run } = useAction();
  const cert = child.certificate;
  const confirmation = child.parent_confirmation && (
    <Alert tone="green">{t('review.confirmed', {
      parent: t(child.parent_confirmation.by === 'father' ? 'parent.father' : 'parent.mother'),
      at: formatDateTime(child.parent_confirmation.at),
    })}</Alert>
  );

  return (
    <div className="space-y-4">
      {cert ? (
        <>
          {cert.revoked && <Alert tone="red">{t('parent.revoked')}</Alert>}
          <BirthCertificateCard
            certificateNumber={cert.number}
            issuedOn={cert.issued_on}
            qrPayload={cert.qr}
            revoked={cert.revoked}
            uic={child.uic}
            babyName={child.baby_name}
            babyNameKh={child.baby_name_kh}
            babySex={child.baby_sex}
            dateOfBirth={child.date_of_birth}
            placeOfBirth={child.place_of_birth}
            placeOfBirthKm={child.place_of_birth_km}
            childNationality={child.child_nationality}
            motherName={child.mother_name}
            motherNameKh={child.mother_name_kh}
            motherDob={child.mother_dob}
            motherNationality={child.mother_nationality}
            motherNationalIdMasked={child.mother_national_id_masked}
            motherIdAddress={child.mother_id_address}
            motherPlaceOfBirth={child.mother_place_of_birth}
            fatherName={child.father_name}
            fatherNameKh={child.father_name_kh}
            fatherDob={child.father_dob}
            fatherNationality={child.father_nationality}
            fatherNationalIdMasked={child.father_national_id_masked}
            fatherIdAddress={child.father_id_address}
            fatherPlaceOfBirth={child.father_place_of_birth}
            provinceName={child.province_name}
            districtName={child.district_name}
            communeName={child.commune_name}
            communeNameKm={child.commune_name_km}
            actions={
              <>
                <CopyButton value={cert.qr}>{t('parent.copy')}</CopyButton>
                <Link
                  to={`/verify?qr=${encodeURIComponent(cert.qr)}`}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-semibold text-primary-600 transition hover:bg-primary-50 md:min-h-[40px]"
                >
                  <Icon name="shield" className="h-4 w-4" />
                  {t('parent.verifyCert')}
                </Link>
              </>
            }
          />
          {confirmation}
        </>
      ) : (
        <>
          <Section title={child.baby_name_kh ? `${child.baby_name_kh} · ${child.baby_name}` : (child.baby_name ?? t('parent.unnamed'))} icon="baby">
            <p className="text-sm text-[#525B6B]">
              {t('parent.born')} {formatDate(child.date_of_birth)} · {label(child.facility_name)}
            </p>
            <div className="mt-3">
              {child.status === 'waiting_for_name' ? (
                <form
                  className="space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const fullName = `${lastName.trim()} ${firstName.trim()}`.trim();
                    const fullNameKh = `${lastNameKh.trim()} ${firstNameKh.trim()}`.trim();
                    void run('name', async () => {
                      await api(`/api/registry/parent/children/${child.id}/name`, {
                        csrf,
                        body: { name: fullName, ...(fullNameKh ? { name_kh: fullNameKh } : {}) },
                      });
                      onChange();
                    });
                  }}
                >
                  <Alert tone="amber">{t('parent.needName')}</Alert>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="label">
                      {t('hospital.babyLastNameKh')}
                      <input className="field" maxLength={30} value={lastNameKh} onChange={(e) => setLastNameKh(e.target.value)} />
                    </label>
                    <label className="label">
                      {t('hospital.babyFirstNameKh')}
                      <input className="field" maxLength={30} value={firstNameKh} onChange={(e) => setFirstNameKh(e.target.value)} />
                    </label>
                    <label className="label">
                      {t('hospital.babyLastName')}
                      <input className="field" required minLength={1} maxLength={30} value={lastName} onChange={(e) => setLastName(e.target.value)} />
                    </label>
                    <label className="label">
                      {t('hospital.babyFirstName')}
                      <input className="field" required minLength={1} maxLength={30} value={firstName} onChange={(e) => setFirstName(e.target.value)} />
                    </label>
                  </div>
                  {error && <Alert tone="red">{error}</Alert>}
                  <Button type="submit" busy={busy === 'name'} className="w-full !min-h-[44px]">
                    {t('parent.confirmName')}
                  </Button>
                </form>
              ) : child.status === 'needs_documents' ? (
                <Alert tone="amber">{t('parent.needsDocs')}</Alert>
              ) : child.parent_confirmation ? (
                <Pill tone="blue">
                  <Icon name="clock" className="h-3.5 w-3.5" />
                  {t('parent.waiting')}
                </Pill>
              ) : null}
            </div>
            {child.tracking_number && (
              <p className="mt-3 text-xs text-[#525B6B]">
                {t('pd.tracking')}: <span className="font-mono font-semibold text-[#1D1D1F]">{child.tracking_number}</span>
              </p>
            )}
          </Section>
          {child.review && (
            <Section title={t('review.title')} icon="file">
              <div className="space-y-4">
                <BirthReviewDetails review={child.review} />
                {confirmation || (child.confirmation_token && (
                  <>
                    <p className="text-sm text-[#525B6B]">{t('review.instructions')}</p>
                    {error && <Alert tone="red">{error}</Alert>}
                    <Button icon="check" busy={busy === 'confirm'} onClick={() => void run('confirm', async () => {
                      await api(`/api/registry/parent/children/${child.id}/confirm`, {
                        csrf,
                        body: { confirmation_token: child.confirmation_token },
                      });
                      onChange();
                    })}>
                      {t('review.confirm')}
                    </Button>
                  </>
                ))}
              </div>
            </Section>
          )}
          {child.checklist && <Documents child={child} csrf={csrf} onChange={onChange} />}
        </>
      )}
    </div>
  );
}

function AccessLogTab({ child }: { child: any }) {
  const { t, label, formatDateTime } = useI18n();
  const access = usePoll<any>(() => api(`/api/registry/parent/children/${child.id}/access-log`), 15000, [child.id, child.status]);
  const [actorFilter, setActorFilter] = useState('all');
  const [showAll, setShowAll] = useState(false);

  const entries: any[] = access.data?.items ?? [];
  const actors = [...new Set(entries.map((e) => e.actor as string))];
  const visible = entries.filter((e) => actorFilter === 'all' || e.actor === actorFilter);
  const shown = showAll ? visible : visible.slice(0, 10);

  return (
    <div className="space-y-4">
      <Section
        title={t('parent.viewed')}
        icon="eye"
        action={
          <Button
            variant="ghost"
            icon="refresh"
            className="!min-h-[44px] text-xs md:!min-h-[36px]"
            onClick={() => void access.refresh()}
          >
            {t('parent.refresh')}
          </Button>
        }
      >
        <p className="mb-4 text-sm text-[#525B6B]">{t('parent.accessPrivacyNote')}</p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-[#E2E8F0] bg-[#FAFBFD] px-4 py-3">
            <p className="text-xs font-semibold text-[#525B6B]">{t('parent.accessAgenciesCount')}</p>
            <p className="mt-1 text-2xl font-bold text-[#1D1D1F]">{actors.length}</p>
          </div>
          <div className="rounded-xl border border-[#E2E8F0] bg-[#FAFBFD] px-4 py-3">
            <p className="text-xs font-semibold text-[#525B6B]">{t('parent.accessEventsCount')}</p>
            <p className="mt-1 text-2xl font-bold text-[#1D1D1F]">{entries.length}</p>
          </div>
          <div className="rounded-xl border border-[#E2E8F0] bg-[#FAFBFD] px-4 py-3">
            <p className="text-xs font-semibold text-[#525B6B]">{t('parent.accessLastViewed')}</p>
            <p className="mt-1 text-sm font-bold text-[#1D1D1F]">
              {entries[0] ? formatDateTime(entries[0].accessed_at) : '—'}
            </p>
          </div>
        </div>

        {actors.length > 1 && (
          <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setActorFilter('all')}
                className={cx(
                  'min-h-[44px] cursor-pointer rounded-full border px-3.5 py-1 text-xs font-semibold transition md:min-h-[36px]',
                  actorFilter === 'all'
                    ? 'border-primary-500 bg-primary-500 text-white'
                    : 'border-[#E2E8F0] bg-white text-[#1D1D1F] hover:border-primary-500',
                )}
              >
                {t('parent.accessFilterAll')} ({entries.length})
              </button>
              {actors.map((actor) => (
                <button
                  key={actor}
                  type="button"
                  onClick={() => setActorFilter(actor)}
                  className={cx(
                    'min-h-[44px] cursor-pointer rounded-full border px-3.5 py-1 text-xs font-semibold transition md:min-h-[36px]',
                    actorFilter === actor
                      ? 'border-primary-500 bg-primary-500 text-white'
                      : 'border-[#E2E8F0] bg-white text-[#1D1D1F] hover:border-primary-500',
                  )}
              >
                {label(actor)}
              </button>
            ))}
          </div>
        )}
      </Section>

      <Section title={t('parent.accessTimelineTitle')} icon="clock">
        {!access.data ? (
          <Empty>{t('common.loading')}</Empty>
        ) : !shown.length ? (
          <Empty icon="eye">{t('parent.accessEmpty')}</Empty>
        ) : (
          <ul className="space-y-3">
            {shown.map((e, i) => {
              const vis = actorVisual(e.actor);
              const purposeText = PURPOSE_KEYS[e.purpose] ? t(PURPOSE_KEYS[e.purpose]) : label(e.purpose);
              return (
                <li
                  key={`${e.actor}-${e.action}-${e.accessed_at}-${i}`}
                  className="rise flex flex-col justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#FAFBFD] p-4 sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1', vis.tone)}>
                      <Icon name={vis.icon} className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-[#1D1D1F]">{label(e.actor)}</p>
                        {e.count > 1 && (
                          <span className="rounded-full bg-[#E2E8F0]/80 px-2 py-0.5 text-[11px] font-semibold text-[#334155]">
                            ×{e.count}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-sm text-[#334155]">{label(e.action)}</p>
                      <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#525B6B]">
                        <Icon name="shield" className="h-3 w-3 text-primary-500" />
                        <span>{purposeText}</span>
                      </div>
                    </div>
                  </div>
                  <p className="shrink-0 text-xs font-medium text-[#525B6B] sm:text-right">{formatDateTime(e.accessed_at)}</p>
                </li>
              );
            })}
          </ul>
        )}

        {visible.length > 10 && (
          <Button variant="ghost" className="mt-3 !min-h-[44px] text-xs" onClick={() => setShowAll(!showAll)}>
            {showAll ? t('parent.showLess') : t('parent.showAll', { count: visible.length })}
          </Button>
        )}

        {access.data?.unavailable?.length > 0 && (
          <p className="mt-3 text-xs text-amber-800">
            {t('parent.couldNotReach', {
              list: access.data.unavailable.map((agency: string) => (AGENCY_KEYS[agency] ? t(AGENCY_KEYS[agency]) : agency)).join(', '),
            })}
          </p>
        )}
      </Section>
    </div>
  );
}

function ParentWorkspace({ session }: { session: ParentSession }) {
  const { t } = useI18n();
  const [tab, setTab] = useState<ParentTab>('certificates');
  const [selected, setSelected] = useState('');
  const children = usePoll<any>(() => api('/api/registry/parent/children', { cache: 'no-store' }), 3000);

  const items: any[] = children.data?.items ?? [];
  const activeChildId = selected === '__all__' ? '__all__' : (items.find((c) => c.id === selected)?.id ?? items[0]?.id ?? '');
  const child = items.find((c) => c.id === activeChildId) ?? items[0];

  return (
    <div className="space-y-5">
      {/* Compact Parent Header + Birth Certificate / Access Log Switcher */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:px-6">
        <div className="flex items-center gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-50 text-primary-600">
            <Icon name="user" className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[#525B6B]">{t('parent.hello')}</span>
              <Pill tone="green">{t('parent.verifiedBadge')}</Pill>
            </div>
            <p className="mt-0.5 truncate text-base font-bold text-[#1D1D1F] sm:text-lg">
              {session.display_name_kh ? `${session.display_name_kh} · ` : ''}{session.display_name}
            </p>
          </div>
        </div>

        <SegmentedControl<ParentTab>
          value={tab}
          onChange={setTab}
          options={[
            { value: 'certificates', label: t('parent.tabCertificates'), count: items.length },
            { value: 'access', label: t('parent.tabAccess') },
          ]}
        />
      </div>

      {children.error && <Alert tone="red">{children.error}</Alert>}

      {tab === 'certificates' && (
        children.data && !child ? (
          <Section title={t('parent.certificate')} icon="file">
            <p className="text-sm text-[#525B6B]">{t('parent.none')}</p>
          </Section>
        ) : child ? (
          <div className="space-y-4">
            <ChildPills items={items} selectedId={activeChildId} onSelect={setSelected} allowAll />
            {activeChildId === '__all__' ? (
              <div className="space-y-6">
                {items.map((item) => (
                  <ChildCertificateView key={item.id} child={item} csrf={session.csrf} onChange={children.refresh} />
                ))}
              </div>
            ) : (
              <ChildCertificateView key={child.id} child={child} csrf={session.csrf} onChange={children.refresh} />
            )}
          </div>
        ) : null
      )}

      {tab === 'access' && (
        child ? (
          <div className="space-y-4">
            <ChildPills
              items={items}
              selectedId={activeChildId === '__all__' ? child.id : activeChildId}
              onSelect={setSelected}
            />
            <AccessLogTab key={child.id} child={child} />
          </div>
        ) : (
          <Section title={t('parent.viewed')} icon="eye">
            <Empty icon="eye">{t('parent.none')}</Empty>
          </Section>
        )
      )}
    </div>
  );
}

export default function Parent() {
  const { t } = useI18n();
  const [session, setSession] = useState<ParentSession | null>();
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
    <div className="flex min-h-screen flex-col bg-[#F5F6F8]">
      <Navbar
        rightSlot={
          session ? (
            <Button
              variant="secondary"
              icon="logout"
              aria-label={t('parent.signOut')}
              title={t('parent.signOut')}
              className="!min-h-[44px] !px-3.5 text-sm md:!min-h-[38px]"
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

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
        {session === null && <SignIn onDone={setSession} />}
        {session && <ParentWorkspace session={session} />}
      </main>
      <Footer />
    </div>
  );
}
