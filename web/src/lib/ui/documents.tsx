import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../i18n/index.tsx';
import type { TranslationKey } from '../i18n/index.tsx';
import { cx } from './cx.ts';
import { Icon } from './icons.tsx';
import { Button, Qr } from './primitives.tsx';

/** Repeating Khmer-inspired geometric kbach ornament strip. */
function KbachBorder({ color = '#B08A3E', className }: { color?: string; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 240 12" preserveAspectRatio="none" className={cx('h-2.5 w-full', className)}>
      <defs>
        <pattern id={`kbach-${color.replace('#', '')}`} width="24" height="12" patternUnits="userSpaceOnUse">
          <path
            d="M0 6 L6 1 L12 6 L18 1 L24 6 L18 11 L12 6 L6 11 Z"
            fill="none"
            stroke={color}
            strokeWidth="1.2"
            opacity="0.7"
          />
          <circle cx="12" cy="6" r="1.4" fill={color} opacity="0.75" />
        </pattern>
      </defs>
      <rect width="240" height="12" fill={`url(#kbach-${color.replace('#', '')})`} />
    </svg>
  );
}

/** Subtle Angkor-inspired silhouette watermark for civic documents. */
function AngkorWatermark({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 200 100" className={cx('pointer-events-none select-none', className)}>
      <path
        d="M15 88 H185 V80 H168 V64 H150 V52 L143 34 L136 52 H120 V38 L112 22 L104 38 V30 L100 10 L96 30 V38 L88 22 L80 38 V52 H64 L57 34 L50 52 V64 H32 V80 H15 Z"
        fill="currentColor"
      />
    </svg>
  );
}

/** Classic typographic flourish divider under Nation Religion King. */
function MottoDivider() {
  return (
    <div aria-hidden="true" className="mt-0.5 text-[11px] tracking-[0.22em] text-black select-none">
      ❧ ❖ ❧
    </div>
  );
}

function StatusStamp({ status }: { status: string | null }) {
  const { t } = useI18n();
  const s = (status ?? 'VALID').toUpperCase();
  const tone = s === 'VALID'
    ? 'border-emerald-700/40 bg-emerald-50 text-emerald-800'
    : s === 'EXPIRED'
      ? 'border-amber-700/40 bg-amber-50 text-amber-900'
      : 'border-red-700/40 bg-red-50 text-red-800';
  const icon = s === 'VALID' ? 'check' : 'alert';
  const labelKey = (`gfx.status.${s}` as TranslationKey);
  const translated = t(labelKey);
  return (
    <span className={cx('inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-bold tracking-wide uppercase', tone)}>
      <Icon name={icon} className="h-3 w-3 shrink-0" strokeWidth={2.5} />
      {translated === labelKey ? s : translated}
    </span>
  );
}

function mrzOf(id: string, fullName: string, dob: string | null, gender: string | null): [string, string] {
  const cleanId = id.replace(/[^A-Z0-9]/gi, '').toUpperCase().padEnd(10, '<').slice(0, 10);
  const dobCode = (dob ?? '19900101').replace(/-/g, '').slice(2, 8).padEnd(6, '0');
  const sex = gender === 'M' || gender === 'F' ? gender : '<';
  const [last = 'CITIZEN', ...rest] = fullName.trim().toUpperCase().replace(/[^A-Z ]/g, '').split(/\s+/);
  const first = rest.join('<') || 'KH';
  const line1 = `IDKHM${cleanId}<<<<<<<<<<<<<<<`.slice(0, 30);
  const line2 = `${dobCode}1${sex}3506015KHM<<${last}<<${first}<<<<<<<<`.slice(0, 30);
  return [line1, line2];
}

export type NationalIdCardProps = {
  nationalId: string;
  fullName: string;
  fullNameKh?: string | null;
  dob?: string | null;
  gender?: 'F' | 'M' | 'UNSPECIFIED' | string | null;
  status?: string | null;
  issuedDate?: string | null;
  expiredDate?: string | null;
  areaName?: string | null;
  areaNameKh?: string | null;
  dataSource?: 'sandbox' | 'local';
};

