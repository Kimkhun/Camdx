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
  baby: { name: string; sex: 'F' | 'M' } | null; // from a sandbox BirthNotice naming her as parent, if any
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
    const notice = d.birthNotices?.find((b) => b.parent_id === id);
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
