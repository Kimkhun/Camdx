// Every translation between the organizer's sandbox vocabulary and Born Registered's own, in one place.
// Rule of thumb: sandbox ids (PERSON-, CIVIL-RECORD-, COVERAGE-, ...) are stored NEXT TO our ids, never instead of them.
import type { CivilRecord, Coverage, Facility, GeoArea, IdentityDocument, Person } from './types.ts';

// ---- Snapshot facts (shown on the exchange console and in DATA_SOURCES.md) ----
export const SANDBOX_SNAPSHOT = {
  api_version: '0.4.0',
  dataset: 'v1.0 (Num Plae Ai)',
  schema: '0.2',
  snapshot_date: '2026-12-02',
  label: 'CamDX Hackathon 2026 sandbox, fictional data, organizer-provided',
} as const;

// ---- Sex ----
// The sandbox uses F / M / UNSPECIFIED. Our UI words are female / male / unspecified.
// (Our own hospital forms store 'F' | 'M' for the baby, so they need no translation.)
export type OurSex = 'female' | 'male' | 'unspecified';
export const SEX: Record<NonNullable<Person['gender']>, OurSex> = { F: 'female', M: 'male', UNSPECIFIED: 'unspecified' };
export const sexOf = (p: Pick<Person, 'gender'>): OurSex => SEX[p.gender ?? 'UNSPECIFIED'] ?? 'unspecified';

// ---- Names ----
// Matching uses the English (romanised) first + last name, ignoring case and extra spaces.
// The UI shows full_name and full_name_kh as they are; they are never used for matching.
export const normName = (s: string | null | undefined): string => (s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
export const sameName = (a: string | null | undefined, b: string | null | undefined): boolean => normName(a) !== '' && normName(a) === normName(b);
export const displayName = (p: Person) => ({ full_name: p.full_name, full_name_kh: p.full_name_kh ?? null });

// ---- Civil record status ----
// PENDING has no detail in the sandbox, so it becomes whichever of our "not yet registered" states our own
// checklist says (new / needs_documents / waiting_for_name): we keep our sub-reason.
export type OurRecordStatus = 'new' | 'needs_documents' | 'waiting_for_name' | 'registered' | 'corrected' | 'revoked';
export function recordStatusOf(status: CivilRecord['status'], ourPendingState: 'new' | 'needs_documents' | 'waiting_for_name' = 'new'): OurRecordStatus {
  switch (status) {
    case 'PENDING': return ourPendingState;
    case 'REGISTERED': return 'registered';
    case 'CORRECTED': return 'corrected';
    case 'REVOKED': return 'revoked';
  }
}

// ---- Coverage (IDPOOR, FAMILY_PACKAGE, HEF) ----
// ELIGIBLE counts only while valid_until has not passed. UNKNOWN and PENDING mean "ask again later", not "no".
export type OurEligibility = 'eligible' | 'not_eligible' | 'check_pending';
export function eligibilityOf(c: Pick<Coverage, 'status' | 'valid_until'>, today: string): OurEligibility {
  switch (c.status) {
    case 'ELIGIBLE': return c.valid_until && c.valid_until < today ? 'not_eligible' : 'eligible';
    case 'NOT_ELIGIBLE':
    case 'EXPIRED': return 'not_eligible';
    case 'UNKNOWN':
    case 'PENDING': return 'check_pending';
  }
}

// ---- Identity document status ----
// VALID is the only status that passes. Any other status is shown with its reason (lost, revoked, expired).
export type DocumentCheck = { ok: boolean; icon: '✅' | '⚠️'; reason: null | 'lost' | 'revoked' | 'expired' };
export function documentCheckOf(d: Pick<IdentityDocument, 'status'>): DocumentCheck {
  if (d.status === 'VALID') return { ok: true, icon: '✅', reason: null };
  return { ok: false, icon: '⚠️', reason: d.status.toLowerCase() as DocumentCheck['reason'] };
}

// ---- Facility type ----
// Sandbox: HOSPITAL / HEALTH_CENTER / CLINIC. Whether a facility is public or private is OUR field and stays local.
export const FACILITY_TYPE: Record<Facility['facility_type'], 'hospital' | 'health_centre' | 'clinic'> = {
  HOSPITAL: 'hospital', HEALTH_CENTER: 'health_centre', CLINIC: 'clinic',
};

// ---- Areas ----
// Sandbox people live in GEO-AREA-xxxx areas with fictional AREA-xxxx codes. They are NOT DataEF codes.
// Sandbox people show sandbox area names; our own seed keeps real DataEF codes. Every label says which it is,
// and the two never share an unlabelled dropdown.
export type AreaLabel = { id: string; name: string; name_kh: string | null; level: string; source: 'sandbox' | 'dataef' };
export const sandboxArea = (a: GeoArea): AreaLabel => ({ id: a.id, name: a.name_en ?? a.name_kh, name_kh: a.name_kh, level: a.level.toLowerCase(), source: 'sandbox' });
export const areaSourceLabel = (source: AreaLabel['source']) => (source === 'sandbox' ? 'Sandbox area (fictional code)' : 'DataEF admin code');

// ---- National ID numbers ----
// Our seed uses 12-digit numbers; the sandbox's NATIONAL_ID document_ref looks like DOC-0001. Both are accepted.
export const NATIONAL_ID_PATTERN = /^(\d{9,12}|DOC-\d{4,6})$/;
export const normDocRef = (s: string): string => s.trim().toUpperCase();