/** Realistic CR-80 horizontal Cambodian National Identity Card web graphic (demo/sandbox). */
export function NationalIdCard(props: NationalIdCardProps) {
  const { t, lang, formatDate } = useI18n();
  const [mrz1, mrz2] = mrzOf(props.nationalId, props.fullName, props.dob ?? null, props.gender ?? null);
  const sexText = props.gender === 'M' ? t('gfx.sexM') : props.gender === 'F' ? t('gfx.sexF') : '—';
  const area = lang === 'km' ? (props.areaNameKh || props.areaName) : (props.areaName || props.areaNameKh);

  return (
    <article
      aria-label={t('gfx.nidTitle')}
      className="relative w-full max-w-[460px] overflow-hidden rounded-2xl border border-[#B8CBE0] bg-gradient-to-br from-[#EDF5FC] via-[#FDFBF7] to-[#E6F1FA] text-[#1D1D1F] shadow-md"
    >
      <KbachBorder color="#014F99" className="opacity-35" />
      <AngkorWatermark className="absolute right-3 bottom-9 h-28 w-52 text-[#014F99] opacity-[0.06]" />

      <div className="relative flex items-start justify-between gap-2 border-b border-[#014F99]/15 px-4 pt-2.5 pb-2">
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-wide text-[#014F99]">ព្រះរាជាណាចក្រកម្ពុជា · KINGDOM OF CAMBODIA</p>
          <p className="text-xs font-bold text-[#1D1D1F]">អត្តសញ្ញាណប័ណ្ណសញ្ជាតិខ្មែរ · KHMER IDENTITY CARD</p>
        </div>
        <span className="shrink-0 rounded bg-[#014F99]/10 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-[#014F99] uppercase">
          {props.dataSource === 'sandbox' ? 'DEMO · CAMDX' : 'DEMO'}
        </span>
      </div>

      <div className="relative grid grid-cols-[102px_1fr] gap-3 px-4 py-3.5 sm:grid-cols-[108px_1fr] sm:gap-3.5">
        <div className="flex flex-col items-center gap-2">
          <div className="relative flex h-24 w-20 items-end justify-center overflow-hidden rounded-lg border border-[#014F99]/25 bg-gradient-to-b from-[#DCEAF7] to-[#F8FAFC] shadow-inner sm:h-28 sm:w-24">
            <svg aria-hidden="true" viewBox="0 0 28 20" className="absolute top-1.5 left-1.5 h-4 w-5 rounded-[2px]">
              <rect width="28" height="20" rx="3" fill="#D4AF37" stroke="#9E7B1C" strokeWidth="1" />
              <path d="M9 0 V20 M19 0 V20 M0 10 H28" stroke="#9E7B1C" strokeWidth="1" />
            </svg>
            <svg aria-hidden="true" viewBox="0 0 64 72" className="h-20 w-20 text-[#014F99]/40">
              <circle cx="32" cy="24" r="13" fill="currentColor" />
              <path d="M10 68 C10 49 20 42 32 42 C44 42 54 49 54 68 Z" fill="currentColor" />
            </svg>
          </div>
          <StatusStamp status={props.status ?? 'VALID'} />
        </div>

        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-[11px] font-semibold text-[#525B6B]">{t('gfx.idNumber')}</span>
            <span className="font-mono text-sm font-bold tracking-wider text-[#014F99]">{props.nationalId}</span>
          </div>

          <div className="border-t border-[#014F99]/10 pt-1">
            {props.fullNameKh && (
              <p className="truncate text-base font-bold leading-snug text-[#1D1D1F] sm:text-lg">{props.fullNameKh}</p>
            )}
            <p className="truncate text-sm font-bold tracking-wide text-[#014F99] uppercase">{props.fullName}</p>
          </div>

          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 pt-0.5 text-xs">
            <div>
              <dt className="text-[10px] font-semibold text-[#525B6B] uppercase">{t('gfx.dob')}</dt>
              <dd className="font-semibold text-[#1D1D1F]">{props.dob ? formatDate(props.dob) : '—'}</dd>
            </div>
            <div>
              <dt className="text-[10px] font-semibold text-[#525B6B] uppercase">{t('gfx.sex')}</dt>
              <dd className="font-semibold text-[#1D1D1F]">{sexText}</dd>
            </div>
            <div>
              <dt className="text-[10px] font-semibold text-[#525B6B] uppercase">{t('gfx.issued')}</dt>
              <dd className="font-medium text-[#1D1D1F]">{props.issuedDate ? formatDate(props.issuedDate) : '—'}</dd>
            </div>
            <div>
              <dt className="text-[10px] font-semibold text-[#525B6B] uppercase">{t('gfx.expires')}</dt>
              <dd className="font-medium text-[#1D1D1F]">{props.expiredDate ? formatDate(props.expiredDate) : '—'}</dd>
            </div>
            {area && (
              <div className="col-span-2">
                <dt className="text-[10px] font-semibold text-[#525B6B] uppercase">{t('gfx.residence')}</dt>
                <dd className="truncate font-medium text-[#1D1D1F]">{area}</dd>
              </div>
            )}
          </dl>
        </div>
      </div>

      <div className="border-t border-[#CBD5E1] bg-[#F1F5F9]/90 px-4 py-2 font-mono text-[11px] leading-tight tracking-[0.12em] text-[#334155]">
        <div className="truncate">{mrz1}</div>
        <div className="truncate">{mrz2}</div>
      </div>
    </article>
  );
}

export type BirthCertificateCardProps = {
  certificateNumber: string;
  issuedOn: string;
  qrPayload: string;
  revoked?: boolean;
  uic?: string | null;
  babyName: string;
  babyNameKh?: string | null;
  babySex: 'F' | 'M' | string;
  dateOfBirth: string;
  placeOfBirth?: string | null;
  placeOfBirthKm?: string | null;
  childNationality?: string | null;
  motherName: string;
  motherNameKh?: string | null;
  motherDob?: string | null;
  motherNationality?: string | null;
  motherNationalIdMasked?: string | null;
  motherIdAddress?: string | null;
  motherPlaceOfBirth?: string | null;
  fatherName?: string | null;
  fatherNameKh?: string | null;
  fatherDob?: string | null;
  fatherNationality?: string | null;
  fatherNationalIdMasked?: string | null;
  fatherIdAddress?: string | null;
  fatherPlaceOfBirth?: string | null;
  provinceName?: string | null;
  districtName?: string | null;
  communeName: string;
  communeNameKm?: string | null;
  actions?: ReactNode;
};

function formatCertWeekdayDateEn(iso: string | null | undefined): string {
  if (!iso) return '—';
  const match = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return String(iso);
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(dt.getTime())) return String(iso);
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

function formatCertMonthDayYearEn(iso: string | null | undefined): string {
  if (!iso) return '—';
  const match = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return String(iso);
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(dt.getTime())) return String(iso);
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

function formatDoneDateEn(iso: string | null | undefined): string {
  if (!iso) return '—';
  const match = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return String(iso);
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(dt.getTime())) return String(iso);
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

function natEn(v?: string | null): string {
  if (!v) return '—';
  if (v.toLowerCase() === 'khmer') return 'Khmer';
  if (v.toLowerCase() === 'undetermined') return 'Undetermined';
  return v;
}

function splitNameParts(fullName: string | null | undefined): { family: string; given: string } {
  const parts = (fullName || '').trim().split(/\s+/).filter(Boolean);
  return { family: parts[0] ?? '', given: parts.slice(1).join(' ') };
}

/** Realistic circular crimson Commune Civil Registrar official stamp + blue-ink signature SVG. */
function RegistrarSealStamp({ commune }: { commune: string }) {
  return (
    <div aria-hidden="true" className="pointer-events-none relative mx-auto my-1.5 flex h-24 w-44 select-none items-center justify-center">
      {/* Crimson official commune stamp */}
      <svg viewBox="0 0 120 120" className="h-24 w-24 -rotate-6 text-[#B91C1C]/80">
        <defs>
          <path id="registrar-stamp-top" d="M 18,60 a 42,42 0 1,1 84,0" />
          <path id="registrar-stamp-bottom" d="M 102,60 a 42,42 0 1,1 -84,0" />
        </defs>
        <circle cx="60" cy="60" r="54" fill="none" stroke="currentColor" strokeWidth="2.2" />
        <circle cx="60" cy="60" r="49" fill="none" stroke="currentColor" strokeWidth="0.9" />
        <circle cx="60" cy="60" r="30" fill="none" stroke="currentColor" strokeWidth="1" />
        <text fill="currentColor" fontSize="7.4" fontWeight="700" letterSpacing="1.1">
          <textPath href="#registrar-stamp-top" startOffset="50%" textAnchor="middle">
            KINGDOM OF CAMBODIA
          </textPath>
        </text>
        <text fill="currentColor" fontSize="6.8" fontWeight="700" letterSpacing="0.8">
          <textPath href="#registrar-stamp-bottom" startOffset="50%" textAnchor="middle">
            CIVIL REGISTRAR
          </textPath>
        </text>
        <text x="60" y="57" textAnchor="middle" fill="currentColor" fontSize="6.5" fontWeight="700">
          COMMUNE
        </text>
        <text x="60" y="66" textAnchor="middle" fill="currentColor" fontSize="5.8" fontWeight="700">
          {commune.slice(0, 14).toUpperCase()}
        </text>
      </svg>
      {/* Blue-ink handwritten registrar signature */}
      <svg viewBox="0 0 150 56" className="absolute right-1 bottom-2 h-11 w-32 text-[#1D4ED8]/85">
        <path
          d="M12 40 C24 12, 34 14, 30 38 C28 46, 42 20, 52 28 C58 33, 60 40, 70 28 C78 19, 86 20, 88 34 C91 42, 108 18, 120 26 C128 31, 136 27, 142 25"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M20 44 Q72 39 132 42"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinecap="round"
          opacity="0.7"
        />
      </svg>
    </div>
  );
}

/** 1:1 Authentic Cambodian English Certification of Birth Paper Graphic with embedded QR. */
export function BirthCertificateCard(props: BirthCertificateCardProps) {
  const latinChild = splitNameParts(props.babyName);
  const khChild = splitNameParts(props.babyNameKh);
  const primaryChildFamily = khChild.family || latinChild.family || '—';
  const primaryChildGiven = khChild.given || latinChild.given || '—';

  const fatherKh = props.fatherNameKh?.trim();
  const fatherEn = props.fatherName?.trim();
  const motherKh = props.motherNameKh?.trim();
  const motherEn = props.motherName?.trim();

  const issuedYear = (props.issuedOn || '').slice(0, 4) || '2026';
  const shortCertNo = props.certificateNumber.split('-').pop()?.replace(/^0+/, '') || props.certificateNumber;
  const recordNo = `01/${issuedYear}`;
  const sexEn = props.babySex === 'F' ? 'Female' : 'Male';
  const province = props.provinceName || '—';
  const district = props.districtName || '—';
  const commune = props.communeName || '—';
  const placeLine = props.placeOfBirth
    ? (props.placeOfBirth.toLowerCase().includes('cambodia') ? props.placeOfBirth : `${props.placeOfBirth}, Cambodia`)
    : [commune, district, province, 'Cambodia'].filter((x) => x && x !== '—').join(', ') || '—';
  const stripCountry = (addr: string) => addr.replace(/,\s*Cambodia\s*$/i, '').trim();
  const motherPlace = props.motherPlaceOfBirth || props.motherIdAddress || placeLine;
  const fatherPlace = fatherEn ? (props.fatherPlaceOfBirth || props.fatherIdAddress || '—') : '—';
  const addressDuringBirth = stripCountry(props.motherIdAddress || props.fatherIdAddress || placeLine);

  const cell = 'border border-black bg-white px-2.5 py-2 align-middle text-[11px] leading-snug text-black sm:px-3.5 sm:py-2.5 sm:text-[13px]';
  const inkVal = 'text-[#0B2D6B]';

  return (
    <div className="mx-auto w-full max-w-[794px] space-y-3 print:max-w-none print:space-y-0">
      <article
        aria-label="Certification of Birth"
        style={{ fontFamily: '"Kantumruy Pro", "Times New Roman", Georgia, serif' }}
        className="relative flex w-full flex-col justify-between overflow-hidden rounded-xl border border-[#CBD5E1] bg-[#FFFEF9] p-4 text-black shadow-[0_6px_28px_rgba(15,23,42,0.08)] sm:aspect-[210/297] sm:p-10 print:aspect-auto print:min-h-[275mm] print:rounded-none print:border-0 print:bg-white print:p-4 print:shadow-none"
      >
        {/* Crisp inner A4 sheet margin frame */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-2.5 rounded border border-black/15 sm:inset-5 print:hidden"
        />

        {props.revoked && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
          >
            <span className="-rotate-12 rounded-lg border-4 border-red-700/85 bg-white/95 px-6 py-2 text-2xl font-bold tracking-widest text-red-700 uppercase shadow-sm">
              REVOKED
            </span>
          </div>
        )}

        <div>
          {/* Top-Right Kingdom Motto (authentic layout, no custom crest logo) */}
          <header className="relative flex flex-col items-end text-center">
            <div className="w-full max-w-[270px]">
              <p className="text-xs font-bold tracking-wide text-black sm:text-sm">KINGDOM OF CAMBODIA</p>
              <p className="text-xs font-bold text-black sm:text-[13px]">Nation Religion King</p>
              <MottoDivider />
            </div>
          </header>

          {/* Two-Column Administrative & Record Number Metadata */}
          <div className="relative mt-5 grid grid-cols-1 gap-x-8 gap-y-2 text-[11px] text-black sm:grid-cols-2 sm:text-[13px]">
            <div className="space-y-1.5">
              <div className="grid grid-cols-[125px_1fr] items-baseline gap-2">
                <span className="font-bold">Province/City:</span>
                <span className={cx('border-b border-dotted border-black pb-0.5 text-center font-medium', inkVal)}>{province}</span>
              </div>
              <div className="grid grid-cols-[125px_1fr] items-baseline gap-2">
                <span className="font-bold">District/Khan:</span>
                <span className={cx('border-b border-dotted border-black pb-0.5 text-center font-medium', inkVal)}>{district}</span>
              </div>
              <div className="grid grid-cols-[125px_1fr] items-baseline gap-2">
                <span className="font-bold">Commune/Sangkat:</span>
                <span className={cx('border-b border-dotted border-black pb-0.5 text-center font-medium', inkVal)}>{commune}</span>
              </div>
            </div>

            <div className="space-y-1.5 sm:pl-4">
              <div className="flex items-baseline gap-2">
                <span className="shrink-0 font-bold">No.</span>
                <span className={cx('min-w-0 flex-1 border-b border-dotted border-black pb-0.5 text-center font-mono font-semibold', inkVal)}>
                  {shortCertNo}
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="shrink-0 font-bold">Certification of Birth Record No.</span>
                <span className={cx('min-w-0 flex-1 border-b border-dotted border-black pb-0.5 text-center font-mono font-semibold', inkVal)}>
                  {recordNo}
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="shrink-0 font-bold">Year</span>
                <span className={cx('min-w-0 flex-1 border-b border-dotted border-black pb-0.5 text-center font-mono font-semibold', inkVal)}>
                  {issuedYear}
                </span>
              </div>
            </div>
          </div>

          {/* Centered Document Title */}
          <h3 className="relative mt-6 text-center text-sm font-bold tracking-[0.05em] text-black uppercase sm:text-lg">
            CERTIFICATION OF BIRTH
          </h3>

          {/* Single Unified Official Table: 5 proportional columns = uniform 1px border-collapse grid */}
          <table className="relative mt-2.5 w-full table-fixed border-collapse border border-black text-left text-black">
            <colgroup>
              <col className="w-[17%]" />
              <col className="w-[17%]" />
              <col className="w-[33%]" />
              <col className="w-[13%]" />
              <col className="w-[20%]" />
            </colgroup>
            <tbody>
              <tr>
                <td colSpan={2} className={cell}>Family name</td>
                <td colSpan={2} className={cx(cell, 'text-center font-bold', inkVal)}>{primaryChildFamily}</td>
                <td rowSpan={2} className={cx(cell, 'text-center')}>
                  <span className="block">Sex</span>
                  <span className={cx('mt-1.5 block font-semibold', inkVal)}>{sexEn}</span>
                </td>
              </tr>
              <tr>
                <td colSpan={2} className={cell}>Given name</td>
                <td colSpan={2} className={cx(cell, 'text-center font-bold', inkVal)}>{primaryChildGiven}</td>
              </tr>

              <tr>
                <td rowSpan={2} className={cx(cell, 'text-[10.5px] leading-tight sm:text-xs')}>
                  In Latin letters
                </td>
                <td className={cx(cell, 'text-[10.5px] sm:text-xs')}>Family name</td>
                <td colSpan={3} className={cx(cell, 'text-center font-bold uppercase', inkVal)}>
                  {latinChild.family || '—'}
                </td>
              </tr>
              <tr>
                <td className={cx(cell, 'text-[10.5px] sm:text-xs')}>Given name</td>
                <td colSpan={3} className={cx(cell, 'text-center font-bold uppercase', inkVal)}>
                  {latinChild.given || '—'}
                </td>
              </tr>

              <tr>
                <td colSpan={2} className={cell}>Nationality</td>
                <td colSpan={3} className={cx(cell, 'text-center font-medium', inkVal)}>{natEn(props.childNationality)}</td>
              </tr>
              <tr>
                <td colSpan={2} className={cell}>Date of Birth</td>
                <td colSpan={3} className={cx(cell, 'text-center font-medium', inkVal)}>{formatCertWeekdayDateEn(props.dateOfBirth)}</td>
              </tr>
              <tr>
                <td colSpan={2} className={cx(cell, 'text-center')}>
                  <span className="block">Place of Birth</span>
                  <span className="block text-[10px] sm:text-[11px]">Village, Commune/Sangkat,</span>
                  <span className="block text-[10px] sm:text-[11px]">District/Khan, Province/City, Country</span>
                </td>
                <td colSpan={3} className={cx(cell, 'text-center')}>
                  <span className={cx('inline border-b border-dotted border-black pb-0.5 leading-relaxed font-medium', inkVal)}>
                    {placeLine}
                  </span>
                </td>
              </tr>

              <tr>
                <td colSpan={2} className={cx(cell, 'text-center font-bold')}>Parents</td>
                <td colSpan={1} className={cx(cell, 'text-center font-bold')}>Father</td>
                <td colSpan={2} className={cx(cell, 'text-center font-bold')}>Mother</td>
              </tr>
              <tr>
                <td colSpan={2} className={cell}>Family Name and Given Name</td>
                <td colSpan={1} className={cx(cell, 'text-center font-bold', inkVal)}>
                  {fatherKh || fatherEn || 'Not Recorded'}
                </td>
                <td colSpan={2} className={cx(cell, 'text-center font-bold', inkVal)}>
                  {motherKh || motherEn || '—'}
                </td>
              </tr>
              <tr>
                <td colSpan={2} className={cell}>In Latin letters</td>
                <td colSpan={1} className={cx(cell, 'text-center font-bold uppercase', inkVal)}>
                  {fatherEn || '—'}
                </td>
                <td colSpan={2} className={cx(cell, 'text-center font-bold uppercase', inkVal)}>
                  {motherEn || '—'}
                </td>
              </tr>
              <tr>
                <td colSpan={2} className={cell}>Nationality</td>
                <td colSpan={1} className={cx(cell, 'text-center font-medium', inkVal)}>{fatherEn ? natEn(props.fatherNationality) : '—'}</td>
                <td colSpan={2} className={cx(cell, 'text-center font-medium', inkVal)}>{natEn(props.motherNationality)}</td>
              </tr>
              <tr>
                <td colSpan={2} className={cell}>Date of Birth</td>
                <td colSpan={1} className={cx(cell, 'text-center font-medium', inkVal)}>{fatherEn && props.fatherDob ? formatCertMonthDayYearEn(props.fatherDob) : '—'}</td>
                <td colSpan={2} className={cx(cell, 'text-center font-medium', inkVal)}>{props.motherDob ? formatCertMonthDayYearEn(props.motherDob) : '—'}</td>
              </tr>
              <tr>
                <td colSpan={2} className={cx(cell, 'text-center')}>
                  <span className="block">Place of Birth</span>
                  <span className="block text-[10px] sm:text-[11px]">Village, Commune/Sangkat,</span>
                  <span className="block text-[10px] sm:text-[11px]">District/Khan, Province/City, Country</span>
                </td>
                <td colSpan={1} className={cx(cell, 'text-center')}>
                  <span className={cx('inline border-b border-dotted border-black pb-0.5 leading-relaxed font-medium', inkVal)}>
                    {fatherPlace}
                  </span>
                </td>
                <td colSpan={2} className={cx(cell, 'text-center')}>
                  <span className={cx('inline border-b border-dotted border-black pb-0.5 leading-relaxed font-medium', inkVal)}>
                    {motherPlace}
                  </span>
                </td>
              </tr>
              <tr>
                <td colSpan={2} className={cell}>Address During Birth</td>
                <td colSpan={3} className={cx(cell, 'text-center font-medium', inkVal)}>{addressDuringBirth}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* A4 Bottom Two-Column Attestation: Prominent Scannable QR (Left) + Stamp & Signature (Right) */}
        <footer className="relative mt-6 flex flex-col-reverse items-center justify-between gap-6 pt-2 text-xs text-black sm:flex-row sm:items-end sm:text-[13px]">
          {/* Large QR Verification directly on the Birth Certificate A4 sheet */}
          <Link
            to={`/verify?qr=${encodeURIComponent(props.qrPayload)}`}
            title="Verify this Birth Certificate QR"
            className="group flex flex-col items-center gap-2 rounded-xl border border-black/30 bg-white p-3 text-center transition hover:border-primary-500 hover:bg-primary-50/40 sm:flex-row sm:items-center sm:gap-3.5 sm:text-left"
          >
            <div className={cx('shrink-0 rounded-md border border-black/20 bg-white p-1.5', props.revoked && 'opacity-25')}>
              <Qr value={props.qrPayload} size={136} />
            </div>
            <div className="min-w-0 max-w-[190px]">
              <p className="text-[11px] font-bold tracking-wide text-black uppercase">QR Verification</p>
              <p className="mt-1 truncate font-mono text-xs font-bold text-[#0B2D6B]">{props.certificateNumber}</p>
              {props.uic && <p className="mt-0.5 truncate font-mono text-[10.5px] text-[#4A5568]">UIC: {props.uic}</p>}
              <p className="mt-2 text-[11px] font-semibold text-primary-600 group-hover:underline">Scan or click to verify →</p>
            </div>
          </Link>

          {/* Official Signature & Crimson Commune Registrar Seal */}
          <div className="w-full text-center sm:w-auto sm:min-w-[270px]">
            <p>
              Done in{' '}
              <span className={cx('inline-block min-w-[96px] border-b border-dotted border-black px-2 pb-0.5 text-center font-medium', inkVal)}>
                {commune}
              </span>
              ,{' '}
              <span className={cx('inline-block border-b border-dotted border-black px-1.5 pb-0.5 font-medium', inkVal)}>
                {formatDoneDateEn(props.issuedOn)}
              </span>
            </p>
            <p className="mt-1.5 font-bold">Register Officer</p>
            {!props.revoked && <RegistrarSealStamp commune={commune} />}
          </div>
        </footer>
      </article>

      {/* External Actions Strip (hidden when printing the certificate) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-white px-4 py-3 shadow-2xs print:hidden">
        <div className="text-xs text-[#596579]">
          <span className="font-bold text-[#1D1D1F]">{props.certificateNumber}</span>
          {props.uic && <span className="ml-2 font-mono">· UIC: {props.uic}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" icon="print" onClick={() => window.print()}>
            Print / Save PDF
          </Button>
          {props.actions}
        </div>
      </div>
    </div>
  );
}

export type MarriageCertificateCardProps = {
  certificateRef?: string | null;
  recordId: string;
  registeredOn?: string | null;
  areaName?: string | null;
  areaNameKh?: string | null;
  personName: string;
  personNameKh?: string | null;
  spouseName: string;
  spouseNameKh?: string | null;
  spouseIdMasked?: string | null;
};

/** Realistic Official Cambodian Marriage Certificate graphic (MOI / CamDX Sandbox). */
export function MarriageCertificateCard(props: MarriageCertificateCardProps) {
  const { t, lang, formatDate } = useI18n();
  const area = lang === 'km' ? (props.areaNameKh || props.areaName) : (props.areaName || props.areaNameKh);
  return (
    <article
      aria-label={t('gfx.marriageTitle')}
      className="relative overflow-hidden rounded-xl border-2 border-[#881337]/75 bg-[#FDF9F7] p-1.5 text-[#1D1D1F] shadow-sm"
    >
      <div className="relative rounded-lg border border-[#B08A3E]/80 bg-[#FDF9F7] p-4 sm:p-5">
        <KbachBorder color="#881337" className="mb-3 opacity-65" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-bold text-[#881337]">សំបុត្រអាពាហ៍ពិពាហ៍ · MARRIAGE CERTIFICATE</p>
            <p className="font-mono text-xs font-semibold text-[#525B6B]">
              {props.certificateRef ?? props.recordId}
              {props.registeredOn ? ` · ${formatDate(props.registeredOn)}` : ''}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-700/30 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
            <Icon name="check" className="h-3 w-3" strokeWidth={2.5} />
            {t('gfx.moiLinked')}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 border-y border-[#E9D8D6] py-3.5 sm:grid-cols-2">
          <div className="rounded-lg border border-[#E9D8D6] bg-white/80 p-3">
            <p className="text-[11px] font-semibold text-[#525B6B] uppercase">{t('gfx.spouseOne')}</p>
            {props.personNameKh && <p className="mt-0.5 text-base font-bold text-[#1D1D1F]">{props.personNameKh}</p>}
            <p className="text-xs font-bold text-[#881337] uppercase">{props.personName}</p>
          </div>
          <div className="rounded-lg border border-[#E9D8D6] bg-white/80 p-3">
            <p className="text-[11px] font-semibold text-[#525B6B] uppercase">{t('gfx.spouseTwo')}</p>
            {props.spouseNameKh && <p className="mt-0.5 text-base font-bold text-[#1D1D1F]">{props.spouseNameKh}</p>}
            <p className="text-xs font-bold text-[#881337] uppercase">{props.spouseName}</p>
            {props.spouseIdMasked && <p className="mt-0.5 font-mono text-[11px] text-[#525B6B]">{props.spouseIdMasked}</p>}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#525B6B]">
          <span>{area ? `${t('gfx.issuedAt')}: ${area}` : t('gfx.moiRecordNote')}</span>
          <span className="font-mono text-[11px]">{props.recordId}</span>
        </div>
      </div>
    </article>
  );
}
