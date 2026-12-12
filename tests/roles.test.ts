// Role checks on the real registry routes, with an in-memory stand-in for its database.
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { test } from 'node:test';
import { registryRoutes, suppress } from '../services/registry/src/routes.ts';
import { sha256 } from '../shared/src/crypto.ts';
import type { Db } from '../shared/src/db.ts';
import { createApp } from '../shared/src/http.ts';
import { createSandboxCache } from '../shared/src/sandbox/cache.ts';
import type { SandboxClient } from '../shared/src/sandbox/client.ts';

const RECORD = '11111111-1111-4111-8111-111111111111';

const sessions: Record<string, object> = {
  [`registrar:${sha256('token-a')}`]: { subject: 'registrar.a', role: 'registrar', scope: 'DEMO-C01', csrf: 'csrf-a' },
  [`registrar:${sha256('token-b')}`]: { subject: 'registrar.b', role: 'registrar', scope: 'DEMO-C02', csrf: 'csrf-b' },
  [`parent:${sha256('token-p')}`]: { subject: '000100000001', role: 'parent', scope: 'own-children', csrf: 'csrf-p' },
  [`parent:${sha256('token-f')}`]: { subject: '000100000003', role: 'parent', scope: 'own-children', csrf: 'csrf-f' },
};
const challenges = new Set<string>();
const birth = {
  birth_event_id: RECORD, commune_code: 'DEMO-C01', village_code: 'DEMO-C01-V01',
  mother_national_id: '000100000002', father_national_id: '000100000003', status: 'new',
  father_name: 'Test Father', father_name_kh: 'ឪពុក', father_dob: '1990-04-03', father_nationality: 'khmer',
  certificate_number: null as string | null, qr_payload: null as string | null, registered_at: null as string | null,
  baby_name: 'Test', baby_name_kh: null, baby_sex: 'F', born_at: new Date().toISOString(), mother_id_verified: true,
  parent_confirmed_at: null as string | null, parent_confirmed_by: null as string | null,
  parent_confirmation_hash: null as string | null,
};
const sandbox = createSandboxCache({
  service: 'test', collections: ['people', 'identityDocuments', 'households'],
  client: { listAll: async (path: string) => ({
    '/moi/open-api/v1/people': [
      { id: 'MOTHER', full_name: 'Test Mother' },
      { id: 'FATHER', full_name: 'Test Father', dob: '1990-04-03', gender: 'M', civil_registration_status: 'REGISTERED' },
    ],
    '/moi/open-api/v1/identity-documents': [
      { person_id: 'MOTHER', document_type: 'NATIONAL_ID', document_ref: birth.mother_national_id, status: 'VALID' },
      { person_id: 'FATHER', document_type: 'NATIONAL_ID', document_ref: birth.father_national_id, status: 'VALID' },
      { person_id: 'MOTHER', document_type: 'RESIDENCE_BOOK', document_ref: 'RES-1', status: 'VALID' },
      { person_id: 'MOTHER', document_type: 'FAMILY_BOOK', document_ref: 'FAM-1', household_id: 'HOUSE-1', status: 'VALID' },
    ],
    '/moi/open-api/v1/households': [{
      household_id: 'HOUSE-1', member_ids: ['MOTHER', 'FATHER', 'MISSING-PERSON'], status: 'ACTIVE',
      relationships: [{ person_id: 'MOTHER', related_person_id: 'FATHER', relationship: 'SPOUSE', authority_status: 'VERIFIED' }],
    }],
  })[path] ?? [] } as SandboxClient,
});
await sandbox.refresh();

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
    } else if (text.includes("nextval('certificate_seq')")) {
      rows.push({ n: 100 });
    } else if (text.includes('FROM certificate_history') && text.includes('count(*)')) {
      rows.push({ n: 0 });
    } else if (text.includes("SET status='registered'")) {
      if (birth.parent_confirmation_hash === params[18]) {
        birth.status = 'registered';
        birth.certificate_number = String(params[1]);
        birth.qr_payload = String(params[2]);
        birth.registered_at = String(params[3]);
        rows.push({ ...birth });
      }
    } else if (text.includes('SET parent_confirmed_at')) {
      if (birth.parent_confirmation_hash === params[2]) return { rows, rowCount: 0 };
      birth.parent_confirmed_at = new Date().toISOString();
      birth.parent_confirmed_by = String(params[1]);
      birth.parent_confirmation_hash = String(params[2]);
      return { rows, rowCount: 1 };
    } else if (text.includes('FROM registrations WHERE birth_event_id')
      || (text.includes('FROM registrations WHERE mother_national_id') && params[0] === birth.father_national_id)) {
      rows.push({ ...birth });
    }
    return { rows, rowCount: rows.length };
  },
};

