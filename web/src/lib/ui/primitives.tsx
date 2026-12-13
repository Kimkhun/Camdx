import QRCode from 'qrcode';
import { useEffect, useId, useState } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { useI18n } from '../i18n/index.tsx';
import { cx } from './cx.ts';
import { Icon } from './icons.tsx';
import type { IconName } from './icons.tsx';

export function Button({
  variant = 'primary',
  busy,
  icon,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'success';
  busy?: boolean;
  icon?: IconName;
}) {
  const styles = {
    primary: 'bg-primary-500 text-white hover:bg-primary-600 active:bg-primary-700',
    success: 'bg-emerald-700 text-white hover:bg-emerald-800 active:bg-emerald-900',
    secondary: 'border border-[#E2E8F0] bg-white text-[#2D3748] hover:bg-[#EDF2F7] active:bg-[#E2E8F0]',
    danger: 'border border-red-300 bg-white text-red-700 hover:bg-red-50 active:bg-red-100',
    ghost: 'text-primary-500 hover:bg-primary-50 active:bg-primary-100/50',
  };
  return (
    <button
      type="button"
      {...props}
      disabled={props.disabled || busy}
      className={cx(
        'inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-base font-semibold leading-[1.2] transition-all duration-200 ease-in-out active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 md:min-h-[40px] md:text-sm',
        styles[variant],
        className,
      )}
    >
      {busy ? (
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      ) : (
        icon && <Icon name={icon} className="h-4 w-4 shrink-0" strokeWidth={2.2} />
      )}
      {children}
    </button>
  );
}

