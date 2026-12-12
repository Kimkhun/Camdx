// e-KYC information check, after the CamDigiKey example in the sandbox wiki.
// The caller sends what the person told them; we compare it with the MOI record and answer ONLY with the
// IdentityVerification shape (check_type, score, incorrect_fields). The stored name and date of birth never leave.
import { sameName } from './mapping.ts';
import type { IdentityDocument, IdentityVerification } from './types.ts';

export type Claimed = { first_name: string; last_name: string; dob: string };
export type StoredIdentity = { first_name: string; last_name: string; dob: string; document_status: IdentityDocument['status'] };

/** The fields we compare, in this order. The ID number itself is the lookup key, not a scored field. */
export const CHECKED_FIELDS = ['first_name', 'last_name', 'dob'] as const;

export type IdentityCheck = IdentityVerification & {
  check_type: 'INFO';
  /** Passes only if every field matches AND the document is VALID. */
  matched: boolean;
  /** VALID / LOST / REVOKED / EXPIRED, or null when no document has this number. Not personal data. */
  document_status: IdentityDocument['status'] | null;
};

export function compareIdentity(stored: StoredIdentity | null, claimed: Claimed): IdentityCheck {
  if (!stored) return { check_type: 'INFO', score: 0, incorrect_fields: ['national_id'], matched: false, document_status: null };
  const incorrect = CHECKED_FIELDS.filter((f) => (f === 'dob' ? stored.dob !== claimed.dob.trim() : !sameName(stored[f], claimed[f])));
  const score = Math.round(((CHECKED_FIELDS.length - incorrect.length) / CHECKED_FIELDS.length) * 100) / 100;
  return {
    check_type: 'INFO',
    score,
    incorrect_fields: [...incorrect],
    matched: incorrect.length === 0 && stored.document_status === 'VALID',
    document_status: stored.document_status,
  };
}

/** Our own seed stores "Family Given" in one field (e.g. "Chan Sreymom"), the Cambodian order the sandbox also uses. */
export function splitLocalName(fullName: string): { first_name: string; last_name: string } {
  const [last = '', ...rest] = fullName.trim().split(/\s+/);
  return { last_name: last, first_name: rest.join(' ') };
}
