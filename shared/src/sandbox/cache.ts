// In-memory copy of the small sandbox collections we read, refreshed every 10 minutes.
// The dataset is frozen (2026-12-02) and tiny (~700 records), so a cache is both faster and kinder to the API.
// If the sandbox cannot be reached and nothing was ever loaded, callers fall back to our local mocks
// and the UI shows an "offline data" badge.
import { log } from '../mask.ts';
import { sandboxClient } from './client.ts';
import type { SandboxClient } from './client.ts';
import { SANDBOX_SNAPSHOT, normDocRef } from './mapping.ts';
import type { BirthNotice, CivilRecord, Coverage, Facility, GeoArea, Household, IdentityDocument, LostReport, Person, Residence, ServiceApplication, ServiceDefinition } from './types.ts';

/** Collection name → list route and fixed filters. */
export const COLLECTIONS = {
  people: { path: '/moi/open-api/v1/people', filters: {} },
  identityDocuments: { path: '/moi/open-api/v1/identity-documents', filters: {} },
  households: { path: '/moi/open-api/v1/households', filters: {} },
  residences: { path: '/moi/open-api/v1/residences', filters: {} },
  civilRecords: { path: '/moi/open-api/v1/civil-records', filters: {} },
  serviceDefinitions: { path: '/moi/open-api/v1/service-definitions', filters: { service_type: 'BIRTH' } },
  // Beyond the brief, small and useful: the birth-registration applications, and lost-card reports behind LOST IDs.
  serviceApplications: { path: '/moi/open-api/v1/service-applications', filters: {} },
  lostReports: { path: '/moi/open-api/v1/lost-reports', filters: {} },
  facilities: { path: '/moh/open-api/v1/facilities', filters: {} },
  birthNotices: { path: '/moh/open-api/v1/birth-notices', filters: {} },
  geoAreas: { path: '/mop/open-api/v1/geo-areas', filters: {} },
  idpoor: { path: '/mop/open-api/v1/coverages', filters: { programme_code: 'IDPOOR' } },
  familyPackage: { path: '/mosvy/open-api/v1/coverages', filters: { programme_code: 'FAMILY_PACKAGE' } },
  hef: { path: '/moh/open-api/v1/coverages', filters: { programme_code: 'HEF' } },
} as const;

export type CollectionName = keyof typeof COLLECTIONS;
export type Snapshot = {
  people: Person[]; identityDocuments: IdentityDocument[]; households: Household[]; residences: Residence[];
  civilRecords: CivilRecord[]; serviceDefinitions: ServiceDefinition[]; serviceApplications: ServiceApplication[]; lostReports: LostReport[]; facilities: Facility[]; birthNotices: BirthNotice[];
  geoAreas: GeoArea[]; idpoor: Coverage[]; familyPackage: Coverage[]; hef: Coverage[];
};

export const REFRESH_MS = 10 * 60_000;

export type SandboxStatus = {
  data_source: 'sandbox' | 'local';
  /** DATA_SOURCE=sandbox. Requested but data_source 'local' means the sandbox is offline: show the badge. */
  requested: boolean;
  online: boolean;
  configured: boolean;
  last_refresh: string | null;
  last_error: string | null;
  counts: Partial<Record<CollectionName, number>>;
  snapshot_date: string;
  api_version: string;
};

export type SandboxCache = ReturnType<typeof createSandboxCache>;

