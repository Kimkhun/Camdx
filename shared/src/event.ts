// Feature F: every hospital-to-agency birth message carries the sandbox's EventNotification envelope.
// The envelope says WHAT happened and WHO says so, with no personal data, so the exchange can log it in full:
// the audit log keeps the envelope plus a hash of the payload, never the payload itself.
import { z } from 'zod';
import { HttpError } from './http.ts';

export const EVENT_TYPES = ['BIRTH_REPORTED', 'CIVIL_RECORD_CORRECTED', 'STATUS_CHANGED', 'RESIDENCE_CHANGED', 'INCIDENT_UPDATED', 'SHOCK_RECORDED', 'DATA_CORRECTED', 'LICENSE_CHANGED'] as const;

/** Same field names and types as the sandbox's EventNotification (OpenAPI v0.4.0). */
export const eventEnvelope = z.strictObject({
  event_type: z.enum(EVENT_TYPES),
  source_id: z.string().min(3).max(120).regex(/^[A-Za-z0-9/_.-]+$/), // the sending member, e.g. KH-DEMO/GOV/MOH/hospital-system
  subject_type: z.string().min(1).max(40).regex(/^[A-Za-z]+$/), // BirthNotice
  subject_ref: z.string().min(1).max(60).regex(/^[A-Za-z0-9_-]+$/), // our notice tracking number: a reference, not a person
  occurred_at: z.iso.datetime({ offset: true }),
  correlation_id: z.uuid(), // the birth event id: the same in all three messages about one birth
  subject_version: z.int().min(1).max(1000),
});
export type EventEnvelope = z.infer<typeof eventEnvelope>;

/** A provider refuses an envelope that is about a different birth than the payload. */
export function sameBirth(b: { event?: EventEnvelope; birth_event_id: string }): void {
  if (b.event && b.event.correlation_id !== b.birth_event_id) {
    throw new HttpError(400, 'the event envelope is about a different birth');
  }
}

/**
 * The envelope for "the commune registered this birth" (the registry's messages to IDPoor and NSAF). The sandbox has
 * no BIRTH_REGISTERED type, so it is a STATUS_CHANGED of the CivilRecord, referenced by its certificate number.
 * A corrected (re-issued) certificate is a new version of the same subject.
 */
export function birthRegistered(r: { birth_event_id: string; certificate_number: string; registered_at: string | Date }, sourceId: string, version = 1): EventEnvelope {
  return {
    event_type: 'STATUS_CHANGED',
    source_id: sourceId,
    subject_type: 'CivilRecord',
    subject_ref: r.certificate_number,
    occurred_at: new Date(r.registered_at).toISOString(),
    correlation_id: r.birth_event_id,
    subject_version: version,
  };
}

/** The envelope for "a birth was reported" (one per message; the three messages of one birth share correlation_id). */
export function birthReported(b: { birth_event_id: string; tracking_number: string | null; baby_ref: string; created_at: string | Date }, sourceId: string, version = 1): EventEnvelope {
  return {
    event_type: 'BIRTH_REPORTED',
    source_id: sourceId,
    subject_type: 'BirthNotice',
    subject_ref: b.tracking_number ?? b.baby_ref,
    occurred_at: new Date(b.created_at).toISOString(),
    correlation_id: b.birth_event_id,
    subject_version: version,
  };
}
