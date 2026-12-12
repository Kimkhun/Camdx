import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { test } from 'node:test';
import { chainEntry, verifyChain } from '../shared/src/audit.ts';
import type { AuditData, AuditEntry } from '../shared/src/audit.ts';
import { maskId, redact } from '../shared/src/mask.ts';
import { decodeCertificate, encodeCertificate } from '../shared/src/qr.ts';
import { NonceStore, signedHeaders, verifySignedRequest } from '../shared/src/signature.ts';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const other = generateKeyPairSync('ed25519');
const path = '/r1/KH-DEMO/GOV/MOP/idpoor/households/check';
const body = JSON.stringify({ a: 1 });
const sign = (extra: object = {}) => signedHeaders(privateKey, { path, client: 'M', purpose: 'P', body, ...extra });
const check = (headers: Record<string, string>, nonces = new NonceStore(), sent = body, key = publicKey) =>
  verifySignedRequest({ method: 'POST', path, headers, body: sent }, () => key, nonces);
const reason = (r: ReturnType<typeof check>) => (r.ok ? 'ok' : r.reason);

test('a correctly signed request is accepted', () => {
  assert.equal(reason(check(sign())), 'ok');
});

test('bad signature is rejected: wrong key, changed body, changed purpose or requested fields', () => {
  assert.equal(reason(check(sign(), new NonceStore(), body, other.publicKey)), 'bad signature');
  assert.equal(reason(check(sign(), new NonceStore(), '{"a":2}')), 'bad signature');
  assert.equal(reason(check({ ...sign(), 'x-purpose-code': 'OTHER' })), 'bad signature');
  assert.equal(reason(check({ ...sign(), 'x-requested-fields': 'mother_address' })), 'bad signature');
});

test('a request older than 60 seconds is rejected', () => {
  assert.match(reason(check(sign({ now: Date.now() - 61_000 }))), /stale/);
});

test('a replayed nonce is rejected', () => {
  const nonces = new NonceStore();
  const headers = sign();
  assert.equal(reason(check(headers, nonces)), 'ok');
  assert.equal(reason(check(headers, nonces)), 'replayed nonce');
});

const entry = (n: number): AuditData => ({ ts: `2026-12-12T00:00:0${n}.000Z`, message_id: `m${n}`, client: 'nsaf', service: 's', purpose: 'p', user_id: '', result: 'DENIED', status_code: 403, reason: 'r', request_hash: 'h', response_hash: '', stripped_fields: '' });

function chain(): AuditEntry[] {
  const out: AuditEntry[] = [];
  for (let i = 1; i <= 4; i++) out.push(chainEntry(entry(i), out.at(-1)));
  return out;
}

test('an untouched audit chain verifies', () => {
  assert.deepEqual(verifyChain(chain()), { intact: true, count: 4 });
});

test('the audit chain detects a modified entry', () => {
  const entries = chain();
  entries[1] = { ...entries[1], result: 'ALLOWED' };
  assert.equal(verifyChain(entries).intact, false);
  assert.equal(verifyChain(entries).broken_at, 2);
});

test('the audit chain detects a deleted entry', () => {
  const entries = chain();
  entries.splice(2, 1);
  assert.equal(verifyChain(entries).intact, false);
});

test('a certificate QR verifies with optional Khmer name, and an edited one fails', () => {
  const cert = { no: 'DEMO-BC-2026-00001', name: 'Sok Dara', name_kh: 'សុខ ដារ៉ា', dob: '2026-12-12', commune: 'DEMO-C01', issued: '2026-12-12' };
  const qr = encodeCertificate(cert, privateKey);
  assert.deepEqual(decodeCertificate(qr, publicKey), cert);
  const [prefix, , signature] = qr.split('.');
  const forged = Buffer.from(JSON.stringify({ ...cert, name_kh: 'អ្នកផ្សេង' })).toString('base64url');
  assert.equal(decodeCertificate(`${prefix}.${forged}.${signature}`, publicKey), null);
  assert.equal(decodeCertificate(qr.slice(0, -2), publicKey), null);
  assert.equal(decodeCertificate(qr, other.publicKey), null);
  assert.equal(decodeCertificate('nonsense', publicKey), null);
});

test('national IDs are masked and removed from logs', () => {
  assert.equal(maskId('000100004521'), '•••• •••• 4521');
  assert.equal(redact('check failed for 000100004521 today'), 'check failed for [ID-REDACTED] today');
  assert.equal(redact('event 3f0c1a2b-1111-4222-8333-123456789012'), 'event 3f0c1a2b-1111-4222-8333-123456789012');
  // Sandbox-format ID numbers are removed too; sandbox person ids (not ID card numbers) stay readable.
  assert.equal(maskId('DOC-0184'), '•••• •••• 0184');
  assert.equal(redact('check failed for DOC-0184 (PERSON-0064)'), 'check failed for [ID-REDACTED] (PERSON-0064)');
});
