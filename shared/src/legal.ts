// Birth-registration rules, taken from the sources listed in docs/sources.md. Nothing here is invented:
// every rule names where it comes from. English texts are unofficial translations; the Khmer is authoritative.
//
//   LAW   Law on Civil Registration, Vital Statistics and Identification (NS/RKM/0723/009, 1 July 2023)
//   ECR   MoI Prakas No. 3068 BR.K on Electronic Civil Registration (25 March 2026)
//   NOTE  Inter-Ministerial Prakas No. 4772 (MoI + MoH, 13 April 2026) on notification of live birth and death
//   G2024 MoI guidance on civil registration under the 2023 law (July 2024, Khmer)

export type SourceId = 'law2023' | 'prakas3068' | 'annexes3068' | 'prakas4772' | 'moi2024' | 'dataef';
export type LegalRef = { source: SourceId; where: string };

export const CATEGORIES = ['birth_proof', 'mother_identity', 'father_identity', 'residence', 'nationality', 'paternity'] as const;
export type Category = (typeof CATEGORIES)[number];

/** ✅ verified · 📷 submitted, needs the registrar's review · ➖ not required · ⚠️ missing */
export type DocStatus = 'verified' | 'review' | 'not_required' | 'missing';
export type RegistrationType = 'on_time' | 'grace' | 'delayed';
/** ECR Praka 23: the four ways paternity is proven, plus "not recorded" (LAW Art. 25(4): never a reason to refuse). */
export type PaternityBasis =
  | 'marriage_certificate'
  | 'voluntary_acknowledgement'
  | 'acknowledged_before_registrar_with_mother_consent'
  | 'court_decision'
  | 'not_recorded';
export const PATERNITY_BASES: PaternityBasis[] = [
  'marriage_certificate', 'voluntary_acknowledgement', 'acknowledged_before_registrar_with_mother_consent', 'court_decision', 'not_recorded',
];

/** What the nationality field of the live birth record holds (ECR Praka 28). Foreign nationalities are not modelled. */
export type Nationality = 'khmer' | 'undetermined';
export const NATIONALITIES: Nationality[] = ['khmer', 'undetermined'];

/**
 * ECR Praka 28: the child is recorded as "Khmer" if the father or the mother is a Khmer citizen; otherwise (foreign
 * parents, or a nationality that cannot be determined) as "Undetermined".
 */
export function childNationality(mother: Nationality | null, father: Nationality | null): Nationality {
  return mother === 'khmer' || father === 'khmer' ? 'khmer' : 'undetermined';
}

/**
 * Accepted documents per category. Any ONE of them is enough ("or" in the Prakas).
 * Only the options for Khmer citizens are modelled; the foreign-parent options of Praka 22(b) and 25(b) are not.
 */
export const ACCEPTED: Record<Category, string[]> = {
  // ECR Praka 21. The child health card is accepted only in the grace period and after it (21.2, 21.3), not within 30 days (21.1).
  birth_proof: ['health_facility_notice', 'village_chief_letter', 'foreign_birth_evidence', 'child_health_card'],
  // ECR Praka 22(a)
  mother_identity: ['birth_certificate', 'khmer_id_or_passport', 'identity_letter'],
  father_identity: ['birth_certificate', 'khmer_id_or_passport', 'identity_letter'],
  // ECR Praka 24
  residence: ['residence_book', 'family_record_book', 'police_post_residence_letter', 'other_residence_proof'],
  // ECR Praka 25(a)
  nationality: ['birth_certificate', 'khmer_id_or_passport', 'other_nationality_proof'],
  // ECR Praka 23
  paternity: ['marriage_certificate', 'acknowledgement_document', 'acknowledgement_before_registrar', 'court_decision'],
};

