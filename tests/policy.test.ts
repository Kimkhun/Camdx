import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { evaluate, filterFields, loadPolicy, serviceFromXroadId, xroadServiceId } from '../shared/src/policy.ts';

// Tests run against the real policy file, so a risky edit to it fails the build.
const policy = loadPolicy(fileURLToPath(new URL('../deploy/policies.yaml', import.meta.url)));
const base = { client: 'nsaf', service: 'idpoor/households/check', purpose: 'FAMILY_PACKAGE_ELIGIBILITY' };

test('an allowed request passes', () => {
  assert.equal(evaluate(policy, { ...base, requestFields: ['national_id', 'birth_event_id'] }).allowed, true);
});

test('wrong client is denied', () => {
  const d = evaluate(policy, { ...base, client: 'hospital' });
  assert.equal(d.allowed, false);
  assert.match((d as { reason: string }).reason, /no rule allows/);
});

test('wrong or missing purpose is denied', () => {
  assert.equal(evaluate(policy, { ...base, purpose: 'CIVIL_REGISTRATION' }).allowed, false);
  assert.equal(evaluate(policy, { ...base, purpose: '' }).allowed, false);
  assert.equal(evaluate(policy, { ...base, purpose: 'CURIOSITY' }).allowed, false);
});

test('a disallowed response field is denied with a readable reason', () => {
  const d = evaluate(policy, { client: 'nsaf', service: 'registry/registration-status', purpose: 'FAMILY_PACKAGE_ELIGIBILITY', requestedFields: ['mother_address'] });
  assert.deepEqual(d, { allowed: false, reason: 'field mother_address not allowed for NSAF / purpose FAMILY_PACKAGE_ELIGIBILITY' });
});

test('a disallowed request field is denied', () => {
  // The weight stays on the hospital's notice: the registry may not be sent it.
  const d = evaluate(policy, { client: 'hospital', service: 'registry/birth-notifications', purpose: 'CIVIL_REGISTRATION', requestFields: ['birth_event_id', 'weight_grams'] });
  assert.equal(d.allowed, false);
});

test('step by step: the hospital sends its notice to the commune registry only; benefits hear from the registry', () => {
  // The hospital may check the mother's ID and send the notice of live birth to the registry. Nothing else.
  const hospital = policy.rules.filter((r) => r.client === 'hospital').map((r) => r.service);
  assert.equal(hospital.every((s) => s.startsWith('registry/') || s === 'national-id/identity/check'), true, hospital.join(', '));
  // NSAF and IDPoor are told only by the registry, after registration; NSAF never receives names, address or weight.
  assert.equal(policy.rules.some((r) => r.client === 'hospital' && (r.service.startsWith('nsaf/') || r.service.startsWith('idpoor/'))), false);
  const nsaf = policy.rules.find((r) => r.client === 'registry' && r.service === 'nsaf/registration-confirmed')!.request_fields;
  assert.equal(nsaf.some((f) => /name|address|weight|village/.test(f)), false);
  // Immunization is out of scope: no member, no rule.
  assert.equal(policy.rules.some((r) => /immunization/.test(r.client + r.service)), false);
  // Death notification/registration is out of scope: no death rule or BENEFIT_STOP purpose.
  assert.equal('BENEFIT_STOP' in policy.purposes, false);
  assert.equal(policy.rules.some((r) => /death/.test(r.service) || r.purposes.includes('BENEFIT_STOP')), false);
});

test('Khmer names, father ID, and parent ID addresses are allow-listed on birth and parent-verify rules', () => {
  const birthRule = policy.rules.find((r) => r.client === 'hospital' && r.service === 'registry/birth-notifications')!;
  for (const field of ['mother_name_kh', 'father_name_kh', 'baby_name_kh', 'father_national_id', 'mother_id_address', 'father_id_address']) {
    assert.equal(birthRule.request_fields.includes(field), true, `missing ${field} on birth-notifications`);
  }
  assert.equal(birthRule.request_fields.includes('weight_grams'), false);

  const verifyRule = policy.rules.find((r) => r.client === 'registry' && r.service === 'national-id/identity/verify')!;
  assert.equal(verifyRule.purposes.includes('PARENT_SIGN_IN'), true);
  assert.equal(verifyRule.purposes.includes('PARENT_SELF_SERVICE'), true);
  for (const field of ['full_name_kh', 'dob', 'gender', 'document_status', 'issued_date', 'expired_date', 'person_id', 'address', 'address_kh', 'data_source']) {
    assert.equal(verifyRule.response_fields.includes(field), true, `missing ${field} on identity/verify`);
  }
});

test('the field filter strips anything not on the list, including inside lists', () => {
  const out = filterFields({ status: 'poor', poverty_score: 17, items: [{ actor: 'x', secret: 'y' }] }, ['status', 'items.actor']);
  assert.deepEqual(out.data, { status: 'poor', items: [{ actor: 'x' }] });
  assert.deepEqual(out.stripped.sort(), ['items.secret', 'poverty_score']);
});

test('the field filter does not let a nested object slip through', () => {
  assert.deepEqual(filterFields({ extra: { status: 'x' }, status: 'none' }, ['status']).data, { status: 'none' });
});

test('allowed values such as dates and lists survive the filter', () => {
  const at = new Date('2026-12-12T00:00:00Z');
  assert.deepEqual(filterFields({ items: [{ accessed_at: at }], ids: ['a'] }, ['items.accessed_at', 'ids']).data, { items: [{ accessed_at: at }], ids: ['a'] });
});

test('service ids follow the X-Road form and reject path tricks', () => {
  const id = xroadServiceId(policy, 'idpoor/households/check');
  assert.equal(id, 'KH-DEMO/GOV/MOP/idpoor/households/check');
  assert.equal(serviceFromXroadId(policy, id)?.service, 'idpoor/households/check');
  assert.equal(serviceFromXroadId(policy, 'KH-DEMO/GOV/MOP/idpoor/../admin/reset'), undefined);
});
