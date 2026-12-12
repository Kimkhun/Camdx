// Feature D: the registrar's document checklist from the organizer's sandbox. One row per category; any ONE accepted
// document meets it. Every piece of evidence says where it came from and when it was checked.
// The values are structured (not sentences) so the page can show them in English or Khmer.
import type { Snapshot } from './cache.ts';
import type { BirthNotice, CivilRecord, IdentityDocument, Person, Residence } from './types.ts';

export type EvidenceSource = 'moi_sandbox' | 'moh_sandbox' | 'our_hospital';
export type Evidence =
  | { kind: 'identity_document'; ok: boolean; document_type: string; document_ref: string; status: string; lost_report?: { reported_at: string; status: string } }
  | { kind: 'residence_document'; ok: boolean; document_type: string; document_ref: string; status: string }
  | { kind: 'residence'; ok: true; area_name: string | null; since: string }
  | { kind: 'marriage'; ok: true; record_id: string; spouse_name: string | null; registered_on: string | null; certificate_ref: string | null; status: string }
  | { kind: 'not_married'; ok: true }
  | { kind: 'our_notice'; ok: true; tracking_number: string | null }
  | { kind: 'sandbox_notice'; ok: true; notice_id: string; status: string; child_id: string }
  | { kind: 'application'; ok: true; application_id: string; status: string };

export type SandboxRow = {
  category: 'mother_identity' | 'residence' | 'paternity' | 'birth_proof';
  /** ok: met. warning: documents exist but none can be used. info: not needed to register. missing: nothing found. */
  status: 'ok' | 'warning' | 'info' | 'missing';
  evidence: (Evidence & { source: EvidenceSource; checked_at: string; via?: 'live' | 'cache' })[];
};

export type ChecklistInputs = {
  data: Partial<Snapshot>;
  mother: Person;
  residences: { items: Residence[]; via: 'live' | 'cache' };
  civilRecords: { items: CivilRecord[]; via: 'live' | 'cache' };
  ourNotice: { tracking_number: string | null; received_at: string | Date };
  sandboxNoticeId: string | null;
  checkedAt: string;
};

const docsOf = (d: Partial<Snapshot>, personId: string, types: IdentityDocument['document_type'][]) =>
  (d.identityDocuments ?? []).filter((x) => x.person_id === personId && types.includes(x.document_type));

export function sandboxChecklist(i: ChecklistInputs): SandboxRow[] {
  const { data: d, mother, checkedAt: at } = i;
  const moi = { source: 'moi_sandbox' as const, checked_at: at };

  // Mother identity: NATIONAL_ID or PASSPORT, status VALID.
  const ids = docsOf(d, mother.id, ['NATIONAL_ID', 'PASSPORT']).map((doc) => {
    const lost = d.lostReports?.find((r) => r.document_id === doc.id);
    return {
      kind: 'identity_document' as const, ok: doc.status === 'VALID', document_type: doc.document_type, document_ref: doc.document_ref, status: doc.status,
      ...(lost ? { lost_report: { reported_at: lost.reported_at, status: lost.status } } : {}), ...moi,
    };
  });
  const identity: SandboxRow = { category: 'mother_identity', status: ids.some((e) => e.ok) ? 'ok' : ids.length ? 'warning' : 'missing', evidence: ids };

  // Residence: RESIDENCE_BOOK / FAMILY_BOOK, or an ACTIVE residence.
  const books = docsOf(d, mother.id, ['RESIDENCE_BOOK', 'FAMILY_BOOK']).map((doc) => ({
    kind: 'residence_document' as const, ok: doc.status === 'VALID', document_type: doc.document_type, document_ref: doc.document_ref, status: doc.status, ...moi,
  }));
  const active = i.residences.items.filter((r) => r.status === 'ACTIVE').map((r) => {
    const area = d.geoAreas?.find((a) => a.id === r.area_id);
    return { kind: 'residence' as const, ok: true as const, area_name: area ? (area.name_en ?? area.name_kh) : null, since: r.valid_from, ...moi, via: i.residences.via };
  });
  const residenceEvidence = [...books, ...active];
  const residence: SandboxRow = {
    category: 'residence',
    status: residenceEvidence.some((e) => e.ok) ? 'ok' : residenceEvidence.length ? 'warning' : 'missing',
    evidence: residenceEvidence,
  };

  // Paternity: a MARRIAGE civil record. None → still fine: acknowledgement, or the father is not recorded.
  const marriages = i.civilRecords.items.filter((c) => c.record_type === 'MARRIAGE' && c.status !== 'REVOKED').map((c) => {
    const spouseId = c.person_id === mother.id ? c.related_person_id : c.person_id;
    return {
      kind: 'marriage' as const, ok: true as const, record_id: c.id, spouse_name: d.people?.find((p) => p.id === spouseId)?.full_name ?? null,
      registered_on: c.registered_on ?? null, certificate_ref: c.certificate_ref ?? null, status: c.status, ...moi, via: i.civilRecords.via,
    };
  });
  const paternity: SandboxRow = marriages.length
    ? { category: 'paternity', status: 'ok', evidence: marriages }
    : { category: 'paternity', status: 'info', evidence: [{ kind: 'not_married', ok: true, ...moi, via: i.civilRecords.via }] };

  // Birth proof: our hospital's notice (always, it is how the record arrived), plus the sandbox BirthNotice if linked.
  const notice: BirthNotice | undefined = i.sandboxNoticeId ? d.birthNotices?.find((n) => n.id === i.sandboxNoticeId) : undefined;
  const app = notice && d.serviceApplications?.find((a) => a.related_record_type === 'BirthNotice' && a.related_record_id === notice.id);
  const proof: SandboxRow = {
    category: 'birth_proof',
    status: 'ok',
    evidence: [
      { kind: 'our_notice', ok: true, tracking_number: i.ourNotice.tracking_number, source: 'our_hospital', checked_at: new Date(i.ourNotice.received_at).toISOString() },
      ...(notice ? [{ kind: 'sandbox_notice' as const, ok: true as const, notice_id: notice.id, status: notice.status, child_id: notice.child_id, source: 'moh_sandbox' as const, checked_at: at }] : []),
      ...(app ? [{ kind: 'application' as const, ok: true as const, application_id: app.id, status: app.status, ...moi }] : []),
    ],
  };

  return [identity, residence, paternity, proof];
}

/** "Service requirements (sandbox)": the evidence the BIRTH service definitions list. */
export const birthServiceRequirements = (d: Partial<Snapshot>): string[] =>
  [...new Set((d.serviceDefinitions ?? []).filter((s) => s.service_type === 'BIRTH').flatMap((s) => s.required_evidence))];
