export type Lang = 'en' | 'km';

export type InterpolationVars = Record<string, string | number>;

const KH_ZONE = 'Asia/Phnom_Penh';
/** Times are stored in UTC and always shown in Cambodian time, whatever the browser's time zone. */
export const ZONE_LABEL = 'ICT';
const KH_MONTHS = ['មករា', 'កុម្ភៈ', 'មីនា', 'មេសា', 'ឧសភា', 'មិថុនា', 'កក្កដា', 'សីហា', 'កញ្ញា', 'តុលា', 'វិច្ឆិកា', 'ធ្នូ'];
const KH_DATE_PARTS = new Intl.DateTimeFormat('en-GB', {
  year: 'numeric', month: 'numeric', day: '2-digit', timeZone: KH_ZONE,
});
const KH_HOURS_MINUTES = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit', minute: '2-digit', timeZone: KH_ZONE,
});

// Some browsers fall back to English month names for km-KH.
export function khmerCalendarDate(year: string | number | undefined, month: number, day?: string): string {
  return [day, KH_MONTHS[month - 1], year].filter((part) => part !== undefined).join(' ');
}

function khmerDate(value: Date, withYear: boolean): string {
  const parts = Object.fromEntries(KH_DATE_PARTS.formatToParts(value).map(({ type, value }) => [type, value]));
  return khmerCalendarDate(withYear ? parts.year : undefined, Number(parts.month), parts.day);
}

export function resolveInitialLang(saved: string | null | undefined, defaultLang: Lang = 'en'): Lang {
  if (saved === 'km' || saved === 'en') return saved;
  return defaultLang;
}

export function interpolate(template: string, vars?: InterpolationVars): string {
  if (!vars) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) =>
    Object.hasOwn(vars, key) ? String(vars[key]) : match,
  );
}

export function createTranslator<Dict extends Record<string, string>>(
  dicts: Record<Lang, Dict>,
  lang: Lang,
) {
  const active = dicts[lang];
  return function t<K extends keyof Dict & string>(key: K, vars?: InterpolationVars): string {
    return interpolate(active[key], vars);
  };
}

export function formatDateTime(v: string, lang: Lang): string {
  const value = new Date(v);
  if (lang === 'km') return `${khmerDate(value, false)}, ${KH_HOURS_MINUTES.format(value)} ${ZONE_LABEL}`;
  const text = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: KH_ZONE,
  }).format(value);
  return `${text} ${ZONE_LABEL}`;
}

export function formatTime(v: string, lang: Lang): string {
  const locale = lang === 'km' ? 'km-KH' : 'en-GB';
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: KH_ZONE,
  }).format(new Date(v)) + ` ${ZONE_LABEL}`;
}

/**
 * The value for an <input type="datetime-local"> showing this moment in Cambodian time ("2026-12-11T16:07").
 * Cambodia has no daylight saving time, so it is always UTC+7.
 */
export function toKhLocalInput(at: Date | number = Date.now()): string {
  return new Date(new Date(at).getTime() + 7 * 3600_000).toISOString().slice(0, 16);
}

/** Reads a datetime-local value as Cambodian time and returns the UTC instant, whatever the browser's time zone. */
export function fromKhLocalInput(value: string): string {
  return new Date(`${value.length === 16 ? `${value}:00` : value}+07:00`).toISOString();
}

export function formatDate(v: string, lang: Lang): string {
  const normalized = v.length === 10 ? `${v}T00:00:00+07:00` : v;
  const value = new Date(normalized);
  if (lang === 'km') return khmerDate(value, true);
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: KH_ZONE,
  }).format(value);
}
