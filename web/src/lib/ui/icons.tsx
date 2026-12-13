import AccountBalanceRounded from '@mui/icons-material/AccountBalanceRounded';
import AccountBalanceWalletRounded from '@mui/icons-material/AccountBalanceWalletRounded';
import ArrowForwardRounded from '@mui/icons-material/ArrowForwardRounded';
import BarChartRounded from '@mui/icons-material/BarChartRounded';
import CalendarTodayRounded from '@mui/icons-material/CalendarTodayRounded';
import CheckCircleRounded from '@mui/icons-material/CheckCircleRounded';
import CheckRounded from '@mui/icons-material/CheckRounded';
import ChevronLeftRounded from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import ChildCareRounded from '@mui/icons-material/ChildCareRounded';
import CloseRounded from '@mui/icons-material/CloseRounded';
import ContentCopyRounded from '@mui/icons-material/ContentCopyRounded';
import ContentPasteRounded from '@mui/icons-material/ContentPasteRounded';
import DescriptionRounded from '@mui/icons-material/DescriptionRounded';
import EmailRounded from '@mui/icons-material/EmailRounded';
import Face3Rounded from '@mui/icons-material/Face3Rounded';
import Face6Rounded from '@mui/icons-material/Face6Rounded';
import FileUploadRounded from '@mui/icons-material/FileUploadRounded';
import GavelRounded from '@mui/icons-material/GavelRounded';
import HubRounded from '@mui/icons-material/HubRounded';
import InfoRounded from '@mui/icons-material/InfoRounded';
import KeyRounded from '@mui/icons-material/KeyRounded';
import KeyboardArrowDownRounded from '@mui/icons-material/KeyboardArrowDownRounded';
import LocalHospitalRounded from '@mui/icons-material/LocalHospitalRounded';
import LocationOnRounded from '@mui/icons-material/LocationOnRounded';
import LockRounded from '@mui/icons-material/LockRounded';
import LogoutRounded from '@mui/icons-material/LogoutRounded';
import MenuRounded from '@mui/icons-material/MenuRounded';
import PersonRounded from '@mui/icons-material/PersonRounded';
import PhotoCameraRounded from '@mui/icons-material/PhotoCameraRounded';
import PrintRounded from '@mui/icons-material/PrintRounded';
import QrCode2Rounded from '@mui/icons-material/QrCode2Rounded';
import RefreshRounded from '@mui/icons-material/RefreshRounded';
import ScheduleRounded from '@mui/icons-material/ScheduleRounded';
import SearchRounded from '@mui/icons-material/SearchRounded';
import SmartphoneRounded from '@mui/icons-material/SmartphoneRounded';
import SwapHorizRounded from '@mui/icons-material/SwapHorizRounded';
import VaccinesRounded from '@mui/icons-material/VaccinesRounded';
import VerifiedUserRounded from '@mui/icons-material/VerifiedUserRounded';
import ViewSidebarRounded from '@mui/icons-material/ViewSidebarRounded';
import VisibilityRounded from '@mui/icons-material/VisibilityRounded';
import WarningAmberRounded from '@mui/icons-material/WarningAmberRounded';
import ZoomInRounded from '@mui/icons-material/ZoomInRounded';
import type { SvgIconComponent } from '@mui/icons-material';
import camdxLogo from '../../assets/logos/camdx.png';
import gdiLogo from '../../assets/logos/gdi.png';
import idpoorLogo from '../../assets/logos/idpoor.png';
import mohLogo from '../../assets/logos/moh.png';
import moiLogo from '../../assets/logos/moi.svg';
import nsafLogo from '../../assets/logos/nsaf.png';
import { cx } from './cx.ts';

const MUI_ICONS = {
  hospital: LocalHospitalRounded,
  commune: AccountBalanceRounded,
  wallet: AccountBalanceWalletRounded,
  health: VaccinesRounded,
  phone: SmartphoneRounded,
  qr: QrCode2Rounded,
  exchange: HubRounded,
  chart: BarChartRounded,
  lock: LockRounded,
  shield: VerifiedUserRounded,
  check: CheckRounded,
  x: CloseRounded,
  logout: LogoutRounded,
  user: PersonRounded,
  mother: Face3Rounded,
  father: Face6Rounded,
  clock: ScheduleRounded,
  eye: VisibilityRounded,
  arrow: ArrowForwardRounded,
  file: DescriptionRounded,
  print: PrintRounded,
  refresh: RefreshRounded,
  alert: WarningAmberRounded,
  info: InfoRounded,
  key: KeyRounded,
  baby: ChildCareRounded,
  copy: ContentCopyRounded,
  camera: PhotoCameraRounded,
  upload: FileUploadRounded,
  paste: ContentPasteRounded,
  menu: MenuRounded,
  chevronDown: KeyboardArrowDownRounded,
  chevronLeft: ChevronLeftRounded,
  chevronRight: ChevronRightRounded,
  pin: LocationOnRounded,
  mail: EmailRounded,
  search: SearchRounded,
  calendar: CalendarTodayRounded,
  swap: SwapHorizRounded,
  policy: GavelRounded,
  verified: CheckCircleRounded,
  zoom: ZoomInRounded,
  sidebar: ViewSidebarRounded,
} as const satisfies Record<string, SvgIconComponent>;

export type IconName = keyof typeof MUI_ICONS;

