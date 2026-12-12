import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { createSandboxCache } from '../shared/src/sandbox/cache.ts';
import type { Snapshot } from '../shared/src/sandbox/cache.ts';
import { sandboxChecklist } from '../shared/src/sandbox/checklist.ts';
import { sandboxClient } from '../shared/src/sandbox/client.ts';
import { linkDemos } from '../shared/src/sandbox/demo.ts';
import { findBirthNotice } from '../shared/src/sandbox/link.ts';

const person = (id: string, extra: object = {}) => ({ id, full_name: id, dob: '1990-01-01', identity_status: 'VERIFIED', civil_registration_status: 'REGISTERED', source_owner_id: 'x', ...extra });
const x = 'x';

// Shaped like the v1.0 dataset: BIRTH-NOTICE-0007 names the FATHER (PERSON-0007) of unregistered PERSON-0060.
const d: Partial<Snapshot> = {
  people: [
    person('PERSON-0007', { full_name: 'OUK Kosal', gender: 'M' }),
    person('PERSON-0031', { full_name: 'SOK Dalin', gender: 'F', first_name_en: 'Dalin', last_name_en: 'SOK', dob: '1988-01-01' }),
    person('PERSON-0060', { full_name: 'OUK Bopha', gender: 'F', dob: '2026-11-20', civil_registration_status: 'NOT_REGISTERED' }),
    person('PERSON-0064', { full_name: 'TEP Socheata', gender: 'F' }),
    person('PERSON-0065', { full_name: 'MEAS Sopheak', gender: 'M' }),
    person('PERSON-0150', { full_name: 'TEP Bunthoeun', gender: 'M', dob: '2026-11-01' }),
  ] as Snapshot['people'],
  identityDocuments: [
    { id: 'ID-7', person_id: 'PERSON-0007', document_type: 'NATIONAL_ID', document_ref: 'DOC-0007', issued_date: x, status: 'VALID', source_owner_id: x },
    { id: 'ID-64', person_id: 'PERSON-0064', document_type: 'NATIONAL_ID', document_ref: 'DOC-0184', issued_date: x, status: 'LOST', source_owner_id: x },
    { id: 'PP-64', person_id: 'PERSON-0064', document_type: 'PASSPORT', document_ref: 'DOC-0300', issued_date: x, status: 'VALID', source_owner_id: x },
    { id: 'FB-64', person_id: 'PERSON-0064', document_type: 'FAMILY_BOOK', document_ref: 'DOC-0400', issued_date: x, status: 'VALID', source_owner_id: x },
  ],
  households: [{ household_id: 'HOUSEHOLD-0007', member_ids: ['PERSON-0007', 'PERSON-0031', 'PERSON-0060'], area_id: 'GEO-AREA-0003', status: 'ACTIVE', source_owner_id: x }],
  birthNotices: [
    { id: 'BIRTH-NOTICE-0007', child_id: 'PERSON-0060', parent_id: 'PERSON-0007', facility_id: 'FACILITY-0001', birth_date: '2026-11-20', notice_date: '2026-11-20', area_id: 'GEO-AREA-0003', status: 'REPORTED', source_owner_id: x },
    { id: 'BIRTH-NOTICE-0020', child_id: 'PERSON-0150', parent_id: 'PERSON-0064', facility_id: 'FACILITY-0001', birth_date: '2026-11-01', notice_date: '2026-11-01', area_id: 'GEO-AREA-0010', status: 'ACKNOWLEDGED', source_owner_id: x },
  ],
  facilities: [{ id: 'FACILITY-0001', organization_id: x, facility_name: 'Tonle Basak community clinic', facility_type: 'CLINIC', area_id: x, programs: [], source_owner_id: x }],
  serviceApplications: [{ id: 'SERVICE-APPLICATION-0001', service_id: 'SERVICE-DEFINITION-0001', applicant_id: 'PERSON-0007', related_record_id: 'BIRTH-NOTICE-0007', related_record_type: 'BirthNotice', status: 'SUBMITTED', source_owner_id: x }],
  lostReports: [{ id: 'LOST-REPORT-0001', person_id: 'PERSON-0064', document_id: 'ID-64', reported_at: '2026-12-02T09:00:00+07:00', status: 'VERIFIED', source_owner_id: x }],
  geoAreas: [{ id: 'GEO-AREA-0010', code: 'AREA-0010', level: 'COMMUNE', name_kh: 'ជ័យជំនះ', name_en: 'Chey Chumneah', code_list_version: 'GEO-0.2', source_owner_id: x }],
  serviceDefinitions: [],
};

test('C: a notice naming the father of an unregistered child → link, with facility and application', () => {
  const m = findBirthNotice(d, { mother: null, father: 'PERSON-0007' });
  assert.equal(m?.kind, 'link');
  assert.equal(m?.via, 'father');
  assert.equal(m?.notice_id, 'BIRTH-NOTICE-0007');
  assert.equal(m?.child_id, 'PERSON-0060');
  assert.equal(m?.facility_name, 'Tonle Basak community clinic');
  assert.deepEqual(m?.application, { id: 'SERVICE-APPLICATION-0001', status: 'SUBMITTED' });
});

test('C: a notice whose child is already registered → "registered" (warn, still create our own record)', () => {
  const m = findBirthNotice(d, { mother: 'PERSON-0064' });
  assert.equal(m?.kind, 'registered');
  assert.equal(m?.child_name, 'TEP Bunthoeun');
});

