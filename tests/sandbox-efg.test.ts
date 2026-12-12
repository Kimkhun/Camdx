import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chainEntry, entryHash, verifyChain } from '../shared/src/audit.ts';
import type { AuditData } from '../shared/src/audit.ts';
import { birthReported, eventEnvelope } from '../shared/src/event.ts';
import { checklist } from '../shared/src/legal.ts';
import type { Snapshot } from '../shared/src/sandbox/cache.ts';
import { eligibleHousehold, householdCoverage } from '../shared/src/sandbox/eligibility.ts';
import { sandboxFacts } from '../shared/src/sandbox/facts.ts';

const x = 'x';
const cov = (household_id: string, status: string, valid_until?: string) =>
  ({ id: `C-${household_id}-${status}`, programme_code: 'IDPOOR', household_id, status, assessed_on: '2026-01-01', valid_until, source_owner_id: x, program_record_ref: x, basis: x }) as any;
const d: Partial<Snapshot> = {
  households: [
    { household_id: 'H1', member_ids: ['P-MOTHER', 'P-CHILD'], area_id: x, status: 'ACTIVE', source_owner_id: x },
    { household_id: 'H2', member_ids: ['P-OTHER'], area_id: x, status: 'ACTIVE', source_owner_id: x },
  ] as Snapshot['households'],
};

test('E: an ELIGIBLE, unexpired coverage of her household → eligible', () => {
  assert.equal(householdCoverage(d, 'P-MOTHER', [cov('H1', 'ELIGIBLE', '2027-04-29')], '2026-12-12'), 'eligible');
});

test('E: ELIGIBLE but valid_until in the past → not eligible (expired coverage)', () => {
  assert.equal(householdCoverage(d, 'P-MOTHER', [cov('H1', 'ELIGIBLE', '2026-11-30')], '2026-12-12'), 'not_eligible');
});

test('E: pending beats not eligible; one eligible record beats both; another household does not count', () => {
  assert.equal(householdCoverage(d, 'P-MOTHER', [cov('H1', 'NOT_ELIGIBLE'), cov('H1', 'PENDING')], '2026-12-12'), 'check_pending');
  assert.equal(householdCoverage(d, 'P-MOTHER', [cov('H1', 'PENDING'), cov('H1', 'ELIGIBLE', '2027-01-01')], '2026-12-12'), 'eligible');
  assert.equal(householdCoverage(d, 'P-MOTHER', [cov('H2', 'ELIGIBLE', '2027-01-01')], '2026-12-12'), 'none');
});

test('IDPoor: the newborn joins the household with a current ELIGIBLE coverage; none when expired or not covered', () => {
  assert.deepEqual(eligibleHousehold(d, 'P-MOTHER', [cov('H1', 'ELIGIBLE', '2027-04-29')], '2026-12-12'), { household_id: 'H1', valid_until: '2027-04-29' });
  assert.equal(eligibleHousehold(d, 'P-MOTHER', [cov('H1', 'ELIGIBLE', '2026-11-30')], '2026-12-12'), null);
  assert.equal(eligibleHousehold(d, 'P-MOTHER', [cov('H1', 'NOT_ELIGIBLE')], '2026-12-12'), null);
  assert.equal(eligibleHousehold(d, 'P-MOTHER', [cov('H2', 'ELIGIBLE', '2027-01-01')], '2026-12-12'), null);
});

test('F: the BIRTH_REPORTED envelope has the sandbox shape and no personal data', () => {
  const e = birthReported({ birth_event_id: '3f0c1a2b-1111-4222-8333-123456789012', tracking_number: 'DEMO-LBN-20261212-ABC123', baby_ref: 'BR-1', created_at: '2026-12-12T03:00:00Z' }, 'KH-DEMO/GOV/MOH/hospital-system');
  assert.deepEqual(Object.keys(e).sort(), ['correlation_id', 'event_type', 'occurred_at', 'source_id', 'subject_ref', 'subject_type', 'subject_version']);
  assert.equal(eventEnvelope.safeParse(e).success, true);
  assert.equal(e.subject_type, 'BirthNotice');
  // Anything that is not a plain reference is refused (no names smuggled into subject_ref).
  assert.equal(eventEnvelope.safeParse({ ...e, subject_ref: 'TEP Socheata' }).success, false);
  assert.equal(eventEnvelope.safeParse({ ...e, mother_name: 'x' }).success, false);
});

test('F: audit entries written before envelopes existed still verify; a new entry chains its envelope', () => {
  const base: AuditData = { ts: '2026-12-12T00:00:00Z', message_id: 'm', client: 'hospital', service: 's', purpose: 'p', user_id: 'u', result: 'ALLOWED', status_code: 200, reason: '', request_hash: 'h', response_hash: 'r', stripped_fields: '' };
  const old = chainEntry(base, undefined);
  const withEvent = chainEntry({ ...base, event: '{"event_type":"BIRTH_REPORTED"}' }, old);
  // An old row read back from the database now has event = '' — its hash must not change.
  assert.equal(entryHash({ ...old, event: '' } as any), old.entry_hash);
  assert.equal(verifyChain([{ ...old, event: '' }, withEvent]).intact, true);
  // Changing the logged envelope breaks the chain.
  assert.equal(verifyChain([old, { ...withEvent, event: '{"event_type":"DATA_CORRECTED"}' }]).intact, false);
});

test('legal checklist: a sandbox marriage record and residence count, and say where they came from', () => {
  const sd: Partial<Snapshot> = {
    civilRecords: [{ id: 'CR', record_type: 'MARRIAGE', person_id: 'P-MOTHER', related_person_id: 'P-HUSBAND', registration_area_id: x, status: 'REGISTERED', source_owner_id: x }] as Snapshot['civilRecords'],
    residences: [{ id: 'R', person_id: 'P-MOTHER', area_id: x, valid_from: '2025-01-01', status: 'ACTIVE', source_owner_id: x }],
  };
  const f = sandboxFacts(sd, 'P-MOTHER');
  assert.deepEqual(f, { person_id: 'P-MOTHER', marriage: true, residence: true });
  const rows = checklist({
    facility_notice: true, mother_id_verified: true, father_name: 'MEAS Sopheak', marriage_record: f.marriage, paternity_acknowledged: false,
    residence_record: f.residence, paternity_basis: null, uploads: [], marriage_source: 'moi_sandbox', residence_source: 'moi_sandbox',
  }, 'on_time');
  const row = (c: string) => rows.find((r) => r.category === c)!;
  assert.deepEqual([row('paternity').status, row('paternity').via], ['verified', 'moi_sandbox_marriage']);
  assert.deepEqual([row('father_identity').status, row('father_identity').via], ['verified', 'moi_sandbox_marriage']);
  assert.deepEqual([row('residence').status, row('residence').via], ['verified', 'moi_sandbox_residence']);
  assert.equal(sandboxFacts(sd, 'P-HUSBAND').marriage, true);
  assert.equal(sandboxFacts(sd, 'P-OTHER').residence, false);
});
