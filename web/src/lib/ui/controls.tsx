import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';
import {
  composeLocalDateTime,
  formatDisplayDate,
  formatDisplayDateTime,
  formatMonthYear,
  getCalendarDays,
  parseIsoDate,
  parseLocalDateTime,
} from '../date-picker.ts';
import { useI18n } from '../i18n/index.tsx';
import { computePopoverPosition } from '../popover.ts';
import type { PopoverPosition } from '../popover.ts';
import { cx } from './cx.ts';
import { Icon } from './icons.tsx';

export type SelectOption = {
  value: string;
  label: string;
  sublabel?: string;
};

/** Custom accessible pop-up Select dropdown (portaled + viewport-clamped across Safari/Chrome/Firefox). */
export function Select({
  value,
  onChange,
  options,
  placeholder,
  searchable = false,
  searchPlaceholder,
  ariaLabel,
  disabled = false,
  required = false,
  compact = false,
  panelMinWidth,
  zIndexClass = 'z-[60]',
  dataAttr,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  required?: boolean;
  compact?: boolean;
  panelMinWidth?: number;
  zIndexClass?: string;
  dataAttr?: string;
  className?: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const [pos, setPos] = useState<PopoverPosition & { width: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const selected = useMemo(() => options.find((o) => o.value === value), [options, value]);

  const { visible, totalMatches } = useMemo(() => {
    const term = query.trim().toLowerCase();
    const matched = term
      ? options.filter(
          (o) =>
            o.label.toLowerCase().includes(term) ||
            o.value.toLowerCase().includes(term) ||
            (o.sublabel ?? '').toLowerCase().includes(term),
        )
      : options;
    const sliced = matched.slice(0, 120);
    if (selected && !term && !sliced.some((o) => o.value === selected.value)) {
      sliced.unshift(selected);
    }
    return { visible: sliced, totalMatches: matched.length };
  }, [options, query, selected]);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const minW = panelMinWidth ?? 220;
    // A wide trigger (a full-row field) must not give a full-screen list: cap the width and, below, the height.
    const panelWidth = Math.min(Math.max(Math.min(rect.width, 560), minW), window.innerWidth - 24);
    const estHeight = (searchable ? 56 : 0) + Math.min(256, Math.max(48, visible.length * 40)) + 28;
    const computed = computePopoverPosition({
      triggerRect: rect,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      panelWidth,
      panelHeight: estHeight,
    });
    setPos({ ...computed, maxHeight: Math.min(computed.maxHeight, 360), width: panelWidth });
  }, [panelMinWidth, searchable, visible.length]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    setHighlight(Math.max(0, visible.findIndex((o) => o.value === value)));
    if (searchable) setTimeout(() => searchRef.current?.focus(), 10);
  }, [open, searchable]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (rootRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onReposition = () => updatePosition();
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open, updatePosition]);

  const choose = (val: string) => {
    onChange(val);
    setOpen(false);
    setQuery('');
  };

  const handleKeyDown = (e: ReactKeyboardEvent) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlight((h) => Math.min(visible.length - 1, h + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlight((h) => Math.max(0, h - 1));
    } else if (e.key === 'Enter' && visible[highlight]) {
      e.preventDefault();
      choose(visible[highlight].value);
    }
  };

  return (
    <div ref={rootRef} className={cx('relative mt-1.5 w-full min-w-0', className)} onKeyDown={handleKeyDown}>
      {required && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value}
          onChange={() => {}}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-px w-full opacity-0"
        />
      )}
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => setOpen((o) => !o)}
        className={cx(
          'flex w-full min-w-0 cursor-pointer items-center justify-between gap-1.5 rounded-lg border bg-white text-left shadow-2xs transition-all duration-150 ease-in-out',
          compact ? 'min-h-[34px] px-2.5 py-1 text-sm' : 'min-h-[44px] px-3.5 py-2 text-base md:min-h-[40px] md:text-sm',
          open ? 'border-primary-500 ring-3 ring-[#4299e1]/30' : 'border-[#E2E8F0] hover:border-[#CBD5E0]',
          disabled && 'cursor-not-allowed bg-[#f2f2f2] opacity-60',
        )}
      >
        <span className={cx('min-w-0 flex-1 truncate', selected ? 'font-medium text-[#1d1d1f]' : 'text-[#596579]')}>
          {selected ? selected.label : (placeholder ?? '—')}
        </span>
        <Icon
          name="chevronDown"
          className={cx(
            'h-4 w-4 shrink-0 text-[#596579] transition-transform duration-200 ease-in-out',
            open && 'rotate-180 text-primary-500',
          )}
        />
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            ref={popoverRef}
            data-popover-child={dataAttr}
            style={{
              left: pos.left,
              top: pos.top,
              bottom: pos.bottom,
              width: pos.width,
              maxHeight: pos.maxHeight,
            }}
            className={cx(
              'fixed flex flex-col overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-xl',
              zIndexClass,
              pos.placement === 'top' ? 'pop-in-up' : 'pop-in',
            )}
          >
            {searchable && (
              <div className="shrink-0 border-b border-[#E2E8F0] p-2">
                <div className="relative">
                  <Icon name="search" className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-[#596579]" />
                  <input
                    ref={searchRef}
                    type="search"
                    className="w-full rounded-md border border-[#E2E8F0] bg-[#f8f9fb] py-2 pr-3 pl-8 text-sm text-[#1d1d1f] placeholder:text-[#596579] transition-colors duration-150 ease-in-out focus:border-primary-500 focus:bg-white focus:outline-none"
                    placeholder={searchPlaceholder ?? t('select.search')}
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setHighlight(0);
                    }}
                  />
                </div>
              </div>
            )}

            <ul id={listId} role="listbox" className="min-h-0 flex-1 overflow-y-auto py-1">
              {!visible.length ? (
                <li className="px-3.5 py-4 text-center text-sm text-[#596579]">{t('select.noMatches')}</li>
              ) : (
                visible.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isActive = idx === highlight;
                  return (
                    <li
                      key={opt.value}
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setHighlight(idx)}
                      onClick={() => choose(opt.value)}
                      className={cx(
                        'flex cursor-pointer items-center justify-between gap-2 px-3.5 py-2 text-sm transition-colors duration-150 ease-in-out',
                        isSelected
                          ? 'bg-primary-50 font-semibold text-primary-600'
                          : isActive
                            ? 'bg-[#f2f4f7] text-[#1d1d1f]'
                            : 'text-[#333333]',
                      )}
                    >
                      <span className="min-w-0">
                        <span className="block truncate">{opt.label}</span>
                        {opt.sublabel && <span className="block font-mono text-xs text-[#596579]">{opt.sublabel}</span>}
                      </span>
                      {isSelected && <Icon name="check" className="h-4 w-4 shrink-0 text-primary-500" />}
                    </li>
                  );
                })
              )}
            </ul>
            {totalMatches > visible.length && (
              <div className="shrink-0 border-t border-[#E2E8F0] bg-[#f8f9fb] px-3 py-1.5 text-xs text-[#596579]">
                {t('select.moreShown', { shown: visible.length, total: totalMatches.toLocaleString() })}
              </div>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}

const WEEKDAYS_EN = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const WEEKDAYS_KM = ['អា', 'ច', 'អ', 'ព', 'ព្រ', 'សុ', 'ស'];
const HOURS = Array.from({ length: 24 }, (_, i) => ({ value: String(i), label: String(i).padStart(2, '0') }));
const MINUTES = Array.from({ length: 60 }, (_, i) => ({ value: String(i), label: String(i).padStart(2, '0') }));

function todayPhnomPenh(): string {
  return new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
}

/** Custom Apple-HIG Calendar Date & DateTime picker (portaled + viewport-clamped across all browsers). */
function BaseCalendarPicker({
  value,
  onChange,
  includeTime,
  required,
  ariaLabel,
}: {
  value: string;
  onChange: (next: string) => void;
  includeTime: boolean;
  required?: boolean;
  ariaLabel?: string;
}) {
  const { lang, t } = useI18n();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<PopoverPosition | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const parsedDt = includeTime ? parseLocalDateTime(value) : null;
  const datePart = includeTime ? (parsedDt?.date ?? '') : value;
  const parsedDate = parseIsoDate(datePart);

  const fallbackDate = parseIsoDate(todayPhnomPenh())!;
  const [viewYear, setViewYear] = useState(parsedDate?.year ?? fallbackDate.year);
  const [viewMonth, setViewMonth] = useState(parsedDate?.month ?? fallbackDate.month);

  useEffect(() => {
    if (parsedDate) {
      setViewYear(parsedDate.year);
      setViewMonth(parsedDate.month);
    }
  }, [value]);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const panelWidth = Math.min(308, window.innerWidth - 24);
    const panelHeight = includeTime ? 360 : 300;
    setPos(
      computePopoverPosition({
        triggerRect: rect,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        panelWidth,
        panelHeight,
      }),
    );
  }, [includeTime]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (!target) return;
      if (rootRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      if (target.closest('[data-popover-child="calendar-child"]')) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onReposition = () => updatePosition();
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open, updatePosition]);

  const cells = useMemo(() => getCalendarDays(viewYear, viewMonth), [viewYear, viewMonth]);
  const todayStr = todayPhnomPenh();
  const weekdays = lang === 'km' ? WEEKDAYS_KM : WEEKDAYS_EN;
  const display = includeTime ? formatDisplayDateTime(value, lang) : formatDisplayDate(value, lang);

  const shiftMonth = (delta: number) => {
    const d = new Date(Date.UTC(viewYear, viewMonth - 1 + delta, 1));
    setViewYear(d.getUTCFullYear());
    setViewMonth(d.getUTCMonth() + 1);
  };

  const pickDate = (iso: string) => {
    if (includeTime) {
      const h = parsedDt?.hour ?? 12;
      const m = parsedDt?.minute ?? 0;
      onChange(composeLocalDateTime(iso, h, m));
    } else {
      onChange(iso);
      setOpen(false);
    }
  };

  const pickToday = () => {
    const tDate = todayPhnomPenh();
    const p = parseIsoDate(tDate)!;
    setViewYear(p.year);
    setViewMonth(p.month);
    pickDate(tDate);
  };

  const yearOptions = useMemo(() => {
    const base = fallbackDate.year;
    return Array.from({ length: 30 }, (_, i) => {
      const y = String(base - 15 + i);
      return { value: y, label: y };
    });
  }, [fallbackDate.year]);

  return (
    <div ref={rootRef} className="relative mt-1.5 w-full min-w-0">
      {required && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value}
          onChange={() => {}}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-px w-full opacity-0"
        />
      )}
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cx(
          'flex min-h-[44px] w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-lg border bg-white px-3.5 py-2 text-left text-base shadow-2xs transition-all duration-150 ease-in-out md:min-h-[40px] md:text-sm',
          open ? 'border-primary-500 ring-3 ring-[#4299e1]/30' : 'border-[#E2E8F0] hover:border-[#CBD5E0]',
        )}
      >
        <span className={cx('min-w-0 flex-1 truncate font-medium', display ? 'text-[#1d1d1f]' : 'text-[#596579]')}>
          {display || 'YYYY-MM-DD'}
        </span>
        <Icon name="calendar" className="h-4 w-4 shrink-0 text-primary-500" />
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            ref={popoverRef}
            style={{
              left: pos.left,
              top: pos.top,
              bottom: pos.bottom,
              maxHeight: pos.maxHeight,
            }}
            className={cx(
              'fixed z-[60] w-[308px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white p-3 shadow-xl',
              pos.placement === 'top' ? 'pop-in-up' : 'pop-in',
            )}
          >
            {/* Month & Year controls */}
            <div className="mb-2 flex items-center justify-between gap-1.5">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-[#4A5568] transition-colors duration-150 ease-in-out hover:bg-[#EDF2F7]"
              >
                <Icon name="chevronLeft" className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-1.5">
                <span className="whitespace-nowrap text-sm font-bold text-[#1d1d1f]">{formatMonthYear(viewYear, viewMonth, lang)}</span>
                <div className="w-[86px] shrink-0">
                  <Select
                    compact
                    panelMinWidth={100}
                    zIndexClass="z-[70]"
                    dataAttr="calendar-child"
                    value={String(viewYear)}
                    onChange={(y) => setViewYear(Number(y))}
                    options={yearOptions}
                    className="!mt-0"
                    ariaLabel="Year"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-[#4A5568] transition-colors duration-150 ease-in-out hover:bg-[#EDF2F7]"
              >
                <Icon name="chevronRight" className="h-4 w-4" />
              </button>
            </div>

            {/* Weekday row */}
            <div className="mb-1 grid grid-cols-7 text-center">
              {weekdays.map((w) => (
                <span key={w} className="py-0.5 text-[11px] font-semibold text-[#596579]">
                  {w}
                </span>
              ))}
            </div>

            {/* 42-day grid */}
            <div className="grid grid-cols-7 place-items-center gap-0.5 text-center">
              {cells.map((cell) => {
                const isSelected = cell.date === datePart;
                const isToday = cell.date === todayStr;
                return (
                  <button
                    key={cell.date}
                    type="button"
                    onClick={() => pickDate(cell.date)}
                    className={cx(
                      'flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-xs font-semibold transition-all duration-150 ease-in-out active:scale-95',
                      isSelected
                        ? 'bg-primary-500 text-white shadow-2xs'
                        : isToday
                          ? 'bg-primary-50 font-bold text-primary-600 ring-1 ring-primary-300'
                          : cell.inMonth
                            ? 'text-[#1d1d1f] hover:bg-[#EDF2F7]'
                            : 'text-[#94a3b8] hover:bg-[#f8f9fb]',
                    )}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            {/* Time picker when includeTime is enabled */}
            {includeTime && (
              <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#E2E8F0] pt-2.5">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[#4A5568]">
                  <Icon name="clock" className="h-3.5 w-3.5 text-primary-500" />
                  {t('calendar.time')}
                </span>
                <div className="flex items-center gap-1.5">
                  <div className="w-[70px]">
                    <Select
                      compact
                      panelMinWidth={80}
                      zIndexClass="z-[70]"
                      dataAttr="calendar-child"
                      value={String(parsedDt?.hour ?? 12)}
                      onChange={(h) => onChange(composeLocalDateTime(datePart || todayStr, Number(h), parsedDt?.minute ?? 0))}
                      options={HOURS}
                      className="!mt-0"
                      ariaLabel="Hour"
                    />
                  </div>
                  <span className="font-bold text-[#596579]">:</span>
                  <div className="w-[70px]">
                    <Select
                      compact
                      panelMinWidth={80}
                      zIndexClass="z-[70]"
                      dataAttr="calendar-child"
                      value={String(parsedDt?.minute ?? 0)}
                      onChange={(m) => onChange(composeLocalDateTime(datePart || todayStr, parsedDt?.hour ?? 12, Number(m)))}
                      options={MINUTES}
                      className="!mt-0"
                      ariaLabel="Minute"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Footer actions */}
            <div className="mt-2.5 flex items-center justify-between border-t border-[#E2E8F0] pt-2">
              <button
                type="button"
                onClick={pickToday}
                className="cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold text-primary-600 transition-colors duration-150 ease-in-out hover:bg-primary-50"
              >
                {t('calendar.today')}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="cursor-pointer rounded-md bg-primary-500 px-3 py-1 text-xs font-semibold text-white transition-all duration-150 ease-in-out hover:bg-primary-600 active:scale-[0.98]"
              >
                {t('calendar.done')}
              </button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

export function DatePicker(props: {
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  ariaLabel?: string;
}) {
  return <BaseCalendarPicker {...props} includeTime={false} />;
}

export function DateTimePicker(props: {
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  ariaLabel?: string;
}) {
  return <BaseCalendarPicker {...props} includeTime={true} />;
}

/** Custom accessible Checkbox matching Apple HIG across all browsers. */
export function Checkbox({
  checked,
  onChange,
  required,
  children,
  className,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cx('relative flex cursor-pointer items-start gap-3 transition-colors duration-150 ease-in-out select-none', className)}>
      <input
        type="checkbox"
        required={required}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        className={cx(
          'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-all duration-150 ease-in-out peer-focus-visible:ring-3 peer-focus-visible:ring-[#4299e1]/50',
          checked
            ? 'border-primary-500 bg-primary-500 text-white'
            : 'border-[#CBD5E0] bg-white text-transparent hover:border-primary-400',
        )}
        aria-hidden="true"
      >
        {checked && <Icon name="check" className="check-pop h-3.5 w-3.5" />}
      </span>
      <span className="min-w-0 flex-1">{children}</span>
    </label>
  );
}
