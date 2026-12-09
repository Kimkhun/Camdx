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
  const d = evaluate(policy, { ...base, client: 'immunization' });
  assert.equal(d.allowed, false);
  assert.match((d as { reason: string }).reason, /no rule allows IMMUNIZATION/);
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
  const d = evaluate(policy, { client: 'hospital', service: 'immunization/birth-notifications', purpose: 'VACCINATION_SCHEDULE', requestFields: ['baby_ref', 'mother_national_id'] });
  assert.equal(d.allowed, false);
});

test('immunization is never sent parent data; NSAF never receives names', () => {
  const rule = (client: string, service: string) => policy.rules.find((r) => r.client === client && r.service === service)!;
  const health = rule('hospital', 'immunization/birth-notifications').request_fields;
  assert.equal(health.some((f) => /mother|father|national/.test(f)), false);
  const nsaf = rule('hospital', 'nsaf/birth-notifications').request_fields;
  assert.equal(nsaf.some((f) => /name|address|weight|village/.test(f)), false);
  assert.equal(policy.rules.some((r) => r.client === 'immunization'), false);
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
