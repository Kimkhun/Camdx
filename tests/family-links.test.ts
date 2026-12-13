import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Snapshot } from '../shared/src/sandbox/cache.ts';
import { fullAreaAddress, resolveFamilyLinks, sandboxBirthplace } from '../shared/src/sandbox/family-links.ts';

const x = 'ORGANIZATION-0001';
const sampleSnapshot: Partial<Snapshot> = {
  people: [
    {
      id: 'PERSON-0068', full_name: 'LY Socheata', full_name_kh: 'លី សុជាតា', first_name_en: 'Socheata', last_name_en: 'LY',
      first_name_kh: 'សុជាតា', last_name_kh: 'លី', dob: '1990-05-08', gender: 'F',
      identity_status: 'VERIFIED', civil_registration_status: 'REGISTERED', source_owner_id: x,
    },
    {
      id: 'PERSON-0067', full_name: 'CHAN Vichet', full_name_kh: 'ចាន់ វិចិត្រ', first_name_en: 'Vichet', last_name_en: 'CHAN',
      first_name_kh: 'វិចិត្រ', last_name_kh: 'ចាន់', dob: '1990-10-22', gender: 'M',
      identity_status: 'VERIFIED', civil_registration_status: 'REGISTERED', source_owner_id: x,
    },
    {
      id: 'PERSON-0153', full_name: 'CHAN Sokha', full_name_kh: 'ចាន់ សុខា', dob: '2026-11-10', gender: 'M',
      identity_status: 'VERIFIED', civil_registration_status: 'REGISTERED', source_owner_id: x,
    },
    {
      id: 'PERSON-0007', full_name: 'OUK Kosal', full_name_kh: 'អ៊ុក កុសល', dob: '1986-03-14', gender: 'M',
      identity_status: 'VERIFIED', civil_registration_status: 'REGISTERED', source_owner_id: x,
    },
    {
      id: 'PERSON-0031', full_name: 'SOK Dalin', full_name_kh: 'សុខ ដាលីន', dob: '1988-01-01', gender: 'F',
      identity_status: 'VERIFIED', civil_registration_status: 'REGISTERED', source_owner_id: x,
    },
    {
      id: 'PERSON-0060', full_name: 'OUK Bopha', full_name_kh: 'អ៊ុក បុប្ផា', dob: '2026-11-20', gender: 'F',
      identity_status: 'UNVERIFIED', civil_registration_status: 'NOT_REGISTERED', source_owner_id: x,
    },
  ] as Snapshot['people'],
  identityDocuments: [
    { id: 'ID-68', person_id: 'PERSON-0068', document_type: 'NATIONAL_ID', document_ref: 'DOC-0187', issued_date: '2025-06-01', status: 'VALID', source_owner_id: x },
    { id: 'ID-67', person_id: 'PERSON-0067', document_type: 'NATIONAL_ID', document_ref: 'DOC-0186', issued_date: '2025-06-01', status: 'VALID', source_owner_id: x },
    { id: 'FB-68', person_id: 'PERSON-0068', document_type: 'FAMILY_BOOK', document_ref: 'DOC-0126', issued_date: '2025-01-01', status: 'VALID', source_owner_id: x, household_id: 'HOUSEHOLD-0027' },
    { id: 'ID-07', person_id: 'PERSON-0007', document_type: 'NATIONAL_ID', document_ref: 'DOC-0007', issued_date: '2025-01-01', status: 'VALID', source_owner_id: x },
    { id: 'FB-07', person_id: 'PERSON-0007', document_type: 'FAMILY_BOOK', document_ref: 'DOC-0096', issued_date: '2025-01-01', status: 'VALID', source_owner_id: x, household_id: 'HOUSEHOLD-0007' },
  ],
  households: [
    {
      household_id: 'HOUSEHOLD-0027',
      member_ids: ['PERSON-0067', 'PERSON-0068', 'PERSON-0153'],
      area_id: 'GEO-AREA-0010',
      status: 'ACTIVE',
      source_owner_id: x,
      relationships: [
        { person_id: 'PERSON-0067', related_person_id: 'PERSON-0068', relationship: 'SPOUSE', authority_status: 'NOT_APPLICABLE' },
        { person_id: 'PERSON-0153', related_person_id: 'PERSON-0068', relationship: 'PARENT', authority_status: 'VERIFIED' },
        { person_id: 'PERSON-0153', related_person_id: 'PERSON-0067', relationship: 'PARENT', authority_status: 'VERIFIED' },
      ],
    },
    {
      household_id: 'HOUSEHOLD-0007',
      member_ids: ['PERSON-0007', 'PERSON-0031', 'PERSON-0060'],
      area_id: 'GEO-AREA-0003',
      status: 'ACTIVE',
      source_owner_id: x,
      relationships: [
        { person_id: 'PERSON-0007', related_person_id: 'PERSON-0031', relationship: 'SPOUSE', authority_status: 'NOT_APPLICABLE' },
        { person_id: 'PERSON-0060', related_person_id: 'PERSON-0007', relationship: 'PARENT', authority_status: 'VERIFIED' },
        { person_id: 'PERSON-0060', related_person_id: 'PERSON-0031', relationship: 'GUARDIAN', authority_status: 'UNVERIFIED' },
      ],
    },
  ],
  residences: [
    { id: 'RES-68', person_id: 'PERSON-0068', household_id: 'HOUSEHOLD-0027', area_id: 'GEO-AREA-0010', valid_from: '2025-01-01', status: 'ACTIVE', source_owner_id: x },
    { id: 'RES-67', person_id: 'PERSON-0067', household_id: 'HOUSEHOLD-0027', area_id: 'GEO-AREA-0010', valid_from: '2025-01-01', status: 'ACTIVE', source_owner_id: x },
  ],
  civilRecords: [
    { id: 'CIVIL-RECORD-0034', record_type: 'MARRIAGE', person_id: 'PERSON-0067', related_person_id: 'PERSON-0068', registration_area_id: 'GEO-AREA-0010', registered_on: '2015-12-27', certificate_ref: 'CERT-3002', status: 'REGISTERED', source_owner_id: x },
    { id: 'CIVIL-RECORD-0012', record_type: 'BIRTH', person_id: 'PERSON-0153', related_person_id: 'PERSON-0068', registration_area_id: 'GEO-AREA-0010', registered_on: '2026-11-15', certificate_ref: 'CERT-2005', status: 'REGISTERED', source_owner_id: x },
  ],
  birthNotices: [
    { id: 'BIRTH-NOTICE-0012', child_id: 'PERSON-0153', parent_id: 'PERSON-0068', facility_id: 'FACILITY-0001', birth_date: '2026-11-10', notice_date: '2026-11-10', area_id: 'GEO-AREA-0010', status: 'ACKNOWLEDGED', source_owner_id: x },
    { id: 'BIRTH-NOTICE-0007', child_id: 'PERSON-0060', parent_id: 'PERSON-0007', facility_id: 'FACILITY-0001', birth_date: '2026-11-20', notice_date: '2026-11-20', area_id: 'GEO-AREA-0003', status: 'REPORTED', source_owner_id: x },
  ],
  geoAreas: [
    { id: 'GEO-AREA-0010', code: 'AREA-0010', level: 'COMMUNE', name_kh: 'ជ័យជំនះ', name_en: 'Chey Chumneah', parent_code: 'AREA-0002', code_list_version: 'GEO-0.2', source_owner_id: x },
    { id: 'GEO-AREA-0002', code: 'AREA-0002', level: 'DISTRICT', name_kh: 'ដូនពេញ', name_en: 'Daun Penh', parent_code: 'AREA-0001', code_list_version: 'GEO-0.2', source_owner_id: x },
    { id: 'GEO-AREA-0001', code: 'AREA-0001', level: 'PROVINCE', name_kh: 'ភ្នំពេញ', name_en: 'Phnom Penh', code_list_version: 'GEO-0.2', source_owner_id: x },
    { id: 'GEO-AREA-0003', code: 'AREA-0003', level: 'COMMUNE', name_kh: 'ទន្លេបាសាក់', name_en: 'Tonle Basak', code_list_version: 'GEO-0.2', source_owner_id: x },
  ],
  idpoor: [
    { id: 'COV-1', programme_code: 'IDPOOR', household_id: 'HOUSEHOLD-0027', status: 'NOT_ELIGIBLE', assessed_on: '2026-01-01', source_owner_id: x, program_record_ref: 'COVERAGE-REF-0001', basis: 'HOUSEHOLD_ASSESSMENT' },
    { id: 'COV-2', programme_code: 'IDPOOR', household_id: 'HOUSEHOLD-0007', status: 'ELIGIBLE', assessed_on: '2026-01-01', valid_until: '2027-06-01', source_owner_id: x, program_record_ref: 'COVERAGE-REF-0002', basis: 'HOUSEHOLD_ASSESSMENT' },
  ],
  familyPackage: [
    { id: 'COV-3', programme_code: 'FAMILY_PACKAGE', household_id: 'HOUSEHOLD-0007', status: 'ELIGIBLE', assessed_on: '2026-01-01', valid_until: '2027-06-01', source_owner_id: x, program_record_ref: 'COVERAGE-REF-0003', basis: 'FAMILY_BENEFIT_ASSESSMENT' },
  ],
};

