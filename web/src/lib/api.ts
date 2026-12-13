export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** JSON request. Cookies are httpOnly; the CSRF token is sent as a header on every change. */
export async function api<T = any>(path: string, options: { body?: object; csrf?: string; method?: string; cache?: RequestCache } = {}): Promise<T> {
  const method = options.method ?? (options.body ? 'POST' : 'GET');
  const headers: Record<string, string> = {};
  if (method !== 'GET') headers['content-type'] = 'application/json';
  if (options.csrf) headers['x-csrf-token'] = options.csrf;
  let res: Response;
  try {
    res = await fetch(path, { method, headers, body: method === 'GET' ? undefined : JSON.stringify(options.body ?? {}), credentials: 'same-origin', cache: options.cache });
  } catch {
    throw new ApiError(0, 'Cannot reach the server');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? data.message ?? `Request failed (${res.status})`);
  return data as T;
}

const zone = 'Asia/Phnom_Penh';
export const dateTime = (v: string) => new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: zone }).format(new Date(v));
export const time = (v: string) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: zone }).format(new Date(v));
export const date = (v: string) => new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: zone }).format(new Date(v.length === 10 ? `${v}T00:00:00+07:00` : v));
