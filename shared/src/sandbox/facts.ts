// Facts our own legal checklist (shared/src/legal.ts) can take from the organizer's sandbox, so it agrees with the
// "Ministry of Interior records" panel: a registered MARRIAGE civil record, and a residence (an ACTIVE residence or a
// VALID family/residence book). Only booleans come out; the records stay in the cache.
import type { Snapshot } from './cache.ts';

export type SandboxFacts = { person_id: string; marriage: boolean; residence: boolean };

export function sandboxFacts(d: Partial<Snapshot>, personId: string): SandboxFacts {
  const marriage = (d.civilRecords ?? []).some((c) => c.record_type === 'MARRIAGE' && c.status === 'REGISTERED' && (c.person_id === personId || c.related_person_id === personId));
  const residence = (d.residences ?? []).some((r) => r.person_id === personId && r.status === 'ACTIVE')
    || (d.identityDocuments ?? []).some((x) => x.person_id === personId && (x.document_type === 'FAMILY_BOOK' || x.document_type === 'RESIDENCE_BOOK') && x.status === 'VALID');
  return { person_id: personId, marriage, residence };
}
