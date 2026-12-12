// Deep module resolving parent, spouse, marriage, household, and child relationships
// from the CamDX sandbox snapshot (MOI people/households/civil-records/residences/documents + MOH birth notices).
import { maskId } from '../mask.ts';
import type { Snapshot } from './cache.ts';
import { eligibleHousehold, householdCoverage } from './eligibility.ts';
import { normDocRef } from './mapping.ts';
import type { Person } from './types.ts';

export type PersonSummary = {
  person_id: string | null;
  national_id: string | null;
  national_id_masked: string | null;
  full_name: string;
  full_name_kh: string | null;
  first_name_en?: string | null;
  last_name_en?: string | null;
  first_name_kh?: string | null;
  last_name_kh?: string | null;
  dob: string | null;
  gender: 'F' | 'M' | 'UNSPECIFIED';
  document_status: string | null;
  issued_date: string | null;
  expired_date: string | null;
  area_name: string | null;
  area_name_kh: string | null;
  address: string | null;
  address_kh: string | null;
};

export type MarriageLink = {
  record_id: string;
  certificate_ref: string | null;
  registered_on: string | null;
  status: string;
  area_name: string | null;
  area_name_kh: string | null;
  spouse: PersonSummary;
  source: 'moi_sandbox' | 'local';
};

export type LinkedChildRecord = {
  person_id: string;
  full_name: string;
  full_name_kh: string | null;
  dob: string;
  gender: 'F' | 'M' | 'UNSPECIFIED';
  civil_registration_status: string;
  certificate_ref: string | null;
  registered_on: string | null;
  birth_notice_id: string | null;
  relationship: 'PARENT' | 'GUARDIAN';
  authority_status: string | null;
  source: 'moi_sandbox';
};

export type HouseholdMemberRole = 'SELF' | 'SPOUSE' | 'CHILD' | 'PARENT' | 'GUARDIAN' | 'MEMBER';

export type HouseholdLink = {
  household_id: string;
  family_book_ref: string | null;
  family_book_status: string | null;
  area_name: string | null;
  area_name_kh: string | null;
  idpoor_status: 'eligible' | 'not_eligible' | 'check_pending' | 'none';
  idpoor_valid_until: string | null;
  family_package_status: 'eligible' | 'not_eligible' | 'check_pending' | 'none';
  members: Array<PersonSummary & { relationship: HouseholdMemberRole; authority_status: string | null }>;
};

export type FamilyLinks = {
  data_source: 'sandbox' | 'local';
  self: PersonSummary | null;
  marriage: MarriageLink | null;
  unregistered_spouse: PersonSummary | null;
  household: HouseholdLink | null;
  sandbox_children: LinkedChildRecord[];
};

const EMPTY_LINKS: FamilyLinks = {
  data_source: 'local',
  self: null,
  marriage: null,
  unregistered_spouse: null,
  household: null,
  sandbox_children: [],
};

/** Walks GeoArea.parent_code bottom-up to build a full hierarchical address string (English + Khmer). */
export function fullAreaAddress(
  d: Partial<Snapshot>,
  areaId: string | undefined,
): { address: string | null; address_kh: string | null } {
  if (!areaId) return { address: null, address_kh: null };
  const areas = d.geoAreas ?? [];
  let cur = areas.find((a) => a.id === areaId || a.code === areaId);
  if (!cur) return { address: null, address_kh: null };
  const enParts: string[] = [];
  const khParts: string[] = [];
  const visited = new Set<string>();
  while (cur && !visited.has(cur.id)) {
    visited.add(cur.id);
    if (cur.name_en || cur.name_kh) enParts.push(cur.name_en ?? cur.name_kh);
    if (cur.name_kh || cur.name_en) khParts.push(cur.name_kh ?? cur.name_en ?? '');
    if (!cur.parent_code) break;
    cur = areas.find((a) => a.code === cur!.parent_code || a.id === cur!.parent_code);
  }
  return {
    address: enParts.length ? `${enParts.join(', ')}, Cambodia` : null,
    address_kh: khParts.length ? `${khParts.filter(Boolean).join(', ')}, កម្ពុជា` : null,
  };
}

function areaOf(d: Partial<Snapshot>, areaId: string | undefined): { name: string | null; name_kh: string | null } {
  if (!areaId) return { name: null, name_kh: null };
  const area = (d.geoAreas ?? []).find((a) => a.id === areaId);
  return { name: area ? (area.name_en ?? area.name_kh) : null, name_kh: area?.name_kh ?? null };
}

/** A person's own birth notice is the source for birthplace. Household and residence areas are independent. */
export function sandboxBirthplace(d: Partial<Snapshot>, personId: string | null | undefined): string | null {
  const person = d.people?.find((row) => row.id === personId);
  if (!person) return null;
  const areas = new Set(d.birthNotices?.filter((notice) => notice.child_id === person.id && notice.birth_date === person.dob)
    .map((notice) => notice.area_id));
  if (areas.size !== 1) return null;
  const areaId = areas.values().next().value;
  const { address, address_kh } = fullAreaAddress(d, areaId);
  const area = areaOf(d, areaId);
  return [address, address_kh, area.name, area.name_kh].find((value) => value && value.length <= 100) ?? null;
}