export function createSandboxCache(options: {
  client: SandboxClient | null;
  service: string;
  collections?: CollectionName[];
  wanted?: boolean; // DATA_SOURCE=sandbox
}) {
  const names = options.collections ?? (Object.keys(COLLECTIONS) as CollectionName[]);
  const wanted = options.wanted ?? true;
  let data: Partial<Snapshot> | null = null;
  let online = false;
  let lastRefresh: Date | null = null;
  let lastError: string | null = options.client ? null : 'SANDBOX_TOKEN not set';
  let nidIndex = new Map<string, IdentityDocument>();
  let byPerson = new Map<string, Person>();
  let timer: ReturnType<typeof setInterval> | null = null;

  function buildIndexes(d: Partial<Snapshot>) {
    // The API cannot filter by ID number, so we index it ourselves: NATIONAL_ID document_ref → that document
    // (whatever its status, so a LOST or EXPIRED card is still found and reported as such).
    nidIndex = new Map((d.identityDocuments ?? []).filter((x) => x.document_type === 'NATIONAL_ID').map((x) => [normDocRef(x.document_ref), x]));
    byPerson = new Map((d.people ?? []).map((p) => [p.id, p]));
  }

  /** Loads every collection. All or nothing: a half-loaded snapshot is never served. */
  async function refresh(): Promise<boolean> {
    if (!options.client || !wanted) return false;
    try {
      const loaded = await Promise.all(names.map(async (n) => [n, await options.client!.listAll(COLLECTIONS[n].path, { ...COLLECTIONS[n].filters })] as const));
      data = Object.fromEntries(loaded) as Partial<Snapshot>;
      buildIndexes(data);
      online = true;
      lastRefresh = new Date();
      lastError = null;
      log(options.service, `sandbox cache loaded: ${loaded.map(([n, v]) => `${n} ${v.length}`).join(', ')}`);
      return true;
    } catch (e) {
      online = false;
      lastError = (e as Error).message;
      log(options.service, `sandbox cache refresh failed (${lastError}); ${data ? 'keeping the last good copy' : 'using local mock data'}`);
      return false;
    }
  }

  return {
    /** Loads once, then every 10 minutes. Never throws: a dead sandbox must not stop the service starting. */
    async start(): Promise<void> {
      await refresh();
      if (options.client && wanted && !timer) {
        timer = setInterval(() => void refresh(), REFRESH_MS);
        timer.unref();
      }
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    },
    refresh,
    /**
     * One person's residences or civil records, asked live from /moi/open-api/v1/people/{id}/... as the brief says.
     * If the live call fails, the same answer is worked out from the cached collection, and `via` says so.
     */
    async personList<T extends Residence | CivilRecord>(sub: 'residences' | 'civil-records', personId: string, filters: Record<string, string> = {}): Promise<{ items: T[]; via: 'live' | 'cache' }> {
      if (options.client && online) {
        try {
          return { items: await options.client.listAll<T>(`/moi/open-api/v1/people/${encodeURIComponent(personId)}/${sub}`, filters), via: 'live' };
        } catch {
          /* fall through to the cache */
        }
      }
      const all = (sub === 'residences' ? data?.residences : data?.civilRecords) ?? [];
      const mine = all.filter((x) => x.person_id === personId || ('related_person_id' in x && x.related_person_id === personId));
      return { items: mine.filter((x) => Object.entries(filters).every(([k, v]) => (x as Record<string, unknown>)[k] === v)) as T[], via: 'cache' };
    },
    /** True when callers should read sandbox data. False → use local mocks and show "offline data". */
    active: (): boolean => wanted && data !== null,
    data: (): Partial<Snapshot> => data ?? {},
    personById: (id: string): Person | undefined => byPerson.get(id),
    nationalIdDocument: (ref: string): IdentityDocument | undefined => nidIndex.get(normDocRef(ref)),
    status(): SandboxStatus {
      return {
        data_source: wanted && data ? 'sandbox' : 'local',
        requested: wanted,
        online,
        configured: options.client !== null,
        last_refresh: lastRefresh?.toISOString() ?? null,
        last_error: lastError,
        counts: data ? Object.fromEntries(names.map((n) => [n, data![n]?.length ?? 0])) : {},
        snapshot_date: SANDBOX_SNAPSHOT.snapshot_date,
        api_version: SANDBOX_SNAPSHOT.api_version,
      };
    },
  };
}

/** Reads DATA_SOURCE, SANDBOX_BASE_URL and SANDBOX_TOKEN. Missing token → local mocks, with one log line. */
export function sandboxFromEnv(service: string, collections?: CollectionName[]): SandboxCache {
  const wanted = (process.env.DATA_SOURCE ?? 'local') === 'sandbox';
  const token = process.env.SANDBOX_TOKEN ?? '';
  const baseUrl = process.env.SANDBOX_BASE_URL || 'https://sbh-api.tsc.gov.kh';
  if (wanted && !token) log(service, 'DATA_SOURCE=sandbox but SANDBOX_TOKEN is not set: using local mock data');
  const client = wanted && token ? sandboxClient({ baseUrl, token, service }) : null;
  return createSandboxCache({ client, service, collections, wanted });
}
