import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ACCEPTED, checklist, defaultPaternity, paternityOptions, registrationType, workStatus } from '../shared/src/legal.ts';
import type { ChecklistInput } from '../shared/src/legal.ts';

const DAY = 86_400_000;
const born = new Date('2026-01-01T03:00:00Z');
const after = (days: number) => new Date(born.getTime() + days * DAY);

const married: ChecklistInput = {
  facility_notice: true, mother_id_verified: true, father_name: 'Test Father', marriage_record: true,
  paternity_acknowledged: false, residence_record: true, paternity_basis: null, uploads: [],
};
const status = (input: ChecklistInput, type = 'on_time' as const) =>
  Object.fromEntries(checklist(input, type).map((r) => [r.category, r.status]));

test('registration type: 30 days on time, then the one-year grace period, then delayed', () => {
  assert.equal(registrationType(born, after(30)), 'on_time');
  assert.equal(registrationType(born, after(31)), 'grace');
  assert.equal(registrationType(born, after(45)), 'grace');
  assert.equal(registrationType(born, after(365)), 'grace');
  assert.equal(registrationType(born, after(366)), 'delayed');
});

test('a married family with everything on file needs no documents', () => {
  const s = status(married);
  assert.deepEqual(Object.values(s), ['verified', 'verified', 'verified', 'verified', 'verified', 'verified']);
  assert.equal(workStatus('Baby', checklist(married, 'on_time')).status, 'new');
});

test('father not recorded: paternity and father identity are not required, and nothing blocks', () => {
  const input = { ...married, father_name: null, marriage_record: false };
  const s = status(input);
  assert.equal(s.paternity, 'not_required');
  assert.equal(s.father_identity, 'not_required');
  assert.equal(defaultPaternity(input), 'not_recorded');
  assert.equal(workStatus('Baby', checklist(input, 'on_time')).status, 'new');
});

test('unmarried, acknowledged at the facility: the registrar reviews it; acknowledgement is the default', () => {
  const input = { ...married, marriage_record: false, paternity_acknowledged: true };
  const s = status(input);
  assert.equal(s.paternity, 'review');
  assert.equal(s.father_identity, 'review');
  assert.equal(defaultPaternity(input), 'acknowledgement');
  assert.equal(workStatus('Baby', checklist(input, 'on_time')).status, 'new');
});

test('traditional wedding without a marriage record: paternity is missing but does not hold the record back', () => {
  const input = { ...married, marriage_record: false };
  assert.equal(status(input).paternity, 'missing');
  assert.equal(workStatus('Baby', checklist(input, 'on_time')).status, 'new');
  assert.deepEqual(paternityOptions(input), ['acknowledgement', 'not_recorded']);
  // choosing "not recorded" clears both paternity rows
  const decided = status({ ...input, paternity_basis: 'not_recorded' });
  assert.equal(decided.paternity, 'not_required');
  assert.equal(decided.father_identity, 'not_required');
});

test('any ONE accepted document is enough: one uploaded photo moves residence from missing to review to verified', () => {
  const paper = { ...married, residence_record: false };
  assert.equal(status(paper).residence, 'missing');
  assert.equal(workStatus('Baby', checklist(paper, 'on_time')).status, 'needs_documents');
  const pending = { ...paper, uploads: [{ category: 'residence' as const, document_type: 'family_record_book', status: 'pending' as const }] };
  assert.equal(status(pending).residence, 'review');
  assert.equal(workStatus('Baby', checklist(pending, 'on_time')).status, 'new');
  const accepted = { ...paper, uploads: [{ category: 'residence' as const, document_type: 'residence_book', status: 'accepted' as const }] };
  assert.equal(status(accepted).residence, 'verified');
});

test('a child health card proves the birth only after 30 days (Praka 21)', () => {
  const onTime = checklist(married, 'on_time').find((r) => r.category === 'birth_proof')!;
  const grace = checklist(married, 'grace').find((r) => r.category === 'birth_proof')!;
  assert.ok(!onTime.accepted.includes('child_health_card'));
  assert.ok(grace.accepted.includes('child_health_card'));
  assert.ok(ACCEPTED.birth_proof.includes('health_facility_notice'));
});

test('only a missing name holds a record back', () => {
  assert.equal(workStatus(null, checklist(married, 'on_time')).status, 'waiting_for_name');
  const nothing = { ...married, mother_id_verified: false, residence_record: false, marriage_record: false };
  assert.equal(workStatus('Baby', checklist(nothing, 'on_time')).status, 'needs_documents');
});

test('every row carries its legal basis', () => {
  for (const row of checklist(married, 'on_time')) assert.match(row.legal.where, /Praka \d+/);
});
