// Feature C: before creating a new baby, look for a sandbox MOH BirthNotice that already names this baby's parent.
//  - child NOT_REGISTERED → "link": our record points at the sandbox child (PERSON-) and notice (BIRTH-NOTICE-).
//  - child already registered → "registered": warn the nurse it may be the same baby; we still create our own record.
// We always keep our own ids (birth_event_id, baby_ref); sandbox ids are stored next to them.
import type { Snapshot } from './cache.ts';
import type { BirthNotice } from './types.ts';

export type NoticeMatch = {
  kind: 'link' | 'registered';
  via: 'mother' | 'father';
  notice_id: string;
  notice_status: BirthNotice['status'];
  child_id: string;
  child_name: string | null;
  child_name_kh: string | null;
  child_sex: 'F' | 'M' | null;
  birth_date: string;
  facility_name: string | null;
  application: { id: string; status: string } | null; // MOI birth-registration application, if any
};

/** Parents are matched on the notice's parent_id or guardian_id. The newest notice wins. */
export function findBirthNotice(d: Partial<Snapshot>, parents: { mother?: string | null; father?: string | null }): NoticeMatch | null {
  const candidates: { n: BirthNotice; via: 'mother' | 'father' }[] = [];
  for (const via of ['mother', 'father'] as const) {
    const id = parents[via];
    if (!id) continue;
    for (const n of d.birthNotices ?? []) if (n.parent_id === id || n.guardian_id === id) candidates.push({ n, via });
  }
  if (!candidates.length) return null;
  const child = (id: string) => d.people?.find((p) => p.id === id);
  const unregistered = candidates.filter((c) => child(c.n.child_id)?.civil_registration_status === 'NOT_REGISTERED');
  const pick = (unregistered.length ? unregistered : candidates).sort((a, b) => b.n.birth_date.localeCompare(a.n.birth_date))[0];
  const c = child(pick.n.child_id);
  const app = d.serviceApplications?.find((a) => a.related_record_type === 'BirthNotice' && a.related_record_id === pick.n.id);
  return {
    kind: unregistered.length ? 'link' : 'registered',
    via: pick.via,
    notice_id: pick.n.id,
    notice_status: pick.n.status,
    child_id: pick.n.child_id,
    child_name: c?.full_name ?? null,
    child_name_kh: c?.full_name_kh ?? null,
    child_sex: c?.gender === 'F' || c?.gender === 'M' ? c.gender : null,
    birth_date: pick.n.birth_date,
    facility_name: d.facilities?.find((f) => f.id === pick.n.facility_id)?.facility_name ?? null,
    application: app ? { id: app.id, status: app.status } : null,
  };
}
