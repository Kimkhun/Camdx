export type Lang = 'en' | 'km';

export type InterpolationVars = Record<string, string | number>;

const KH_ZONE = 'Asia/Phnom_Penh';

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
  const locale = lang === 'km' ? 'km-KH' : 'en-GB';
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: KH_ZONE,
  }).format(new Date(v));
}

export function formatTime(v: string, lang: Lang): string {
  const locale = lang === 'km' ? 'km-KH' : 'en-GB';
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: KH_ZONE,
  }).format(new Date(v));
}

export function formatDate(v: string, lang: Lang): string {
  const locale = lang === 'km' ? 'km-KH' : 'en-GB';
  const normalized = v.length === 10 ? `${v}T00:00:00+07:00` : v;
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: KH_ZONE,
  }).format(new Date(normalized));
}