export const LEGAL_BASIS = {
  birth_proof: { source: 'prakas3068', where: 'Praka 21' },
  mother_identity: { source: 'prakas3068', where: 'Praka 22' },
  father_identity: { source: 'prakas3068', where: 'Praka 22' },
  residence: { source: 'prakas3068', where: 'Praka 24' },
  nationality: { source: 'prakas3068', where: 'Praka 25, Praka 28' },
  paternity: { source: 'prakas3068', where: 'Praka 23' },
  deadline: { source: 'law2023', where: 'Art. 19, 38, 39; Prakas 3068 Praka 3 and 21' },
  noRefusal: { source: 'law2023', where: 'Art. 25(4); Prakas 3068 Praka 27; MoI guidance 2024 §II.1' },
  exOfficio: { source: 'law2023', where: 'Art. 25(6); MoI guidance 2024 §II.1' },
  minimumInfo: { source: 'law2023', where: 'Art. 25(2)' },
  noticeFields: { source: 'prakas4772', where: 'Praka 4, Annex 1' },
  trackingNumber: { source: 'prakas4772', where: 'Praka 6(2)(d), Annex 1' },
  recordFields: { source: 'prakas3068', where: 'Praka 6' },
  nationalityField: { source: 'prakas3068', where: 'Praka 28' },
  uic: { source: 'prakas3068', where: 'Praka 27(2) and 27(3)' },
} satisfies Record<string, LegalRef>;

const DAY = 86_400_000;

/**
 * On time: within 30 days of birth (LAW Art. 19). Grace: more than 30 days, up to one year, with a reason (LAW Art. 38,
 * ECR Praka 3 and 21.2). Delayed: more than one year, with a reason and one adult witness (LAW Art. 39, ECR Praka 21.3).
 * "One year" is counted here as 365 days. TODO(legal-check): confirm how a year is counted (calendar year vs 365 days).
 */
export function registrationType(bornAt: string | Date, at: string | Date = new Date()): RegistrationType {
  const days = Math.floor((new Date(at).getTime() - new Date(bornAt).getTime()) / DAY);
  if (days <= 30) return 'on_time';
  if (days <= 365) return 'grace';
  return 'delayed';
}

export type Upload = { category: Category; document_type: string; status: 'pending' | 'accepted' | 'rejected' };

export type ChecklistInput = {
  /** A notice of live birth from a health facility arrived through the exchange (NOTE Praka 6 and 7). */
  facility_notice: boolean;
  mother_id_verified: boolean;
  father_name: string | null;
  /** A marriage record for the mother was found in the civil registry. */
  marriage_record: boolean;
  /** Both parents confirmed the father at the health facility. The registrar still records the acknowledgement. */
  paternity_acknowledged: boolean;
  /** A digital residence or family record book entry was found. */
  residence_record: boolean;
  /** The registrar's decision, once made. */
  paternity_basis: PaternityBasis | null;
  uploads: Upload[];
  /** Where marriage_record / residence_record came from when it was the CamDX sandbox's MOI records, not our registry. */
  marriage_source?: 'moi_sandbox';
  residence_source?: 'moi_sandbox';
};

export type ChecklistRow = {
  category: Category;
  status: DocStatus;
  /** How it was met, or why it is not needed: a key the UI translates. */
  via: string | null;
  accepted: string[];
  legal: LegalRef;
};

function fromUploads(uploads: Upload[], category: Category): ChecklistRow['status'] | null {
  const mine = uploads.filter((u) => u.category === category);
  if (mine.some((u) => u.status === 'accepted')) return 'verified';
  if (mine.some((u) => u.status === 'pending')) return 'review';
  return null;
}

/** The paternity basis the registrar would record if they accepted the record as it stands. */
export function defaultPaternity(r: ChecklistInput): PaternityBasis {
  if (r.paternity_basis) return r.paternity_basis;
  if (!r.father_name) return 'not_recorded';
  if (r.marriage_record) return 'marriage_certificate';
  const accepted = (type: string) => r.uploads.some((u) => u.category === 'paternity' && u.document_type === type && u.status !== 'rejected');
  if (accepted('marriage_certificate')) return 'marriage_certificate';
  if (accepted('court_decision')) return 'court_decision';
  if (accepted('acknowledgement_document')) return 'voluntary_acknowledgement';
  // Named by both parents at the facility: the registrar records the acknowledgement with the mother's consent.
  if (r.paternity_acknowledged) return 'acknowledged_before_registrar_with_mother_consent';
  return 'not_recorded';
}

/** Which paternity bases the registrar may choose. "Not recorded" is always allowed and never blocks registration. */
export function paternityOptions(r: ChecklistInput): PaternityBasis[] {
  const has = (type: string) => r.uploads.some((u) => u.category === 'paternity' && u.document_type === type && u.status !== 'rejected');
  const out: PaternityBasis[] = [];
  if (r.marriage_record || has('marriage_certificate')) out.push('marriage_certificate');
  // Praka 23: a voluntary acknowledgement document, or an acknowledgement before the registrar with the mother's consent.
  if (has('acknowledgement_document')) out.push('voluntary_acknowledgement');
  if (r.father_name) out.push('acknowledged_before_registrar_with_mother_consent');
  if (has('court_decision')) out.push('court_decision');
  out.push('not_recorded');
  return out;
}

