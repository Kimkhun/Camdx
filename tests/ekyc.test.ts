import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { createSandboxCache } from '../shared/src/sandbox/cache.ts';
import type { Snapshot } from '../shared/src/sandbox/cache.ts';
import { sandboxClient } from '../shared/src/sandbox/client.ts';
import { demoMothers, demoParents } from '../shared/src/sandbox/demo.ts';
import { compareIdentity, splitLocalName } from '../shared/src/sandbox/ekyc.ts';
import type { StoredIdentity } from '../shared/src/sandbox/ekyc.ts';

// Shaped like the real sandbox records (PERSON-0064 and PERSON-0001 on 2026-12-02).
const people = [
  { id: 'PERSON-0064', full_name: 'TEP Socheata', full_name_kh: 'ទេព សុជាតា', first_name_en: 'Socheata', last_name_en: 'TEP', first_name_kh: 'សុជាតា', last_name_kh: 'ទេព', dob: '1984-06-27', gender: 'F', identity_status: 'VERIFIED', civil_registration_status: 'REGISTERED', source_owner_id: 'ORGANIZATION-0001' },
  { id: 'PERSON-0001', full_name: 'MAO Socheata', full_name_kh: 'ម៉ៅ សុជាតា', first_name_en: 'Socheata', last_name_en: 'MAO', dob: '1980-01-01', gender: 'F', identity_status: 'VERIFIED', civil_registration_status: 'REGISTERED', source_owner_id: 'ORGANIZATION-0001' },
  { id: 'PERSON-0065', full_name: 'SOK Dara', full_name_kh: 'សុខ ដារ៉ា', first_name_en: 'Dara', last_name_en: 'SOK', dob: '1982-02-02', gender: 'M', identity_status: 'VERIFIED', civil_registration_status: 'REGISTERED', source_owner_id: 'ORGANIZATION-0001' },
  { id: 'PERSON-0068', full_name: 'LY Socheata', full_name_kh: 'លី សុជាតា', first_name_en: 'Socheata', last_name_en: 'LY', first_name_kh: 'សុជាតា', last_name_kh: 'លី', dob: '1990-05-08', gender: 'F', identity_status: 'VERIFIED', civil_registration_status: 'REGISTERED', source_owner_id: 'ORGANIZATION-0001' },
  { id: 'PERSON-0067', full_name: 'CHAN Vichet', full_name_kh: 'ចាន់ វិចិត្រ', first_name_en: 'Vichet', last_name_en: 'CHAN', first_name_kh: 'វិចិត្រ', last_name_kh: 'ចាន់', dob: '1990-10-22', gender: 'M', identity_status: 'VERIFIED', civil_registration_status: 'REGISTERED', source_owner_id: 'ORGANIZATION-0001' },
];
const identityDocuments = [
  { id: 'IDENTITY-DOCUMENT-0184', person_id: 'PERSON-0064', document_type: 'NATIONAL_ID', document_ref: 'DOC-0184', issued_date: '2025-01-01', status: 'VALID', source_owner_id: 'ORGANIZATION-0001' },
  { id: 'IDENTITY-DOCUMENT-0001', person_id: 'PERSON-0001', document_type: 'NATIONAL_ID', document_ref: 'DOC-0001', issued_date: '2025-01-01', status: 'LOST', source_owner_id: 'ORGANIZATION-0001' },
  { id: 'IDENTITY-DOCUMENT-0185', person_id: 'PERSON-0065', document_type: 'NATIONAL_ID', document_ref: 'DOC-0185', issued_date: '2025-06-01', status: 'VALID', source_owner_id: 'ORGANIZATION-0001' },
  { id: 'IDENTITY-DOCUMENT-0187', person_id: 'PERSON-0068', document_type: 'NATIONAL_ID', document_ref: 'DOC-0187', issued_date: '2025-06-01', status: 'VALID', source_owner_id: 'ORGANIZATION-0001' },
  { id: 'IDENTITY-DOCUMENT-0186', person_id: 'PERSON-0067', document_type: 'NATIONAL_ID', document_ref: 'DOC-0186', issued_date: '2025-06-01', status: 'VALID', source_owner_id: 'ORGANIZATION-0001' },
];

