// Role checks on the real registry routes, with an in-memory stand-in for its database.
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { test } from 'node:test';
import { registryRoutes, suppress } from '../services/registry/src/routes.ts';
import { sha256 } from '../shared/src/crypto.ts';
import type { Db } from '../shared/src/db.ts';
import { createApp } from '../shared/src/http.ts';

const RECORD = '11111111-1111-4111-8111-111111111111';

const sessions: Record<string, object> = {
  [`registrar:${sha256('token-a')}`]: { subject: 'registrar.a', role: 'registrar', scope: 'DEMO-C01', csrf: 'csrf-a' },
  [`registrar:${sha256('token-b')}`]: { subject: 'registrar.b', role: 'registrar', scope: 'DEMO-C02', csrf: 'csrf-b' },
  [`parent:${sha256('token-p')}`]: { subject: '000100000001', role: 'parent', scope: 'own-children', csrf: 'csrf-p' },
  [`parent:${sha256('token-f')}`]: { subject: '000100000003', role: 'parent', scope: 'own-children', csrf: 'csrf-f' },
};
const challenges = new Set<string>();

const db: Db = {
  async query(text: string, params: unknown[] = []) {
    const rows: any[] = [];
    if (text.includes('FROM sessions')) {
      const found = sessions[`${params[1]}:${params[0]}`];
      if (found) rows.push(found);
    } else if (text.includes('INSERT INTO camdigikey_challenges')) {
      challenges.add(String(params[0]));
    } else if (text.includes('DELETE FROM camdigikey_challenges')) {
      const id = String(params[0]);
      if (challenges.has(id)) {
        challenges.delete(id);
        rows.push({ challenge_id: id });
      }
    } else if (text.includes('FROM registrations WHERE birth_event_id')) {
      rows.push({ birth_event_id: RECORD, commune_code: 'DEMO-C01', village_code: 'DEMO-C01-V01', mother_national_id: '000100000002', father_national_id: '000100000003', status: 'new', baby_name: 'Test', mother_id_verified: true });
    }
    return { rows, rowCount: rows.length };
  },
};

const keys = generateKeyPairSync('ed25519');
const app = createApp('test');
registryRoutes(app, {
  db,
  geo: {
    communeName: (code: string, lang?: string) => lang === 'km' ? 'ឃុំសាកល្បង' : code,
    village: (code: string) => code === 'DEMO-C01-V01' ? {
      village_name_kh: 'ភូមិសាកល្បង', commune_name_kh: 'ឃុំសាកល្បង',
      district_name_kh: 'ស្រុកសាកល្បង', province_name_kh: 'ខេត្តសាកល្បង',
    } : undefined,
  } as never,
  call: async (service, payload) => {
    if (service === 'national-id/identity/verify') {
      return { ok: true, status: 200, data: { valid: true, full_name: 'LY Socheata', full_name_kh: 'លី សុជាតា', national_id: (payload as any).national_id } };
    }
    if (service.endsWith('/access-log/query')) return { ok: true, status: 200, data: { items: [] } };
    return { ok: true, status: 200, data: {} };
  },
  certificateKey: keys.privateKey,
  certificatePublicKey: keys.publicKey,
});

const get = (url: string, cookie?: string) => app.inject({ method: 'GET', url, headers: cookie ? { cookie } : {} });

test('a registrar can read a record from their own commune', async () => {
  const res = await get(`/api/registry/records/${RECORD}`, 'br_registrar=token-a');
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().commune_name_km, 'ឃុំសាកល្បង');
  assert.match(res.json().mother_address_km, /ភូមិសាកល្បង/);
});

test('a registrar from commune B cannot read a record from commune A (403)', async () => {
  const res = await get(`/api/registry/records/${RECORD}`, 'br_registrar=token-b');
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.includes('000100000002'), false);
});

test('a registrar from commune B cannot approve it either (403)', async () => {
  const res = await app.inject({ method: 'POST', url: `/api/registry/records/${RECORD}/approve`, headers: { cookie: 'br_registrar=token-b', 'x-csrf-token': 'csrf-b' }, payload: {} });
  assert.equal(res.statusCode, 403);
});

test('changes need the CSRF token', async () => {
  const res = await app.inject({ method: 'POST', url: `/api/registry/records/${RECORD}/approve`, headers: { cookie: 'br_registrar=token-a' }, payload: {} });
  assert.equal(res.statusCode, 403);
  assert.match(res.body, /CSRF/);
});

test('no session means 401', async () => {
  assert.equal((await get('/api/registry/records')).statusCode, 401);
});

test('a parent cannot use registrar routes, or see another family’s child', async () => {
  assert.equal((await get(`/api/registry/records/${RECORD}`, 'br_parent=token-p')).statusCode, 401);
  assert.equal((await get(`/api/registry/parent/children/${RECORD}/access-log`, 'br_parent=token-p')).statusCode, 403);
});

test('dual-parent access: linked father can access shared child while unrelated parent gets 403', async () => {
  const fatherRes = await get(`/api/registry/parent/children/${RECORD}/access-log`, 'br_parent=token-f');
  assert.equal(fatherRes.statusCode, 200);
});

test('CamDigiKey QR start and demo bypass sign-in issue session cookie and reject stale challenges', async () => {
  const prev = process.env.DEMO_MODE;
  process.env.DEMO_MODE = 'true';
  try {
    const start = await app.inject({ method: 'POST', url: '/api/registry/parent/camdigikey/start', payload: {} });
    assert.equal(start.statusCode, 200);
    const { challenge_id, qr_payload } = start.json();
    assert.match(qr_payload, /^camdigikey:\/\/auth\?/);

    const approve = await app.inject({
      method: 'POST',
      url: '/api/registry/parent/camdigikey/approve',
      payload: { challenge_id, national_id: 'DOC-0187' },
    });
    assert.equal(approve.statusCode, 200);
    assert.equal(approve.json().display_name, 'LY Socheata');
    assert.equal(approve.json().display_name_kh, 'លី សុជាតា');
    assert.ok(approve.headers['set-cookie']);

    // Reusing the same challenge fails (401)
    const replay = await app.inject({
      method: 'POST',
      url: '/api/registry/parent/camdigikey/approve',
      payload: { challenge_id, national_id: 'DOC-0187' },
    });
    assert.equal(replay.statusCode, 401);
  } finally {
    process.env.DEMO_MODE = prev;
  }
});

test('statistics: a hidden count cannot be recovered by subtraction', () => {
  assert.deepEqual(suppress(12, [4, 1, 7], 3), { births: 12, parts: [null, null, 7] });
  assert.deepEqual(suppress(2, [2, 0, 0], 3), { births: null, parts: [null, null, null] });
  assert.deepEqual(suppress(10, [7, 0, 3], 3), { births: 10, parts: [7, 0, 3] });
});