function toPersonSummary(
  d: Partial<Snapshot>,
  p: Person,
  options: { exposeFullId: boolean },
): PersonSummary {
  const nid = (d.identityDocuments ?? []).find((x) => x.person_id === p.id && x.document_type === 'NATIONAL_ID');
  const activeRes = (d.residences ?? []).find((r) => r.person_id === p.id && r.status === 'ACTIVE');
  const hh = (d.households ?? []).find((h) => h.member_ids.includes(p.id) && h.status === 'ACTIVE');
  const resolvedAreaId = activeRes?.area_id ?? hh?.area_id;
  const area = areaOf(d, resolvedAreaId);
  const fullAddr = fullAreaAddress(d, resolvedAreaId);
  const ref = nid?.document_ref ?? null;
  return {
    person_id: p.id,
    national_id: options.exposeFullId ? ref : null,
    national_id_masked: ref ? maskId(ref) : null,
    full_name: p.full_name,
    full_name_kh: p.full_name_kh ?? null,
    first_name_en: p.first_name_en ?? null,
    last_name_en: p.last_name_en ?? null,
    first_name_kh: p.first_name_kh ?? null,
    last_name_kh: p.last_name_kh ?? null,
    dob: p.dob ?? null,
    gender: p.gender ?? 'UNSPECIFIED',
    document_status: nid?.status ?? null,
    issued_date: nid?.issued_date ?? null,
    expired_date: nid?.expired_date ?? null,
    area_name: area.name,
    area_name_kh: area.name_kh,
    address: fullAddr.address,
    address_kh: fullAddr.address_kh,
  };
}

/**
 * Resolves a citizen's own identity summary, registered marriage or unregistered household spouse,
 * household & Family Book relationships, and linked children from the CamDX sandbox snapshot.
 */