export function checklist(r: ChecklistInput, type: RegistrationType): ChecklistRow[] {
  const row = (category: Category, status: DocStatus, via: string | null): ChecklistRow => ({
    category,
    status,
    via,
    accepted: category === 'birth_proof' && type === 'on_time' ? ACCEPTED.birth_proof.filter((d) => d !== 'child_health_card') : ACCEPTED[category],
    legal: LEGAL_BASIS[category],
  });
  const byUpload = (category: Category, otherwise: () => ChecklistRow): ChecklistRow => {
    const s = fromUploads(r.uploads, category);
    return s ? row(category, s, s === 'verified' ? 'upload_accepted' : 'upload_pending') : otherwise();
  };

  const birth = r.facility_notice ? row('birth_proof', 'verified', 'facility_notice') : byUpload('birth_proof', () => row('birth_proof', 'missing', null));
  // A Khmer ID card checked with the national ID service is an accepted identity document (Praka 22a)
  // and an accepted proof of Khmer nationality (Praka 25a).
  const mother = r.mother_id_verified ? row('mother_identity', 'verified', 'national_id_service') : byUpload('mother_identity', () => row('mother_identity', 'missing', null));
  const nationality = r.mother_id_verified ? row('nationality', 'verified', 'national_id_service') : byUpload('nationality', () => row('nationality', 'missing', null));
  const marriageVia = r.marriage_source === 'moi_sandbox' ? 'moi_sandbox_marriage' : 'marriage_record';
  const residence = r.residence_record ? row('residence', 'verified', r.residence_source === 'moi_sandbox' ? 'moi_sandbox_residence' : 'residence_record') : byUpload('residence', () => row('residence', 'missing', null));

  const basis = defaultPaternity(r);
  let paternity: ChecklistRow;
  if (r.paternity_basis === 'not_recorded' || !r.father_name) paternity = row('paternity', 'not_required', 'father_not_recorded');
  else if (r.paternity_basis) paternity = row('paternity', 'verified', `decided_${r.paternity_basis}`);
  else if (r.marriage_record) paternity = row('paternity', 'verified', marriageVia);
  // TODO(legal-check): is the facility's acknowledgement checkbox a "voluntary acknowledgement document" (Praka 23)?
  // Until confirmed it needs review, and the registrar records the acknowledgement with the mother's consent.
  else paternity = byUpload('paternity', () => (r.paternity_acknowledged ? row('paternity', 'review', 'acknowledged_at_facility') : row('paternity', 'missing', null)));

  let father: ChecklistRow;
  if (basis === 'not_recorded' && paternity.status !== 'missing') father = row('father_identity', 'not_required', 'father_not_recorded');
  // TODO(legal-check): we treat the marriage record as identifying the husband. Confirm with GDI.
  else if (r.marriage_record) father = row('father_identity', 'verified', marriageVia);
  // The father acknowledges in person before the registrar, who sees his identity document then.
  else if (r.paternity_basis === 'acknowledged_before_registrar_with_mother_consent') father = row('father_identity', 'verified', 'shown_at_registrar');
  else father = byUpload('father_identity', () => (paternity.status === 'review'
    ? row('father_identity', 'review', 'shown_at_registrar')
    : row('father_identity', 'missing', null)));

  return [birth, mother, father, residence, nationality, paternity];
}

/**
 * The record's work status. Only a missing name holds a record back: name, sex, date and place of birth are the minimum
 * (LAW Art. 25(2)), and a registrar may not refuse for lack of parental information (LAW Art. 25(4)). A record with
 * missing documents waits for the family, but the registrar can still register it with the information available
 * (LAW Art. 25(5)).
 */
export function workStatus(babyName: string | null, rows: ChecklistRow[]): { status: string; reason: string | null } {
  if (!babyName) return { status: 'waiting_for_name', reason: 'The parents have not confirmed a name yet' };
  const missing = rows.filter((r) => r.status === 'missing' && r.category !== 'paternity' && r.category !== 'father_identity');
  if (missing.length) return { status: 'needs_documents', reason: 'Some documents are missing' };
  return { status: 'new', reason: null };
}