test('C: no notice for this parent → null (create our own baby)', () => {
  assert.equal(findBirthNotice(d, { mother: 'PERSON-0031' }), null);
  assert.equal(findBirthNotice(d, {}), null);
});

test('C demo: the linkable family is found through the father, with the household woman as mother', () => {
  const [f] = linkDemos(d);
  assert.equal(f.notice_id, 'BIRTH-NOTICE-0007');
  assert.equal(f.parent.national_id, 'DOC-0007');
  assert.equal(f.other_adult?.full_name, 'SOK Dalin');
  assert.equal(f.other_adult?.has_national_id, false);
});

const base = {
  data: d, mother: d.people!.find((p) => p.id === 'PERSON-0064')!,
  ourNotice: { tracking_number: 'DEMO-LBN-20261212-ABC123', received_at: '2026-12-12T03:00:00Z' }, checkedAt: '2026-12-12T04:00:00Z',
};

test('D: LOST national ID but a VALID passport → identity met; the lost report is shown', () => {
  const rows = sandboxChecklist({ ...base, residences: { items: [], via: 'live' }, civilRecords: { items: [], via: 'live' }, sandboxNoticeId: null });
  const id = rows.find((r) => r.category === 'mother_identity')!;
  assert.equal(id.status, 'ok');
  const nid = id.evidence.find((e) => e.kind === 'identity_document' && e.document_type === 'NATIONAL_ID') as any;
  assert.equal(nid.ok, false);
  assert.equal(nid.lost_report.status, 'VERIFIED');
  assert.ok(id.evidence.every((e) => e.source === 'moi_sandbox' && e.checked_at === base.checkedAt));
});

test('D: only a LOST national ID → warning, not ok', () => {
  const data = { ...d, identityDocuments: d.identityDocuments!.filter((x) => x.id !== 'PP-64') };
  const rows = sandboxChecklist({ ...base, data, residences: { items: [], via: 'live' }, civilRecords: { items: [], via: 'live' }, sandboxNoticeId: null });
  assert.equal(rows.find((r) => r.category === 'mother_identity')!.status, 'warning');
});

test('D: residence met by a family book OR an active residence; paternity "not married" still allows registration', () => {
  const noBook = { ...d, identityDocuments: d.identityDocuments!.filter((x) => x.id !== 'FB-64') };
  const active = { items: [{ id: 'R', person_id: 'PERSON-0064', area_id: 'GEO-AREA-0010', valid_from: '2025-01-24', status: 'ACTIVE' as const, source_owner_id: x }], via: 'live' as const };
  const rows = sandboxChecklist({ ...base, data: noBook, residences: active, civilRecords: { items: [], via: 'cache' }, sandboxNoticeId: null });
  const res = rows.find((r) => r.category === 'residence')!;
  assert.equal(res.status, 'ok');
  assert.equal((res.evidence[0] as any).area_name, 'Chey Chumneah');
  const pat = rows.find((r) => r.category === 'paternity')!;
  assert.equal(pat.status, 'info');
  assert.equal(pat.evidence[0].kind, 'not_married');
  assert.equal(pat.evidence[0].via, 'cache');
});

test('D: a marriage record names the spouse; a linked sandbox notice and its application are birth proof', () => {
  const marriage = { items: [{ id: 'CIVIL-RECORD-0033', record_type: 'MARRIAGE' as const, person_id: 'PERSON-0064', related_person_id: 'PERSON-0065', registration_area_id: x, registered_on: '2026-11-25', certificate_ref: 'CERT-0090', status: 'REGISTERED' as const, source_owner_id: x }], via: 'live' as const };
  const rows = sandboxChecklist({ ...base, residences: { items: [], via: 'live' }, civilRecords: marriage, sandboxNoticeId: 'BIRTH-NOTICE-0007' });
  const pat = rows.find((r) => r.category === 'paternity')!;
  assert.equal(pat.status, 'ok');
  assert.equal((pat.evidence[0] as any).spouse_name, 'MEAS Sopheak');
  const proof = rows.find((r) => r.category === 'birth_proof')!;
  assert.deepEqual(proof.evidence.map((e) => [e.kind, e.source]), [['our_notice', 'our_hospital'], ['sandbox_notice', 'moh_sandbox'], ['application', 'moi_sandbox']]);
});

test('per-person lookups: live when the sandbox answers, worked out from the cache when it does not', async () => {
  let live = true;
  const residences = [{ id: 'RESIDENCE-0021', person_id: 'PERSON-0064', area_id: 'GEO-AREA-0010', valid_from: '2025-01-24', status: 'ACTIVE', source_owner_id: x }];
  const server = createServer((req, res) => {
    const url = new URL(req.url!, 'http://x');
    if (url.pathname.includes('/people/PERSON-0064/') && !live) return res.writeHead(503).end('{}');
    const items = url.pathname.endsWith('residences') ? residences : [];
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ items, total: items.length, limit: 100, offset: 0 }));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const original = console.log;
  console.log = () => {};
  try {
    const client = sandboxClient({ baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, token: 'camdx_test', service: 'test', sleep: async () => {} });
    const cache = createSandboxCache({ client, service: 'test', collections: ['residences'] });
    await cache.refresh();
    const a = await cache.personList('residences', 'PERSON-0064');
    assert.equal(a.via, 'live');
    assert.equal(a.items.length, 1);
    live = false;
    const b = await cache.personList('residences', 'PERSON-0064');
    assert.equal(b.via, 'cache');
    assert.equal(b.items.length, 1);
  } finally {
    console.log = original;
    server.close();
  }
});