export function resolveFamilyLinks(
  d: Partial<Snapshot>,
  nationalId: string,
  today: string,
  options: { includeSpouseNationalId?: boolean } = {},
): FamilyLinks {
  const ref = normDocRef(nationalId);
  const doc = (d.identityDocuments ?? []).find((x) => x.document_type === 'NATIONAL_ID' && normDocRef(x.document_ref) === ref);
  const selfPerson = doc ? (d.people ?? []).find((p) => p.id === doc.person_id) : undefined;
  if (!doc || !selfPerson) return { ...EMPTY_LINKS, sandbox_children: [] };

  const personById = new Map((d.people ?? []).map((p) => [p.id, p]));
  const exposeSpouseId = options.includeSpouseNationalId === true;
  const self = toPersonSummary(d, selfPerson, { exposeFullId: true });

  // 1. Registered marriage civil record (MOI)
  const marriageRec = (d.civilRecords ?? []).find(
    (c) => c.record_type === 'MARRIAGE' && c.status !== 'REVOKED' && (c.person_id === selfPerson.id || c.related_person_id === selfPerson.id),
  );
  const spouseIdFromMarriage = marriageRec
    ? (marriageRec.person_id === selfPerson.id ? marriageRec.related_person_id : marriageRec.person_id)
    : undefined;
  const spouseFromMarriage = spouseIdFromMarriage ? personById.get(spouseIdFromMarriage) : undefined;
  const marriageArea = areaOf(d, marriageRec?.registration_area_id);
  const marriage: MarriageLink | null = marriageRec && spouseFromMarriage
    ? {
        record_id: marriageRec.id,
        certificate_ref: marriageRec.certificate_ref ?? null,
        registered_on: marriageRec.registered_on ?? null,
        status: marriageRec.status,
        area_name: marriageArea.name,
        area_name_kh: marriageArea.name_kh,
        spouse: toPersonSummary(d, spouseFromMarriage, { exposeFullId: exposeSpouseId }),
        source: 'moi_sandbox',
      }
    : null;

  // 2. Household & Family Book + relationships
  const hh = (d.households ?? []).find((h) => h.member_ids.includes(selfPerson.id) && h.status === 'ACTIVE')
    ?? (d.households ?? []).find((h) => h.member_ids.includes(selfPerson.id));
  const rels = hh?.relationships ?? [];

  let unregistered_spouse: PersonSummary | null = null;
  if (!marriage && hh) {
    const spouseRel = rels.find((r) => r.relationship === 'SPOUSE' && (r.person_id === selfPerson.id || r.related_person_id === selfPerson.id));
    const otherId = spouseRel ? (spouseRel.person_id === selfPerson.id ? spouseRel.related_person_id : spouseRel.person_id) : undefined;
    const other = otherId ? personById.get(otherId) : undefined;
    if (other) unregistered_spouse = toPersonSummary(d, other, { exposeFullId: exposeSpouseId });
  }

  let household: HouseholdLink | null = null;
  if (hh) {
    const familyBook = (d.identityDocuments ?? []).find(
      (x) => (x.document_type === 'FAMILY_BOOK' || x.document_type === 'RESIDENCE_BOOK')
        && (x.household_id === hh.household_id || hh.member_ids.includes(x.person_id)),
    );
    const hhArea = areaOf(d, hh.area_id);
    const idpoorCov = eligibleHousehold(d, selfPerson.id, d.idpoor, today);
    const members = hh.member_ids
      .map((mid) => personById.get(mid))
      .filter((p): p is Person => Boolean(p))
      .map((member) => {
        if (member.id === selfPerson.id) {
          return { ...self, relationship: 'SELF' as const, authority_status: null };
        }
        const relSpouse = rels.find(
          (r) => r.relationship === 'SPOUSE'
            && ((r.person_id === selfPerson.id && r.related_person_id === member.id) || (r.related_person_id === selfPerson.id && r.person_id === member.id)),
        );
        const relChild = rels.find((r) => r.person_id === member.id && r.related_person_id === selfPerson.id && (r.relationship === 'PARENT' || r.relationship === 'GUARDIAN'));
        const relParent = rels.find((r) => r.person_id === selfPerson.id && r.related_person_id === member.id && (r.relationship === 'PARENT' || r.relationship === 'GUARDIAN'));
        let relationship: HouseholdMemberRole = 'MEMBER';
        let authority_status: string | null = null;
        if (relSpouse || spouseIdFromMarriage === member.id) {
          relationship = 'SPOUSE';
          authority_status = relSpouse?.authority_status ?? (marriage ? 'VERIFIED' : null);
        } else if (relChild) {
          relationship = relChild.relationship === 'GUARDIAN' ? 'GUARDIAN' : 'CHILD';
          authority_status = relChild.authority_status;
        } else if (relParent) {
          relationship = relParent.relationship === 'GUARDIAN' ? 'GUARDIAN' : 'PARENT';
          authority_status = relParent.authority_status;
        }
        const summary = toPersonSummary(d, member, { exposeFullId: relationship === 'SPOUSE' && exposeSpouseId });
        return { ...summary, relationship, authority_status };
      });

    household = {
      household_id: hh.household_id,
      family_book_ref: familyBook?.document_ref ?? null,
      family_book_status: familyBook?.status ?? null,
      area_name: hhArea.name,
      area_name_kh: hhArea.name_kh,
      idpoor_status: householdCoverage(d, selfPerson.id, d.idpoor, today),
      idpoor_valid_until: idpoorCov?.valid_until ?? null,
      family_package_status: householdCoverage(d, selfPerson.id, d.familyPackage, today),
      members,
    };
  }

  // 3. Linked children across MOI BIRTH civil records, MOH BirthNotices, and Household PARENT/GUARDIAN links
  const childIds = new Set<string>();
  const childMap = new Map<string, { relationship: 'PARENT' | 'GUARDIAN'; authority_status: string | null }>();

  for (const r of rels) {
    if (r.related_person_id === selfPerson.id && (r.relationship === 'PARENT' || r.relationship === 'GUARDIAN')) {
      childIds.add(r.person_id);
      childMap.set(r.person_id, { relationship: r.relationship, authority_status: r.authority_status });
    }
  }
  for (const c of d.civilRecords ?? []) {
    if (c.record_type === 'BIRTH' && c.related_person_id === selfPerson.id) {
      childIds.add(c.person_id);
      if (!childMap.has(c.person_id)) childMap.set(c.person_id, { relationship: 'PARENT', authority_status: 'VERIFIED' });
    }
  }
  for (const n of d.birthNotices ?? []) {
    if (n.parent_id === selfPerson.id || n.guardian_id === selfPerson.id) {
      childIds.add(n.child_id);
      if (!childMap.has(n.child_id)) {
        childMap.set(n.child_id, { relationship: n.guardian_id === selfPerson.id ? 'GUARDIAN' : 'PARENT', authority_status: 'VERIFIED' });
      }
    }
  }

  const sandbox_children: LinkedChildRecord[] = [];
  for (const cid of childIds) {
    const child = personById.get(cid);
    if (!child) continue;
    const birthRec = (d.civilRecords ?? []).find((c) => c.record_type === 'BIRTH' && c.person_id === cid && c.status !== 'REVOKED');
    const notice = (d.birthNotices ?? []).find((n) => n.child_id === cid);
    const meta = childMap.get(cid) ?? { relationship: 'PARENT' as const, authority_status: null };
    sandbox_children.push({
      person_id: child.id,
      full_name: child.full_name,
      full_name_kh: child.full_name_kh ?? null,
      dob: child.dob,
      gender: child.gender ?? 'UNSPECIFIED',
      civil_registration_status: child.civil_registration_status,
      certificate_ref: birthRec?.certificate_ref ?? null,
      registered_on: birthRec?.registered_on ?? null,
      birth_notice_id: notice?.id ?? birthRec?.birth_notice_id ?? null,
      relationship: meta.relationship,
      authority_status: meta.authority_status,
      source: 'moi_sandbox',
    });
  }
  sandbox_children.sort((a, b) => b.dob.localeCompare(a.dob));

  return { data_source: 'sandbox', self, marriage, unregistered_spouse, household, sandbox_children };
}