test('birthplace uses the person’s own matching birth notice, independent of residence', () => {
  assert.equal(sandboxBirthplace(sampleSnapshot, 'PERSON-0068'), null);
  assert.equal(sandboxBirthplace(sampleSnapshot, 'PERSON-0153'), 'Chey Chumneah, Daun Penh, Phnom Penh, Cambodia');
  const mothersNotice = {
    ...sampleSnapshot.birthNotices![0], child_id: 'PERSON-0068', birth_date: '1990-05-08', area_id: 'GEO-AREA-0003',
  };
  assert.equal(sandboxBirthplace({ ...sampleSnapshot, birthNotices: [mothersNotice] }, 'PERSON-0068'), 'Tonle Basak, Cambodia');
  assert.equal(sandboxBirthplace({ ...sampleSnapshot, birthNotices: [mothersNotice, { ...mothersNotice, area_id: 'GEO-AREA-0010' }] }, 'PERSON-0068'), null);
});

test('family links: married mother resolves self, marriage cert, masked spouse ID, household & child', () => {
  const links = resolveFamilyLinks(sampleSnapshot, 'DOC-0187', '2026-12-12');
  assert.equal(links.data_source, 'sandbox');
  assert.equal(links.self?.full_name, 'LY Socheata');
  assert.equal(links.self?.full_name_kh, 'លី សុជាតា');
  assert.equal(links.self?.national_id, 'DOC-0187');
  assert.equal(links.self?.area_name, 'Chey Chumneah');
  assert.equal(links.self?.address, 'Chey Chumneah, Daun Penh, Phnom Penh, Cambodia');
  assert.equal(links.self?.address_kh, 'ជ័យជំនះ, ដូនពេញ, ភ្នំពេញ, កម្ពុជា');
  assert.equal(links.marriage?.certificate_ref, 'CERT-3002');
  assert.equal(links.marriage?.spouse.full_name, 'CHAN Vichet');
  assert.equal(links.marriage?.spouse.full_name_kh, 'ចាន់ វិចិត្រ');
  assert.equal(links.marriage?.spouse.address, 'Chey Chumneah, Daun Penh, Phnom Penh, Cambodia');
  assert.equal(links.marriage?.spouse.national_id_masked, '•••• •••• 0186');
  assert.equal(links.marriage?.spouse.national_id, null);
  assert.equal(links.unregistered_spouse, null);
  assert.equal(links.household?.family_book_ref, 'DOC-0126');
  assert.equal(links.household?.idpoor_status, 'not_eligible');
  assert.equal(links.household?.members.find((m) => m.person_id === 'PERSON-0067')?.relationship, 'SPOUSE');
  assert.equal(links.household?.members.find((m) => m.person_id === 'PERSON-0153')?.relationship, 'CHILD');
  assert.equal(links.sandbox_children.length, 1);
  assert.equal(links.sandbox_children[0].full_name_kh, 'ចាន់ សុខា');
  assert.equal(links.sandbox_children[0].certificate_ref, 'CERT-2005');
});