export function Card({
  title,
  subtitle,
  icon,
  action,
  children,
  className,
  flush,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  icon?: IconName;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  flush?: boolean;
}) {
  return (
    <section className={cx('min-w-0 rounded-2xl border border-[#E2E8F0] bg-white shadow-2xs', flush && 'overflow-hidden', className)}>
      {(title || action || subtitle) && (
        <header
          className={cx(
            'flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white px-5 py-4 sm:px-6',
            !flush && 'rounded-t-2xl',
          )}
        >
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-base font-bold text-[#1D1D1F]">
              {icon && <Icon name={icon} className="h-[18px] w-[18px] shrink-0 text-primary-500" />}
              <span>{title}</span>
            </h2>
            {subtitle && <p className="mt-0.5 text-xs text-[#596579]">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={flush ? 'min-w-0' : 'min-w-0 p-5 sm:p-6'}>{children}</div>
    </section>
  );
}

const tones = {
  blue: 'bg-primary-50 text-primary-700 ring-primary-200',
  green: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-900 ring-amber-200',
  red: 'bg-red-50 text-red-800 ring-red-200',
  gray: 'bg-[#EDF2F7] text-[#4A5568] ring-[#E2E8F0]',
};
const dots = {
  blue: 'bg-primary-500',
  green: 'bg-emerald-600',
  amber: 'bg-amber-600',
  red: 'bg-red-600',
  gray: 'bg-[#596579]',
};
const bars = {
  blue: 'border-l-primary-500',
  green: 'border-l-emerald-600',
  amber: 'border-l-amber-500',
  red: 'border-l-red-600',
  gray: 'border-l-[#CBD5E0]',
};
export type Tone = keyof typeof tones;

export function Pill({ tone = 'gray', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ring-inset',
        tones[tone],
      )}
    >
      <span className={cx('h-1.5 w-1.5 rounded-full', dots[tone])} aria-hidden="true" />
      {children}
    </span>
  );
}

export function Alert({ tone = 'blue', title, children }: { tone?: Tone; title?: ReactNode; children?: ReactNode }) {
  const icon: IconName = tone === 'green' ? 'check' : tone === 'red' ? 'alert' : tone === 'amber' ? 'alert' : 'info';
  return (
    <div
      role={tone === 'red' ? 'alert' : 'status'}
      className={cx('rise flex gap-2.5 rounded-xl border-l-4 px-4 py-3 text-sm ring-1 ring-inset', tones[tone], bars[tone])}
    >
      <Icon name={icon} className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.2} />
      <div className="min-w-0">
        {title && <p className="font-bold">{title}</p>}
        {children}
      </div>
    </div>
  );
}

export function Stat({
  label,
  value,
  tone = 'gray',
  active,
  onClick,
}: {
  label: string;
  value: ReactNode;
  tone?: Tone;
  active?: boolean;
  onClick?: () => void;
}) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cx(
        'min-h-[44px] rounded-xl border bg-white px-4 py-3 text-left shadow-2xs transition',
        active ? 'border-primary-500 ring-2 ring-primary-500/20' : 'border-[#E2E8F0]',
        onClick && 'cursor-pointer hover:border-primary-300 hover:bg-primary-50/40',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-2xl font-bold text-[#1D1D1F] tabular-nums">{value}</span>
        <span className={cx('h-2.5 w-2.5 rounded-full', dots[tone])} aria-hidden="true" />
      </div>
      <div className="mt-0.5 text-xs font-semibold text-[#596579]">{label}</div>
    </Tag>
  );
}

/** Clean Apple-style segmented switcher for top-level portal views. */
export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; count?: number }[];
}) {
  return (
    <div
      role="tablist"
      className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-[#E2E8F0] bg-white p-1 shadow-2xs"
    >
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={cx(
              'inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-all duration-200 ease-in-out md:min-h-[34px]',
              active ? 'bg-primary-500 text-white shadow-2xs' : 'text-[#4A5568] hover:bg-[#EDF2F7] hover:text-[#1D1D1F]',
            )}
          >
            <span>{opt.label}</span>
            {opt.count !== undefined && (
              <span
                className={cx(
                  'rounded-full px-1.5 py-0.5 text-xs font-bold tabular-nums',
                  active ? 'bg-white/20 text-white' : 'bg-[#EDF2F7] text-[#4A5568]',
                )}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Sleek horizontal pill filter bar replacing stacked multi-box stat cards. */
export function FilterBar<T extends string>({
  value,
  onChange,
  items,
}: {
  value: T;
  onChange: (v: T) => void;
  items: { key: T; label: string; count: number; tone?: Tone }[];
}) {
  return (
    <div className="flex flex-wrap items-center gap-2" role="group">
      {items.map((item) => {
        const active = value === item.key;
        return (
          <button
            key={item.key}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(item.key)}
            className={cx(
              'inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-all duration-200 ease-in-out md:min-h-[36px]',
              active
                ? 'border-primary-500 bg-primary-500 text-white shadow-2xs'
                : 'border-[#E2E8F0] bg-white text-[#4A5568] hover:border-primary-300 hover:text-[#2D3748]',
            )}
          >
            {item.tone && !active && (
              <span className={cx('h-2 w-2 rounded-full', dots[item.tone])} aria-hidden="true" />
            )}
            <span>{item.label}</span>
            <span
              className={cx(
                'rounded-full px-2 py-0.5 text-xs font-bold tabular-nums',
                active ? 'bg-white/20 text-white' : 'bg-[#EDF2F7] text-[#596579]',
              )}
            >
              {item.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export const Empty = ({ children, icon = 'file' }: { children: ReactNode; icon?: IconName }) => (
  <div className="flex flex-col items-center gap-2.5 py-12 text-center text-sm text-[#596579]">
    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#EDF2F7] text-[#596579]">
      <Icon name={icon} className="h-5 w-5" />
    </span>
    {children}
  </div>
);

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="w-full max-w-full overflow-x-auto">
      <table className="w-full border-collapse">
        <thead className="border-b border-[#E2E8F0] bg-[#f8fafc]">
          <tr>
            {head.map((h, i) => (
              <th key={`${h}-${i}`} className="th">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E2E8F0]/70">{children}</tbody>
      </table>
    </div>
  );
}

export function Tabs<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: [T, string][];
}) {
  return (
    <SegmentedControl
      value={value}
      onChange={onChange}
      options={options.map(([val, label]) => ({ value: val, label }))}
    />
  );
}

/** Accessible collapsible accordion matching verify.gov.kh/faq. */
export function Accordion({ items }: { items: { id: string; question: string; answer: string }[] }) {
  const [openId, setOpenId] = useState<string | null>(items[0]?.id ?? null);
  const baseId = useId();
  return (
    <div className="divide-y divide-[#E2E8F0] border-y border-[#E2E8F0]">
      {items.map((item) => {
        const isOpen = openId === item.id;
        const panelId = `${baseId}-${item.id}`;
        return (
          <div key={item.id}>
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => setOpenId(isOpen ? null : item.id)}
              className="flex min-h-[52px] w-full cursor-pointer items-center justify-between gap-4 px-4 py-3.5 text-left text-base font-bold text-[#333333] transition-colors duration-200 ease-in-out hover:bg-black/[0.03]"
            >
              <span>{item.question}</span>
              <Icon
                name="chevronDown"
                className={cx('h-5 w-5 shrink-0 text-[#4A5568] transition-transform duration-200 ease-in-out', isOpen && 'rotate-180')}
              />
            </button>
            <div
              id={panelId}
              aria-hidden={!isOpen}
              className={cx(
                'grid transition-[grid-template-rows,opacity] duration-250 ease-in-out',
                isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
              )}
            >
              <div className="overflow-hidden">
                <div className="px-4 pb-4 pt-1 text-base leading-relaxed text-[#4A5568]">{item.answer}</div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Accessible confirmation dialog replacing window.confirm. */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  busy,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="modal-in w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl"
      >
        <h2 id={titleId} className="text-lg font-bold text-[#2D3748]">
          {title}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[#4A5568]">{body}</p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button variant="danger" busy={busy} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Small "DEMO" marker shown next to prefilled fields in DEMO_MODE. */
export function Prefilled() {
  const { t } = useI18n();
  return (
    <span className="ml-1.5 rounded-sm bg-amber-100 px-1.5 py-0.5 align-middle text-[11px] font-semibold tracking-wide text-amber-900 uppercase">
      {t('common.demoTag')}
    </span>
  );
}

export function Qr({ value, size = 180 }: { value: string; size?: number }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    void QRCode.toDataURL(value, { width: size * 2, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#00151f' } }).then(setSrc);
  }, [value, size]);
  return src ? (
    <img src={src} width={size} height={size} alt="Certificate QR code" />
  ) : (
    <div style={{ width: size, height: size }} className="rounded bg-[#f2f2f2]" />
  );
}

export function CopyButton({ value, children }: { value: string; children?: ReactNode }) {
  const { t } = useI18n();
  const [done, setDone] = useState(false);
  const [fallback, setFallback] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
      setFallback(false);
      setTimeout(() => setDone(false), 1800);
    } catch {
      setFallback(true);
    }
  };

  return (
    <div className="inline-flex flex-col items-start gap-2">
      <Button variant="secondary" icon={done ? 'check' : 'copy'} onClick={copy}>
        {done ? t('common.copied') : (children ?? t('common.copyCode'))}
      </Button>
      {fallback && (
        <div className="w-full max-w-xs rounded-md border border-[#E2E8F0] bg-[#f8fafc] p-2 text-xs text-[#4A5568]">
          <p className="mb-1 font-medium">{t('common.copyFallback')}</p>
          <input
            type="text"
            readOnly
            value={value}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full rounded border border-[#E2E8F0] bg-white px-2 py-1 font-mono text-xs text-[#333333]"
          />
        </div>
      )}
    </div>
  );
}

/** Small tag on every value read from the organizer's CamDX sandbox (staff portals). */
export function SandboxTag() {
  const { t } = useI18n();
  return (
    <span
      title={t('common.sandboxTagHint')}
      className="ml-1 inline-flex items-center rounded border border-violet-200 bg-violet-50 px-1.5 py-px align-middle font-mono text-[10px] font-semibold uppercase tracking-wide text-violet-700"
    >
      {t('common.sandboxTag')}
    </span>
  );
}

export type DataSourceInfo = { data_source?: 'sandbox' | 'local'; offline?: boolean };

/** "offline data" when the sandbox was asked for but could not be reached. Nothing when all is well. */
export function DataSourceBadge({ info }: { info?: DataSourceInfo }) {
  const { t } = useI18n();
  if (!info?.offline) return null;
  return (
    <span title={t('common.offlineTagHint')} className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200 ring-inset">
      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
      {t('common.offlineTag')}
    </span>
  );
}