const keys = generateKeyPairSync('ed25519');
const app = createApp('test');
registryRoutes(app, {
  db,
  sandbox,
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
  assert.equal(res.json().family_book.reference, 'FAM-1');
  const { household } = res.json().family_book;
  assert.equal(household.id, 'HOUSE-1');
  assert.equal(household.members.length, 3);
  assert.deepEqual(household.members.map(({ name }: { name: string }) => name), ['Test Mother', 'Test Father', null]);
  assert.equal(household.members[1].relationship, 'SPOUSE');
  assert.equal(household.members[1].date_of_birth, '1990-04-03');
  assert.equal(household.members[1].national_id_masked, '•••• •••• 0003');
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
  const profile = await get('/api/registry/parent/profile', 'br_parent=token-f');
  assert.equal(profile.statusCode, 200);
  assert.equal('household' in profile.json().family_links, false);
  assert.equal(profile.body.includes('FAM-1'), false);
});

test('a linked parent confirms the current birth details before registrar approval', async () => {
  const registrarUrl = `/api/registry/records/${RECORD}`;
  const registrarCookie = 'br_registrar=token-a';
  const parentUrl = `/api/registry/parent/children/${RECORD}/confirm`;
  const fatherCookie = 'br_parent=token-f';
  const post = (url: string, cookie: string, csrf: string, payload: object) =>
    app.inject({ method: 'POST', url, headers: { cookie, 'x-csrf-token': csrf }, payload });
  const earlyApproval = await post(`${registrarUrl}/approve`, registrarCookie, 'csrf-a', {});
  assert.equal(earlyApproval.statusCode, 409);
  assert.match(earlyApproval.body, /a parent must confirm/);
  const [child] = (await get('/api/registry/parent/children', fatherCookie)).json().items;
  assert.equal('family_book' in child.review, false);
  assert.equal(child.parent_confirmation, null);
  const payload = { confirmation_token: child.confirmation_token };
  assert.equal((await post(parentUrl, 'br_parent=token-p', 'csrf-p', payload)).statusCode, 403);
  assert.equal((await post(parentUrl, fatherCookie, 'csrf-f', { confirmation_token: '0'.repeat(64) })).statusCode, 409);
  assert.equal((await post(parentUrl, fatherCookie, 'csrf-f', payload)).statusCode, 200);
  const confirmation = (await get(registrarUrl, registrarCookie)).json().parent_confirmation;
  assert.equal(confirmation.by, 'father');
  assert.ok(confirmation.at);
  assert.equal((await post(parentUrl, fatherCookie, 'csrf-f', payload)).statusCode, 200);
  assert.deepEqual((await get(registrarUrl, registrarCookie)).json().parent_confirmation, confirmation);

  const book = sandbox.data().identityDocuments?.find((doc) => doc.document_type === 'FAMILY_BOOK');
  assert.ok(book);
  book.status = 'REVOKED';
  const refreshed = (await get(registrarUrl, registrarCookie)).json();
  assert.equal(refreshed.family_book.status, 'REVOKED');
  assert.deepEqual(refreshed.parent_confirmation, confirmation);
  birth.baby_name = 'Updated name';
  assert.equal((await get(registrarUrl, registrarCookie)).json().parent_confirmation, null);
  assert.equal((await post(`${registrarUrl}/approve`, registrarCookie, 'csrf-a', {})).statusCode, 409);
  const [updated] = (await get('/api/registry/parent/children', fatherCookie)).json().items;
  assert.equal((await post(parentUrl, fatherCookie, 'csrf-f', { confirmation_token: updated.confirmation_token })).statusCode, 200);
  const omitted = await post(`${registrarUrl}/approve`, registrarCookie, 'csrf-a', { documents_confirmed: true });
  assert.equal(omitted.statusCode, 409);
  assert.match(omitted.body, /explicitly select Not recorded/);
  const approval = await post(`${registrarUrl}/approve`, registrarCookie, 'csrf-a', {
    documents_confirmed: true, paternity_basis: 'acknowledged_before_registrar_with_mother_consent',
  });
  assert.equal(approval.statusCode, 200, approval.body);
  assert.match(approval.json().certificate_number, /^DEMO-BC-/);
  birth.status = 'needs_documents'; // Simulate an older record whose status was overwritten after issuance.
  const parentResult = await get('/api/registry/parent/children', fatherCookie);
  const [issued] = parentResult.json().items;
  assert.equal(parentResult.headers['cache-control'], 'private, no-store');
  assert.equal(issued.status, 'registered');
  assert.equal(issued.certificate.number, approval.json().certificate_number);
  assert.equal(issued.father_name, 'Test Father');
  assert.equal(issued.father_dob, '1990-04-03');
  assert.equal(issued.confirmation_token, null);
  birth.status = 'registered';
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