/** The same lookup national-id does: index → person → compare. */
async function sandboxCheck() {
  const server = createServer((req, res) => {
    const url = new URL(req.url!, 'http://x');
    const all = url.pathname.endsWith('/people') ? people : url.pathname.endsWith('/identity-documents') ? identityDocuments : [];
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ items: all, total: all.length, limit: 100, offset: 0 }));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const client = sandboxClient({ baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, token: 'camdx_test', service: 'test' });
  const cache = createSandboxCache({ client, service: 'test', collections: ['people', 'identityDocuments'] });
  const original = console.log;
  console.log = () => {};
  await cache.refresh();
  console.log = original;
  server.close();
  return (nationalId: string, claim: { first_name: string; last_name: string; dob: string }) => {
    const doc = cache.nationalIdDocument(nationalId);
    const p = doc && cache.personById(doc.person_id);
    const stored: StoredIdentity | null = doc && p ? { first_name: p.first_name_en!, last_name: p.last_name_en!, dob: p.dob, document_status: doc.status } : null;
    return compareIdentity(stored, claim);
  };
}

test('e-KYC: full match → score 1.0 and passes', async () => {
  const check = await sandboxCheck();
  const r = check('DOC-0184', { first_name: ' socheata', last_name: 'Tep ', dob: '1984-06-27' });
  assert.deepEqual(r, { check_type: 'INFO', score: 1, incorrect_fields: [], matched: true, document_status: 'VALID' });
});

test('e-KYC: wrong DOB → incorrect_fields ["dob"], fails', async () => {
  const check = await sandboxCheck();
  const r = check('DOC-0184', { first_name: 'Socheata', last_name: 'TEP', dob: '1984-06-28' });
  assert.deepEqual(r.incorrect_fields, ['dob']);
  assert.equal(r.score, 0.67);
  assert.equal(r.matched, false);
});

test('e-KYC: unknown ID → no match, nothing revealed', async () => {
  const check = await sandboxCheck();
  const r = check('DOC-9999', { first_name: 'Socheata', last_name: 'TEP', dob: '1984-06-27' });
  assert.equal(r.matched, false);
  assert.equal(r.score, 0);
  assert.equal(r.document_status, null);
});

test('e-KYC: LOST document → fails even when every field matches', async () => {
  const check = await sandboxCheck();
  const r = check('DOC-0001', { first_name: 'Socheata', last_name: 'MAO', dob: '1980-01-01' });
  assert.equal(r.score, 1);
  assert.equal(r.matched, false);
  assert.equal(r.document_status, 'LOST');
});

test('e-KYC answer never contains the stored name or date of birth', () => {
  const r = compareIdentity({ first_name: 'Socheata', last_name: 'TEP', dob: '1984-06-27', document_status: 'VALID' }, { first_name: 'X', last_name: 'Y', dob: '2000-01-01' });
  const text = JSON.stringify(r);
  for (const secret of ['Socheata', 'TEP', '1984-06-27']) assert.ok(!text.includes(secret), `leaked ${secret}`);
  assert.deepEqual(Object.keys(r).sort(), ['check_type', 'document_status', 'incorrect_fields', 'matched', 'score']);
});

test('our seed names split as "Family Given"', () => {
  assert.deepEqual(splitLocalName('Chan Sreymom'), { last_name: 'Chan', first_name: 'Sreymom' });
});

