import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTranslator, formatDate, formatDateTime, formatTime, interpolate, resolveInitialLang } from '../web/src/lib/i18n/core.ts';
import { DICTIONARIES } from '../web/src/lib/i18n/dictionaries/index.ts';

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
  const latinAllowed = new Set(['common.brandName', 'common.brandSub', 'common.demoTag', 'nav.faq', 'agency.nsaf', 'agency.idpoor', 'footer.contact']);

  for (const key of enKeys) {
    const enVal = DICTIONARIES.en[key as keyof typeof DICTIONARIES.en];
    const kmVal = DICTIONARIES.km[key as keyof typeof DICTIONARIES.km];
    assert.ok(enVal.trim().length > 0, `Empty EN string for ${key}`);
    assert.ok(kmVal.trim().length > 0, `Empty KM string for ${key}`);
    if (!latinAllowed.has(key)) {
      assert.match(kmVal, /[\u1780-\u17FF]/, `Expected Khmer characters in KM translation for ${key}, got "${kmVal}"`);
    }
  }
});

test('date and time formatters render Asia/Phnom_Penh values for both en and km', () => {
  const iso = '2026-06-15T08:30:00Z'; // 15:30 ICT in Phnom Penh
  assert.match(formatTime(iso, 'en'), /15:30:00/);
  assert.ok(formatDate('2026-06-15', 'en').includes('2026'));
  assert.ok(formatDate('2026-06-15', 'km').length > 0);
  assert.ok(formatDateTime(iso, 'en').length > 0);
  assert.ok(formatDateTime(iso, 'km').length > 0);
});
