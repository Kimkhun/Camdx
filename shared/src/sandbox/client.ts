// Client for the CamDX Hackathon sandbox API (read-only, fictional data, frozen 2026-12-02).
// Backend only: the API has no CORS, and the token must never reach a browser, git or a log line.
import { log } from '../mask.ts';
import type { Page, SandboxErrorBody } from './types.ts';

/** Query filters each list route documents (OpenAPI v0.4.0). Anything else is a 400, so we refuse it before sending. */
export const DOCUMENTED_FILTERS: Record<string, readonly string[]> = {
  '/moi/open-api/v1/people': ['identity_status', 'civil_registration_status'],
  '/moi/open-api/v1/identity-documents': ['person_id', 'document_type', 'status', 'household_id'],
  '/moi/open-api/v1/households': ['member_ids', 'area_id', 'status'],
  '/moi/open-api/v1/residences': ['person_id', 'household_id', 'area_id', 'status'],
  '/moi/open-api/v1/civil-records': ['record_type', 'person_id', 'related_person_id', 'birth_notice_id', 'registration_area_id', 'status'],
  '/moi/open-api/v1/service-definitions': ['provider_id', 'service_type'],
  '/moi/open-api/v1/service-applications': ['service_id', 'applicant_id', 'related_person_id', 'status'],
  '/moi/open-api/v1/lost-reports': ['person_id', 'document_id', 'area_id', 'status'],
  '/moh/open-api/v1/facilities': ['organization_id', 'facility_type', 'area_id'],
  '/moh/open-api/v1/birth-notices': ['child_id', 'parent_id', 'facility_id', 'area_id', 'status', 'guardian_id'],
  '/mop/open-api/v1/geo-areas': ['code', 'level', 'parent_code'],
  '/mop/open-api/v1/coverages': ['programme_code', 'person_id', 'household_id', 'status'],
  '/mosvy/open-api/v1/coverages': ['programme_code', 'person_id', 'household_id', 'status'],
  '/moh/open-api/v1/coverages': ['programme_code', 'person_id', 'household_id', 'status'],
  // Sub-resources of one person: same filters as the collection they list.
  '/moi/open-api/v1/people/{id}/households': ['member_ids', 'area_id', 'status'],
  '/moi/open-api/v1/people/{id}/residences': ['person_id', 'household_id', 'area_id', 'status'],
  '/moi/open-api/v1/people/{id}/civil-records': ['record_type', 'person_id', 'related_person_id', 'birth_notice_id', 'registration_area_id', 'status'],
  '/moi/open-api/v1/people/{id}/identity-documents': ['person_id', 'document_type', 'status', 'household_id'],
};

export const PAGE_LIMIT = 100; // the API's maximum
export const SANDBOX_TRIES = 3;
export const SANDBOX_BACKOFF_MS = [400, 1200];
export const SANDBOX_TIMEOUT_MS = 8_000;

export class SandboxError extends Error {
  status: number;
  correlationId: string | null;
  constructor(status: number, message: string, correlationId: string | null) {
    super(message);
    this.status = status;
    this.correlationId = correlationId;
  }
}

/** Retry only "no answer", rate limiting and server-side trouble. A 400/401/403/404 would fail the same way again. */
export const sandboxRetryable = (status: number): boolean => status === 0 || status === 429 || status >= 500;

export type SandboxConfig = {
  baseUrl: string;
  token: string;
  service: string; // our service name, for log lines
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
  fetch?: typeof fetch;
};

export type SandboxClient = ReturnType<typeof sandboxClient>;

const templateOf = (path: string) => path.replace(/\/people\/[^/]+\//, '/people/{id}/');

export function sandboxClient(config: SandboxConfig) {
  const { baseUrl, token, service } = config;
  const timeoutMs = config.timeoutMs ?? SANDBOX_TIMEOUT_MS;
  const sleep = config.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const doFetch = config.fetch ?? fetch;
  if (!token) throw new Error('SANDBOX_TOKEN is not set');

  async function get<T>(path: string, query: Record<string, string | number | undefined> = {}): Promise<T> {
    const url = new URL(path, baseUrl);
    for (const [k, v] of Object.entries(query)) if (v !== undefined) url.searchParams.set(k, String(v));
    let last: SandboxError = new SandboxError(0, 'sandbox unreachable', null);
    for (let attempt = 1; attempt <= SANDBOX_TRIES; attempt++) {
      try {
        const res = await doFetch(url, {
          headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (res.ok) return (await res.json()) as T;
        const body = (await res.json().catch(() => null)) as Partial<SandboxErrorBody> | null;
        const correlationId = body?.correlation_id ?? res.headers.get('x-correlation-id');
        last = new SandboxError(res.status, body?.message ?? `HTTP ${res.status}`, correlationId);
      } catch (e) {
        last = new SandboxError(0, (e as Error).name === 'TimeoutError' ? 'sandbox timed out' : 'sandbox unreachable', null);
      }
      // The path only, never the full URL with its query, and never a header: the token stays out of logs.
      log(service, `sandbox GET ${path} failed: ${last.status || 'no answer'} ${last.message}${last.correlationId ? ` (correlation_id ${last.correlationId})` : ''}${attempt < SANDBOX_TRIES && sandboxRetryable(last.status) ? `, try ${attempt + 1} of ${SANDBOX_TRIES}` : ''}`);
      if (!sandboxRetryable(last.status) || attempt === SANDBOX_TRIES) break;
      await sleep(SANDBOX_BACKOFF_MS[attempt - 1] ?? 1200);
    }
    throw last;
  }

  /** One page of a list route. Only documented filters are sent. */
  async function list<T>(path: string, filters: Record<string, string> = {}, offset = 0, limit = PAGE_LIMIT): Promise<Page<T>> {
    const allowed = DOCUMENTED_FILTERS[templateOf(path)];
    if (!allowed) throw new Error(`no documented filters recorded for ${path}`);
    for (const k of Object.keys(filters)) if (!allowed.includes(k)) throw new Error(`${path} does not accept the filter "${k}"`);
    return get<Page<T>>(path, { ...filters, limit, offset });
  }

  /** Every record of a list route, page by page (100 at a time). */
  async function listAll<T>(path: string, filters: Record<string, string> = {}): Promise<T[]> {
    const items: T[] = [];
    for (let offset = 0, guard = 0; guard < 200; guard++) {
      const page = await list<T>(path, filters, offset);
      items.push(...page.items);
      offset += page.items.length;
      if (page.items.length === 0 || offset >= page.total) break;
    }
    return items;
  }

  return { get, list, listAll };
}