export function Icon({
  name,
  className = 'h-5 w-5',
}: {
  name: IconName;
  className?: string;
  strokeWidth?: number;
}) {
  const Component = MUI_ICONS[name];
  return (
    <span className={cx('inline-flex shrink-0 items-center justify-center', className)} aria-hidden="true">
      <Component sx={{ width: '100%', height: '100%', display: 'block' }} />
    </span>
  );
}

/** 64px / 72px MUI Rounded icons for Hero/Features & /verify dropzone in #014f99. */
export function FeatureGlyph({
  kind,
  className = 'h-16 w-16 text-primary-500',
}: {
  kind: 'doc' | 'zoom' | 'check' | 'shieldCheck';
  className?: string;
}) {
  const map: Record<typeof kind, SvgIconComponent> = {
    doc: DescriptionRounded,
    zoom: ZoomInRounded,
    check: CheckCircleRounded,
    shieldCheck: VerifiedUserRounded,
  };
  const Component = map[kind];
  return (
    <span className={cx('inline-flex shrink-0 items-center justify-center', className)} aria-hidden="true">
      <Component sx={{ width: '100%', height: '100%', display: 'block' }} />
    </span>
  );
}

/** Circular 22x22 Cambodia flag SVG matching verify.gov.kh navbar flag switcher. */
export function FlagKm({ className = 'h-[22px] w-[22px]' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cx('rounded-full', className)} aria-hidden="true">
      <clipPath id="km-flag-clip">
        <circle cx="16" cy="16" r="16" />
      </clipPath>
      <g clipPath="url(#km-flag-clip)">
        <rect width="32" height="32" fill="#032EA1" />
        <rect y="8" width="32" height="16" fill="#E00025" />
        <path d="M10 22h12v-3h-1.5v-3.5l-1.5-2-1.5 2V17h-1v-4.5L16 10l-.5 2.5V17h-1v-1.5l-1.5-2-1.5 2V19H10v3z" fill="#FFFFFF" />
      </g>
    </svg>
  );
}

/** Circular 22x22 UK flag SVG matching verify.gov.kh navbar flag switcher. */
export function FlagEn({ className = 'h-[22px] w-[22px]' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cx('rounded-full', className)} aria-hidden="true">
      <clipPath id="en-flag-clip">
        <circle cx="16" cy="16" r="16" />
      </clipPath>
      <g clipPath="url(#en-flag-clip)">
        <rect width="32" height="32" fill="#012169" />
        <path d="M0 0l32 32M32 0L0 32" stroke="#FFFFFF" strokeWidth="5.5" />
        <path d="M0 0l32 32M32 0L0 32" stroke="#C8102E" strokeWidth="2.4" />
        <path d="M16 0v32M0 16h32" stroke="#FFFFFF" strokeWidth="8.5" />
        <path d="M16 0v32M0 16h32" stroke="#C8102E" strokeWidth="5" />
      </g>
    </svg>
  );
}

/** Official institutional crests for Footer & Oversight Banner ("Born Registered" & "CamDX"). */
export function ArchitectureCrest({
  kind,
  className = 'h-[52px] w-[52px]',
}: {
  kind: 'bornRegistered' | 'camdx';
  className?: string;
}) {
  if (kind === 'bornRegistered') {
    return (
      <svg viewBox="0 0 64 64" className={cx('shrink-0', className)} aria-hidden="true">
        <circle cx="32" cy="32" r="30" fill="#ffffff" stroke="#014f99" strokeWidth="2.5" />
        <circle cx="32" cy="32" r="24.5" fill="#f2f8fc" stroke="#83c7fc" strokeWidth="1.2" strokeDasharray="3 2" />
        <path d="M32 14l14 5.5v11.5c0 9.5-5.8 16.5-14 19-8.2-2.5-14-9.5-14-19V19.5L32 14z" fill="#014f99" />
        <path d="M25.5 32.5l4.5 4.5 9-9.5" fill="none" stroke="#ffffff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="32" cy="11.5" r="2" fill="#c9a447" />
        <circle cx="32" cy="52.5" r="2" fill="#c9a447" />
      </svg>
    );
  }
  return (
    <span
      className={cx(
        'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white p-2 shadow-2xs ring-1 ring-[#E2E8F0]',
        className,
      )}
    >
      <img src={camdxLogo} alt="CamDX" className="h-full w-full object-contain" />
    </span>
  );
}

export type AgencyKey = 'hospital' | 'registry' | 'nationalId' | 'nsaf' | 'idpoor';

const AGENCY_LOGO_META: Record<AgencyKey, { src: string; alt: string; cover?: boolean }> = {
  hospital: { src: mohLogo, alt: 'Ministry of Health' },
  registry: { src: moiLogo, alt: 'Ministry of Interior' },
  nationalId: { src: gdiLogo, alt: 'General Department of Identification', cover: true },
  nsaf: { src: nsafLogo, alt: 'National Social Assistance Fund' },
  idpoor: { src: idpoorLogo, alt: 'Ministry of Planning — IDPoor' },
};

/** Official institutional logos for each participating Cambodian ministry / agency. */
export function AgencyCrest({ agency, className = 'h-14 w-14' }: { agency: AgencyKey; className?: string }) {
  const meta = AGENCY_LOGO_META[agency];
  return (
    <span
      className={cx(
        'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white shadow-2xs ring-1 ring-[#E2E8F0]',
        className,
      )}
    >
      <img
        src={meta.src}
        alt={meta.alt}
        className={cx('h-full w-full', meta.cover ? 'object-cover' : 'object-contain p-[10%]')}
      />
    </span>
  );
}