test('demo mothers: only women with a national ID, with marriage, IDPoor and residence area', () => {
  const d: Partial<Snapshot> = {
    people: people as Snapshot['people'],
    identityDocuments: identityDocuments as Snapshot['identityDocuments'],
    households: [{ household_id: 'HOUSEHOLD-0026', member_ids: ['PERSON-0064', 'PERSON-0065'], area_id: 'GEO-AREA-0003', status: 'ACTIVE', source_owner_id: 'x' }],
    civilRecords: [{ id: 'CIVIL-RECORD-0010', record_type: 'MARRIAGE', person_id: 'PERSON-0065', related_person_id: 'PERSON-0064', registration_area_id: 'GEO-AREA-0003', status: 'REGISTERED', source_owner_id: 'x' }],
    idpoor: [{ id: 'COVERAGE-0050', programme_code: 'IDPOOR', household_id: 'HOUSEHOLD-0026', status: 'ELIGIBLE', assessed_on: '2026-01-01', valid_until: '2027-04-29', source_owner_id: 'x', program_record_ref: 'r', basis: 'HOUSEHOLD_ASSESSMENT' }],
    residences: [{ id: 'RESIDENCE-0064', person_id: 'PERSON-0064', area_id: 'GEO-AREA-0003', valid_from: '2025-01-01', status: 'ACTIVE', source_owner_id: 'x' }],
    geoAreas: [{ id: 'GEO-AREA-0003', code: 'AREA-0003', level: 'COMMUNE', name_kh: 'ទន្លេបាសាក់', name_en: 'Tonle Basak', code_list_version: 'GEO-0.2', source_owner_id: 'x' }],
    birthNotices: [],
  };
  const list = demoMothers(d, '2026-12-12', ['PERSON-0064', 'PERSON-0065', 'PERSON-0001']);
  assert.deepEqual(list.map((m) => m.person_id), ['PERSON-0064', 'PERSON-0001'], 'PERSON-0065 is a man and has no national ID');
  const tep = list[0];
  assert.equal(tep.national_id, 'DOC-0184');
  assert.equal(tep.first_name_kh, 'សុជាតា');
  assert.equal(tep.last_name_kh, 'ទេព');
  assert.equal(tep.married, 'yes');
  assert.equal(tep.father_name, 'SOK Dara');
  assert.equal(tep.father_name_kh, 'សុខ ដារ៉ា');
  assert.equal(tep.father_national_id, 'DOC-0185');
  assert.equal(tep.idpoor, 'eligible');
  assert.equal(tep.sandbox_area, 'Tonle Basak');
  assert.equal(tep.mother_place_of_birth, null);
  assert.equal(tep.father_place_of_birth, null, 'a family address is not evidence of birthplace');
  const withBirthNotice: Partial<Snapshot> = {
    ...d,
    birthNotices: [{ id: 'BIRTH-NOTICE-0064', child_id: tep.person_id, parent_id: 'PARENT', facility_id: 'FACILITY',
      birth_date: tep.dob, notice_date: tep.dob, area_id: 'GEO-AREA-0003', status: 'ACKNOWLEDGED', source_owner_id: 'x' }],
  };
  assert.equal(demoMothers(withBirthNotice, '2026-12-12')[0].mother_place_of_birth, 'Tonle Basak, Cambodia');
  const fatherNotice: Snapshot['birthNotices'][number] = {
    ...withBirthNotice.birthNotices![0],
    id: 'BIRTH-NOTICE-0065', child_id: 'PERSON-0065', birth_date: tep.father_dob!, area_id: 'GEO-AREA-FATHER',
  };
  const withBothNotices: Partial<Snapshot> = {
    ...withBirthNotice,
    geoAreas: [...d.geoAreas!, { ...d.geoAreas![0], id: 'GEO-AREA-FATHER', name_en: 'Battambang' }],
    birthNotices: [...withBirthNotice.birthNotices!, fatherNotice],
  };
  const withBirthplaces = demoMothers(withBothNotices, '2026-12-12')[0];
  assert.equal(withBirthplaces.mother_place_of_birth, 'Tonle Basak, Cambodia');
  assert.equal(withBirthplaces.father_place_of_birth, 'Battambang, Cambodia');
  assert.equal(list[1].document_status, 'LOST');
  assert.equal(list[1].idpoor, 'none');

  const dParents: Partial<Snapshot> = {
    ...d,
    civilRecords: [
      ...d.civilRecords!,
      { id: 'CIVIL-RECORD-0034', record_type: 'MARRIAGE', person_id: 'PERSON-0067', related_person_id: 'PERSON-0068', registration_area_id: 'GEO-AREA-0003', status: 'REGISTERED', source_owner_id: 'x', certificate_ref: 'CERT-3002' },
    ],
  };
  const parents = demoParents(dParents, '2026-12-12');
  assert.equal(parents.some((p) => p.national_id === 'DOC-0187' && p.full_name_kh === 'លី សុជាតា' && p.role === 'mother'), true);
  assert.equal(parents.some((p) => p.national_id === 'DOC-0186' && p.full_name_kh === 'ចាន់ វិចិត្រ' && p.role === 'father'), true);
  assert.equal(parents.every((p) => p.document_status === 'VALID'), true);
});
