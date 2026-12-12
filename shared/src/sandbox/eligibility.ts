// Feature E: benefit coverage of a person's household, from the sandbox's Coverage records.
// Coverages are linked to a household (and, in later dataset versions, maybe to a person). The answer is one word:
// eligible / not_eligible / check_pending / none. Household ids, members and the programme record never leave here.
import type { Snapshot } from './cache.ts';
import type { Coverage } from './types.ts';
import { eligibilityOf } from './mapping.ts';
import type { OurEligibility } from './mapping.ts';

export type CoverageAnswer = OurEligibility | 'none';

const RANK: Record<CoverageAnswer, number> = { eligible: 3, check_pending: 2, not_eligible: 1, none: 0 };

/**
 * The best coverage of any household the person belongs to. One ELIGIBLE (and not expired) record is enough;
 * otherwise PENDING/UNKNOWN beats NOT_ELIGIBLE/EXPIRED; no record at all is "none".
 */
export function householdCoverage(d: Partial<Snapshot>, personId: string, coverages: Coverage[] | undefined, today: string): CoverageAnswer {
  const households = new Set((d.households ?? []).filter((h) => h.member_ids.includes(personId)).map((h) => h.household_id));
  let best: CoverageAnswer = 'none';
  for (const c of coverages ?? []) {
    if (c.person_id !== personId && !(c.household_id && households.has(c.household_id))) continue;
    const answer = eligibilityOf(c, today);
    if (RANK[answer] > RANK[best]) best = answer;
  }
  return best;
}

/**
 * The household (of this person) that holds a current ELIGIBLE coverage, with the card's validity. Used by IDPoor to add
 * a newborn to that household. null: no household of hers is covered today.
 */
export function eligibleHousehold(d: Partial<Snapshot>, personId: string, coverages: Coverage[] | undefined, today: string): { household_id: string; valid_until: string | null } | null {
  const households = new Set((d.households ?? []).filter((h) => h.member_ids.includes(personId)).map((h) => h.household_id));
  const c = (coverages ?? []).find((x) => x.household_id && households.has(x.household_id) && eligibilityOf(x, today) === 'eligible');
  return c?.household_id ? { household_id: c.household_id, valid_until: c.valid_until ?? null } : null;
}

/** The person behind a national ID number, via the sandbox's document index (any card status). */
export function personForNationalId(d: Partial<Snapshot>, nationalId: string): string | null {
  return (d.identityDocuments ?? []).find((x) => x.document_type === 'NATIONAL_ID' && x.document_ref === nationalId)?.person_id ?? null;
}
