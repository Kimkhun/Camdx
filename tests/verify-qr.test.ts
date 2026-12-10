import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_QR_IMAGE_BYTES, normalizeQrPayload, validateQrImageFile } from '../web/src/lib/verify-qr.ts';

test('validateQrImageFile accepts standard image MIME types within size limits', () => {
  assert.deepEqual(validateQrImageFile({ type: 'image/png', size: 1024 }), { ok: true });
  assert.deepEqual(validateQrImageFile({ type: 'image/jpeg', size: 500_000 }), { ok: true });
  assert.deepEqual(validateQrImageFile({ type: 'image/webp', size: 200_000 }), { ok: true });
  assert.deepEqual(validateQrImageFile({ type: 'image/svg+xml', size: 8_192 }), { ok: true });
});

test('validateQrImageFile rejects non-image files and oversized images', () => {
  assert.deepEqual(validateQrImageFile({ type: 'application/pdf', size: 1024 }), { ok: false, reason: 'unsupported_type' });
  assert.deepEqual(validateQrImageFile({ type: 'text/plain', size: 100 }), { ok: false, reason: 'unsupported_type' });
  assert.deepEqual(validateQrImageFile({ type: '', size: 100 }), { ok: false, reason: 'unsupported_type' });
  assert.deepEqual(validateQrImageFile({ type: 'image/png', size: MAX_QR_IMAGE_BYTES + 1 }), { ok: false, reason: 'file_too_large' });
});

test('normalizeQrPayload trims surrounding whitespace and handles empty strings', () => {
  assert.equal(normalizeQrPayload('  BR1.abc.def \n '), 'BR1.abc.def');
  assert.equal(normalizeQrPayload('\t  \n '), '');
  assert.equal(normalizeQrPayload('BR1.xyz'), 'BR1.xyz');
});
