import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTranslator, formatDate, formatDateTime, formatTime, fromKhLocalInput, interpolate, resolveInitialLang, toKhLocalInput } from '../web/src/lib/i18n/core.ts';
import { DICTIONARIES } from '../web/src/lib/i18n/dictionaries/index.ts';
import { serviceError, serviceLabel } from '../web/src/lib/i18n/service-text.ts';

test('resolveInitialLang defaults to en and honors valid stored values', () => {
  assert.equal(resolveInitialLang(null), 'en');
  assert.equal(resolveInitialLang(undefined), 'en');
  assert.equal(resolveInitialLang(''), 'en');
  assert.equal(resolveInitialLang('fr'), 'en');
  assert.equal(resolveInitialLang('km'), 'km');
  assert.equal(resolveInitialLang('en'), 'en');
  assert.equal(resolveInitialLang(null, 'km'), 'km');
});

test('interpolate replaces named parameters and preserves unmatched placeholders safely', () => {
  assert.equal(interpolate('Entry #{seq} by {actor}', { seq: 4, actor: 'NSAF' }), 'Entry #4 by NSAF');
  assert.equal(interpolate('Showing {shown} of {total}', { shown: 10, total: 10 }), 'Showing 10 of 10');
  assert.equal(interpolate('Hello {missing}', {}), 'Hello {missing}');
});

test('createTranslator resolves keys in both English and Khmer', () => {
  const enT = createTranslator(DICTIONARIES, 'en');
  const kmT = createTranslator(DICTIONARIES, 'km');
  assert.equal(typeof enT('nav.verify'), 'string');
  assert.ok(enT('nav.verify').length > 0);
  assert.match(kmT('nav.verify'), /[\u1780-\u17FF]/);
});

test('every English key has a matching non-empty Khmer translation and vice versa', () => {
  const enKeys = Object.keys(DICTIONARIES.en).sort();
  const kmKeys = Object.keys(DICTIONARIES.km).sort();
  assert.deepEqual(kmKeys, enKeys);

  // Brand names or universal abbreviations that stay Latin even in Khmer are explicitly listed
  const latinAllowed = new Set(['common.brandName', 'common.brandSub', 'footer.contact']);

  for (const key of enKeys) {
    const enVal = DICTIONARIES.en[key as keyof typeof DICTIONARIES.en];
    const kmVal = DICTIONARIES.km[key as keyof typeof DICTIONARIES.km];
    assert.ok(enVal.trim().length > 0, `Empty EN string for ${key}`);
    assert.ok(kmVal.trim().length > 0, `Empty KM string for ${key}`);
    const placeholders = (value: string) => (value.match(/\{\w+\}/g) ?? []).sort();
    assert.deepEqual(placeholders(kmVal), placeholders(enVal), key);
    if (!latinAllowed.has(key)) {
      assert.match(kmVal, /[\u1780-\u17FF]/, `Expected Khmer characters in KM translation for ${key}, got "${kmVal}"`);
    }
  }
});

test('service text localizes known labels and keeps supplied names and unknown values intact', () => {
  assert.equal(serviceLabel('km', 'ALLOWED'), 'អនុញ្ញាត');
  assert.equal(serviceLabel('km', 'Registry name', 'បន្ទាយនាង'), 'បន្ទាយនាង');
  assert.equal(serviceLabel('en', 'Registry name', 'បន្ទាយនាង'), 'Registry name');
  assert.equal(serviceLabel('km', 'Unknown personal name'), 'Unknown personal name');
  assert.equal(serviceError('en', 'wrong or expired code', 401), 'wrong or expired code');
  assert.match(serviceError('km', 'wrong or expired code', 401), /លេខកូដ/);
  assert.match(serviceError('km', 'unexpected error', 502), /សូមព្យាយាម/);
  // The exchange is a simulation, and says so in both languages.
  assert.equal(DICTIONARIES.en['exchange.agency'], 'CamDX-style exchange (simulated)');
  assert.equal(DICTIONARIES.en['footer.archTitle2'], 'CamDX-style exchange (simulated)');
  assert.match(DICTIONARIES.km['exchange.agency'], /CamDX.*ក្លែងធ្វើ/);
});

test('date and time formatters render Asia/Phnom_Penh values for both en and km', () => {
  const iso = '2026-06-15T08:30:00Z'; // 15:30 ICT in Phnom Penh
  assert.match(formatTime(iso, 'en'), /15:30:00/);
  assert.ok(formatDate('2026-06-15', 'en').includes('2026'));
  assert.equal(formatDate('2026-06-15', 'km'), '15 មិថុនា 2026');
  assert.equal(formatDate('2026-06-15T18:30:00Z', 'km'), '16 មិថុនា 2026');
  assert.ok(formatDateTime(iso, 'en').length > 0);
  assert.equal(formatDateTime(iso, 'km'), '15 មិថុនា, 15:30 ICT');
  assert.match(formatDateTime(iso, 'en'), /15:30 ICT$/);
});

test('the birth time is entered and stored as Cambodian time, whatever the browser time zone', () => {
  // QA case: a nurse types 16:07 in a browser set to UTC. It must be 16:07 ICT = 09:07 UTC, and show as 16:07 again.
  const stored = fromKhLocalInput('2026-12-10T16:07');
  assert.equal(stored, '2026-12-10T09:07:00.000Z');
  assert.match(formatDateTime(stored, 'en'), /16:07 ICT$/);
  assert.equal(toKhLocalInput(new Date('2026-12-10T09:07:00Z')), '2026-12-10T16:07');
  // just after midnight in Cambodia is still the previous day in UTC
  assert.equal(fromKhLocalInput('2026-12-11T00:30'), '2026-12-10T17:30:00.000Z');
});
