// Demo mothers taken from the organizer's sandbox. Each one shows a different path through the system.
// Demo mode only: these values pre-fill the nurse's form, exactly as if the mother had told the nurse.
import type { Snapshot } from './cache.ts';
import { eligibilityOf } from './mapping.ts';
import type { OurEligibility } from './mapping.ts';

/** Chosen from the v1.0 dataset (2026-12-02). Each must be a woman with a NATIONAL_ID document. */
export const DEMO_MOTHER_IDS = [
  'PERSON-0064', // valid ID, IDPOOR eligible, married (MARRIAGE civil record)
  'PERSON-0079', // valid ID, IDPOOR eligible, not married
  'PERSON-0002', // valid ID, IDPOOR not eligible
  'PERSON-0061', // national ID EXPIRED
  'PERSON-0001', // national ID LOST
] as const;

export type DemoMother = {
  person_id: string; // sandbox id, kept next to ours
  national_id: string; // document_ref, e.g. DOC-0184
  first_name: string;
  last_name: string;
  dob: string;
  full_name: string;
  full_name_kh: string | null;
  document_status: string;
  married: 'yes' | 'no';
  father_name: string | null;
  idpoor: OurEligibility | 'none';
  sandbox_area: string | null; // name of the sandbox area of her ACTIVE residence (fictional code, labelled in the UI)
  baby: { name: string; sex: 'F' | 'M' } | null; // a NOT_REGISTERED child on a sandbox BirthNotice naming her, if any
};

export function demoMothers(d: Partial<Snapshot>, today: string, ids: readonly string[] = DEMO_MOTHER_IDS): DemoMother[] {
  const person = (id: string | undefined) => (id ? d.people?.find((p) => p.id === id) : undefined);
  const out: DemoMother[] = [];
  for (const id of ids) {
    const p = person(id);
    const nid = d.identityDocuments?.find((x) => x.person_id === id && x.document_type === 'NATIONAL_ID');
    if (!p || !nid || p.gender !== 'F' || !p.first_name_en || !p.last_name_en) continue;

    const marriage = d.civilRecords?.find((c) => c.record_type === 'MARRIAGE' && c.status !== 'REVOKED' && (c.person_id === id || c.related_person_id === id));
    const households = d.households?.filter((h) => h.member_ids.includes(id)) ?? [];
    const spouseId = marriage
      ? (marriage.person_id === id ? marriage.related_person_id : marriage.person_id)
      : households.flatMap((h) => h.relationships ?? []).find((r) => r.relationship === 'SPOUSE' && (r.person_id === id || r.related_person_id === id));
    const fatherId = typeof spouseId === 'string' ? spouseId : spouseId ? (spouseId.person_id === id ? spouseId.related_person_id : spouseId.person_id) : undefined;

    const coverage = d.idpoor?.find((c) => households.some((h) => h.household_id === c.household_id));
    const residence = d.residences?.find((r) => r.person_id === id && r.status === 'ACTIVE');
    const area = residence && d.geoAreas?.find((a) => a.id === residence.area_id);
    // Only an unregistered child is the baby being recorded now; a registered one is an older sibling.
    const notice = d.birthNotices?.find((b) => b.parent_id === id && person(b.child_id)?.civil_registration_status === 'NOT_REGISTERED');
    const child = person(notice?.child_id);

    out.push({
      person_id: p.id, national_id: nid.document_ref, first_name: p.first_name_en, last_name: p.last_name_en, dob: p.dob,
      full_name: p.full_name, full_name_kh: p.full_name_kh ?? null, document_status: nid.status,
      married: marriage ? 'yes' : 'no', father_name: person(fatherId)?.full_name ?? null,
      idpoor: coverage ? eligibilityOf(coverage, today) : 'none',
      sandbox_area: area ? (area.name_en ?? area.name_kh) : null,
      baby: child ? { name: child.full_name, sex: child.gender === 'M' ? 'M' : 'F' } : null,
    });
  }
  return out;
}

/**
 * Families whose sandbox BirthNotice names a NOT_REGISTERED child (feature C). In v1.0 there is one: BIRTH-NOTICE-0007,
 * child PERSON-0060, and its parent_id is the FATHER (PERSON-0007), so the link is found through the father's ID.
 * The household's other adult woman is suggested as the mother; she has no ID document in the MOI records.
 */
export type LinkDemo = {
  notice_id: string; child_id: string; child_name: string; child_sex: 'F' | 'M'; birth_date: string;
  parent: { person_id: string; national_id: string; full_name: string; full_name_kh: string | null; sex: 'F' | 'M' };
  other_adult: { person_id: string; full_name: string; first_name: string; last_name: string; dob: string; has_national_id: boolean } | null;
};

export function linkDemos(d: Partial<Snapshot>): LinkDemo[] {
  const out: LinkDemo[] = [];
  for (const n of d.birthNotices ?? []) {
    const child = d.people?.find((p) => p.id === n.child_id);
    const parent = d.people?.find((p) => p.id === n.parent_id);
    const nid = d.identityDocuments?.find((x) => x.person_id === n.parent_id && x.document_type === 'NATIONAL_ID');
    if (!child || child.civil_registration_status !== 'NOT_REGISTERED' || !parent || !nid) continue;
    const hh = d.households?.find((h) => h.member_ids.includes(n.parent_id) && h.member_ids.includes(n.child_id));
    const adult = hh?.member_ids.map((id) => d.people?.find((p) => p.id === id))
      .find((p) => p && p.id !== parent.id && p.id !== child.id && p.gender !== parent.gender && p.dob < '2008-01-01');
    out.push({
      notice_id: n.id, child_id: child.id, child_name: child.full_name, child_sex: child.gender === 'M' ? 'M' : 'F', birth_date: n.birth_date,
      parent: { person_id: parent.id, national_id: nid.document_ref, full_name: parent.full_name, full_name_kh: parent.full_name_kh ?? null, sex: parent.gender === 'F' ? 'F' : 'M' },
      other_adult: adult ? {
        person_id: adult.id, full_name: adult.full_name, first_name: adult.first_name_en ?? '', last_name: adult.last_name_en ?? '', dob: adult.dob,
        has_national_id: !!d.identityDocuments?.some((x) => x.person_id === adult.id && x.document_type === 'NATIONAL_ID'),
      } : null,
    });
  }
  return out;
}