test('family links: father lookup resolves spouse and shared child symmetrically', () => {
  const links = resolveFamilyLinks(sampleSnapshot, 'DOC-0186', '2026-12-12');
  assert.equal(links.self?.full_name, 'CHAN Vichet');
  assert.equal(links.marriage?.spouse.full_name, 'LY Socheata');
  assert.equal(links.household?.household_id, 'HOUSEHOLD-0027');
  assert.equal(links.sandbox_children.some((c) => c.person_id === 'PERSON-0153'), true);
});

test('family links: household SPOUSE without MARRIAGE civil record sets unregistered_spouse', () => {
  const links = resolveFamilyLinks(sampleSnapshot, 'DOC-0007', '2026-12-12');
  assert.equal(links.marriage, null);
  assert.equal(links.unregistered_spouse?.full_name, 'SOK Dalin');
  assert.equal(links.unregistered_spouse?.full_name_kh, 'សុខ ដាលីន');
  assert.equal(links.household?.idpoor_status, 'eligible');
  assert.equal(links.household?.family_package_status, 'eligible');
  assert.equal(links.sandbox_children[0].birth_notice_id, 'BIRTH-NOTICE-0007');
  assert.equal(links.sandbox_children[0].civil_registration_status, 'NOT_REGISTERED');
});

test('family links: unknown ID or empty snapshot degrades cleanly to local empty state', () => {
  const empty = resolveFamilyLinks({}, 'DOC-0187', '2026-12-12');
  assert.equal(empty.data_source, 'local');
  assert.equal(empty.self, null);
  assert.deepEqual(empty.sandbox_children, []);

  const missing = resolveFamilyLinks(sampleSnapshot, 'DOC-9999', '2026-12-12');
  assert.equal(missing.data_source, 'local');
  assert.equal(missing.self, null);

  const cycleSnapshot: Partial<Snapshot> = {
    geoAreas: [
      { id: 'A', code: 'C1', level: 'COMMUNE', name_kh: 'ក', name_en: 'Area A', parent_code: 'C2', code_list_version: '1', source_owner_id: x },
      { id: 'B', code: 'C2', level: 'DISTRICT', name_kh: 'ខ', name_en: 'Area B', parent_code: 'C1', code_list_version: '1', source_owner_id: x },
    ],
  };
  assert.deepEqual(fullAreaAddress(cycleSnapshot, 'A'), {
    address: 'Area A, Area B, Cambodia',
    address_kh: 'ក, ខ, កម្ពុជា',
  });
});
