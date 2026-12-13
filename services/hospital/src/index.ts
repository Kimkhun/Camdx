// Ministry of Health hospital system (mock). A nurse records a birth once; the hospital sends each
// agency only the part that agency needs, as three separate calls through the exchange.
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AUTH_SCHEMA, seedAccounts, staffAuth } from '../../../shared/src/auth.ts';
import type { Session } from '../../../shared/src/auth.ts';
import { connectDb, insertRows } from '../../../shared/src/db.ts';
import { loadGeo } from '../../../shared/src/geo.ts';
import { HttpError, createApp, demoMode, env, limit, rateLimiter, start, uuidParam } from '../../../shared/src/http.ts';
import { birthReported } from '../../../shared/src/event.ts';
import { ACCESS_SCHEMA, exchangeClient, exposeAccessLog, loadMember, provider, recordAccess, resettable, sandboxStatusRoute } from '../../../shared/src/member.ts';
import { maskId } from '../../../shared/src/mask.ts';
import { sandboxFromEnv } from '../../../shared/src/sandbox/cache.ts';
import { demoMothers, linkDemos } from '../../../shared/src/sandbox/demo.ts';
import { resolveFamilyLinks, sandboxBirthplace } from '../../../shared/src/sandbox/family-links.ts';
import { findBirthNotice } from '../../../shared/src/sandbox/link.ts';
import { NATIONAL_ID_PATTERN } from '../../../shared/src/sandbox/mapping.ts';
import { buildSeed, khDate, newBabyRef, newTrackingNumber } from '../../../shared/src/seed.ts';

const NAME = 'hospital';
const db = await connectDb(NAME, `
  ${AUTH_SCHEMA}
  CREATE TABLE IF NOT EXISTS births (
    birth_event_id UUID PRIMARY KEY, submission_id UUID UNIQUE, baby_ref TEXT NOT NULL, facility_code TEXT NOT NULL,
    created_by TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), baby_name TEXT, baby_sex TEXT NOT NULL,
    born_at TIMESTAMPTZ NOT NULL, weight_grams INT NOT NULL, mother_national_id TEXT NOT NULL, mother_name TEXT NOT NULL,
    mother_dob DATE, mother_id_verified BOOLEAN NOT NULL, father_name TEXT, village_code TEXT NOT NULL,
    consent_given BOOLEAN NOT NULL);
  -- Notice of live birth fields (Inter-Ministerial Prakas 4772, Praka 4 and Annex 1). Added later, so ALTER for old volumes.
  ALTER TABLE births ADD COLUMN IF NOT EXISTS tracking_number TEXT;
  ALTER TABLE births ADD COLUMN IF NOT EXISTS facility_type TEXT;
  ALTER TABLE births ADD COLUMN IF NOT EXISTS place_of_birth_type TEXT;
  ALTER TABLE births ADD COLUMN IF NOT EXISTS place_of_birth_other TEXT;
  ALTER TABLE births ADD COLUMN IF NOT EXISTS place_village_code TEXT;
  ALTER TABLE births ADD COLUMN IF NOT EXISTS birth_type TEXT;
  ALTER TABLE births ADD COLUMN IF NOT EXISTS birth_type_other TEXT;
  ALTER TABLE births ADD COLUMN IF NOT EXISTS attendant_type TEXT;
  ALTER TABLE births ADD COLUMN IF NOT EXISTS attendant_other TEXT;
  ALTER TABLE births ADD COLUMN IF NOT EXISTS mother_phone TEXT;
  ALTER TABLE births ADD COLUMN IF NOT EXISTS father_phone TEXT;
  ALTER TABLE births ADD COLUMN IF NOT EXISTS parents_married BOOLEAN;
  ALTER TABLE births ADD COLUMN IF NOT EXISTS paternity_acknowledged BOOLEAN;
  -- CamDX sandbox ids, kept NEXT TO ours (never instead of them). Father's ID: used only to find an existing notice.
  ALTER TABLE births ADD COLUMN IF NOT EXISTS father_national_id TEXT;
  ALTER TABLE births ADD COLUMN IF NOT EXISTS sandbox_mother_id TEXT;
  ALTER TABLE births ADD COLUMN IF NOT EXISTS sandbox_child_id TEXT;
  ALTER TABLE births ADD COLUMN IF NOT EXISTS sandbox_birth_notice_id TEXT;
  -- Live birth record (Prakas 3068) details, asked here so the family does not have to go to the commune office.
  ALTER TABLE births ADD COLUMN IF NOT EXISTS mother_place_of_birth TEXT;
  ALTER TABLE births ADD COLUMN IF NOT EXISTS father_nationality TEXT;
  ALTER TABLE births ADD COLUMN IF NOT EXISTS father_dob DATE;
  ALTER TABLE births ADD COLUMN IF NOT EXISTS father_place_of_birth TEXT;
  ALTER TABLE births ADD COLUMN IF NOT EXISTS mother_name_kh TEXT;
  ALTER TABLE births ADD COLUMN IF NOT EXISTS father_name_kh TEXT;
  ALTER TABLE births ADD COLUMN IF NOT EXISTS baby_name_kh TEXT;
  ALTER TABLE births ADD COLUMN IF NOT EXISTS mother_id_address TEXT;
  ALTER TABLE births ADD COLUMN IF NOT EXISTS father_id_address TEXT;
  CREATE TABLE IF NOT EXISTS deliveries (
    event_id UUID NOT NULL, agency TEXT NOT NULL, status TEXT NOT NULL, error TEXT, attempts INT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (event_id, agency));
  DROP TABLE IF EXISTS deaths;
  ${ACCESS_SCHEMA}
`);
const geo = loadGeo(env('DATA_DIR'), NAME);
const member = loadMember(NAME);
const call = exchangeClient(member);
// Step by step: the hospital makes a notice of live birth and sends it to the commune civil registry ONLY. It is not a
// birth certificate. Benefits (IDPoor, NSAF) are told by the registry, and only after the commune registers the birth.
const AGENCIES = ['registry'] as const;
type Agency = (typeof AGENCIES)[number];

const seedFamilies = buildSeed(geo).families;
const facilityList = buildSeed(geo).facilities;

const localAddressFor = (nationalId: string | null | undefined): { address: string | null; address_kh: string | null } => {
  if (!nationalId) return { address: null, address_kh: null };
  const f = seedFamilies.find((x) => x.national_id === nationalId || x.father_national_id === nationalId);
  if (!f) return { address: null, address_kh: null };
  const v = f.village;
  return {
    address: `${v.village_name}, ${v.commune_name}, ${v.district_name}, ${v.province_name}, Cambodia`,
    address_kh: `${[v.village_name_kh || v.village_name, v.commune_name_kh || v.commune_name, v.district_name_kh || v.district_name, v.province_name_kh || v.province_name].join(', ')}, កម្ពុជា`,
  };
};

// Organizer sandbox (read-only). The hospital reads MOH birth notices and, in demo mode, picks demo mothers.
const sandbox = sandboxFromEnv(NAME, ['people', 'identityDocuments', 'households', 'residences', 'civilRecords', 'birthNotices', 'facilities', 'geoAreas', 'idpoor', 'serviceApplications']);
void sandbox.start();
/** What the UI needs to label values: sandbox, local on purpose, or local because the sandbox is offline. */
const dataSource = () => {
  const s = sandbox.status();
  return { data_source: s.data_source, offline: s.requested && s.data_source === 'local', snapshot_date: s.snapshot_date };
};
const facility = (code: string) => facilityList.find((f) => f.code === code)!;

async function seed() {
  const { births } = buildSeed(geo);
  await insertRows(db, 'births', births.map((b) => ({
    birth_event_id: b.birth_event_id, baby_ref: b.baby_ref, facility_code: b.facility.code,
    created_by: b.facility.code === 'DEMO-HF-01' ? 'nurse.sophea' : 'nurse.vanna', created_at: b.recorded_at,
    baby_name: b.baby_name, baby_name_kh: b.baby_name_kh, baby_sex: b.baby_sex, born_at: b.born_at, weight_grams: b.weight_grams,
    mother_national_id: b.family.national_id, mother_name: b.family.mother_name, mother_name_kh: b.family.mother_name_kh,
    mother_dob: b.family.id_valid ? b.family.mother_dob : null,
    mother_id_verified: b.family.id_valid, father_name: b.family.father_name, father_name_kh: b.family.father_name_kh,
    father_national_id: b.family.father_national_id, village_code: b.family.village.village_code, consent_given: true,
    mother_id_address: `${b.family.village.village_name}, ${b.family.village.commune_name}, ${b.family.village.district_name}, ${b.family.village.province_name}, Cambodia`,
    father_id_address: b.family.father_national_id
      ? `${b.family.village.village_name}, ${b.family.village.commune_name}, ${b.family.village.district_name}, ${b.family.village.province_name}, Cambodia`
      : null,
    tracking_number: b.tracking_number, facility_type: b.facility.type, place_of_birth_type: b.place_of_birth_type,
    place_village_code: b.place_village_code, birth_type: b.birth_type, attendant_type: b.attendant_type,
    mother_phone: b.family.mother_phone, father_phone: b.family.father_phone, parents_married: b.family.marriage !== 'none',
    paternity_acknowledged: b.family.acknowledged,
  })));
  await insertRows(db, 'deliveries', births.flatMap((b) => AGENCIES.map((agency) => ({ event_id: b.birth_event_id, agency, status: 'delivered', attempts: 1, updated_at: b.recorded_at }))));
  await insertRows(db, 'access_log', births.map((b) => ({ birth_event_id: b.birth_event_id, action: 'Recorded the birth', actor: 'Hospital (MoH)', purpose: 'CIVIL_REGISTRATION', accessed_at: b.recorded_at })));
}
if ((await db.query('SELECT 1 FROM births LIMIT 1')).rowCount === 0) await seed();
await seedAccounts(db, [
  { username: 'nurse.sophea', display_name: 'Nurse Sophea', role: 'nurse', scope: facilityList[0].code, scope_label: facilityList[0].name },
  { username: 'nurse.vanna', display_name: 'Nurse Vanna', role: 'nurse', scope: facilityList[1].code, scope_label: facilityList[1].name },
]);

/** The notice of live birth exactly as the commune registry receives it. */
function payloadFor(agency: Agency, b: any) {
  const born_at = new Date(b.born_at).toISOString();
  // Feature F: the sandbox's EventNotification envelope. No personal data in it, so the exchange can log it whole; every
  // later message about this birth (registry to IDPoor and NSAF) carries the same correlation_id (our birth event id).
  const event = birthReported(b, member.id);
  switch (agency) {
    case 'registry':
      return {
        service: 'registry/birth-notifications',
        purpose: 'CIVIL_REGISTRATION',
        body: {
          // No weight_grams: the registry does not need it. It stays in the hospital's own copy of the notice.
          event,
          birth_event_id: b.birth_event_id, baby_ref: b.baby_ref, baby_name: b.baby_name, baby_name_kh: b.baby_name_kh ?? null,
          baby_sex: b.baby_sex, born_at,
          mother_national_id: b.mother_national_id, mother_name: b.mother_name, mother_name_kh: b.mother_name_kh ?? null,
          mother_dob: b.mother_dob, mother_id_verified: b.mother_id_verified,
          father_name: b.father_name, father_name_kh: b.father_name_kh ?? null, father_national_id: b.father_national_id ?? null,
          village_code: b.village_code,
          facility_code: b.facility_code, facility_name: facility(b.facility_code).name, consent_given: b.consent_given,
          // Prakas 4772, Praka 4: the rest of the notice of live birth.
          tracking_number: b.tracking_number, facility_type: b.facility_type, place_of_birth_type: b.place_of_birth_type,
          place_of_birth_other: b.place_of_birth_other, place_village_code: b.place_village_code, birth_type: b.birth_type,
          birth_type_other: b.birth_type_other, attendant_type: b.attendant_type, attendant_other: b.attendant_other,
          mother_phone: b.mother_phone, father_phone: b.father_phone,
          // Not on the notice: asked by this prototype so the registrar knows which paternity document to look for.
          parents_married: b.parents_married, paternity_acknowledged: b.paternity_acknowledged,
          // Sandbox ids when this birth was linked to an existing MOH birth notice (feature C); null otherwise.
          sandbox_birth_notice_id: b.sandbox_birth_notice_id ?? null, sandbox_child_id: b.sandbox_child_id ?? null,
          // Live birth record (Prakas 3068) and National ID registered addresses
          mother_id_address: b.mother_id_address ?? null, father_id_address: b.father_id_address ?? null,
          mother_place_of_birth: b.mother_place_of_birth ?? null, father_nationality: b.father_nationality ?? null,
          father_dob: b.father_dob ? khDate(b.father_dob) : null, father_place_of_birth: b.father_place_of_birth ?? null,
        },
      };
  }
}

async function deliver(birth: any, agency: Agency, userId: string) {
  const { service, purpose, body } = payloadFor(agency, birth);
  const result = await call(service, body, { purpose, userId });
  await db.query(
    `INSERT INTO deliveries (event_id, agency, status, error, attempts) VALUES ($1,$2,$3,$4,1)
     ON CONFLICT (event_id, agency) DO UPDATE SET status=$3, error=$4, attempts=deliveries.attempts+1, updated_at=now()`,
    [birth.birth_event_id, agency, result.ok ? 'delivered' : 'failed', result.error ?? null],
  );
}

async function deliveriesFor(eventIds: string[]) {
  const { rows } = await db.query('SELECT event_id, agency, status, error FROM deliveries WHERE event_id = ANY($1::uuid[])', [eventIds]);
  return (id: string) => AGENCIES.map((agency) => {
    const row = rows.find((r) => r.event_id === id && r.agency === agency);
    return { agency, status: row?.status ?? 'pending', error: row?.error ?? null };
  });
}

/** Names (not values) of the fields each agency was sent, shown to the nurse. */
const fieldsSent = (birth: any) => Object.fromEntries(AGENCIES.map((a) => [a, Object.keys(payloadFor(a, birth).body)]));

async function ownBirth(session: Session, id: string) {
  const { rows } = await db.query('SELECT * FROM births WHERE birth_event_id=$1', [id]);
  if (!rows[0]) throw new HttpError(404, 'no such birth record');
  if (rows[0].facility_code !== session.scope || rows[0].created_by !== session.subject) throw new HttpError(403, 'this birth was not submitted by you at your facility');
  return rows[0];
}

const app = createApp(NAME);
const auth = staffAuth(app, db, { prefix: '/api/hospital', role: 'nurse', kind: 'nurse' });
const nationalId = z.string().trim().toUpperCase().regex(NATIONAL_ID_PATTERN, 'national ID: 9 to 12 digits, or a sandbox number like DOC-0184');
const namePart = z.string().trim().min(1).max(40).regex(/^[\p{L}\p{M}\u200B\u200C\u200D' .-]+$/u, 'letters only');
const name = z.string().trim().min(2).max(60).regex(/^[\p{L}\p{M}\u200B\u200C\u200D' .-]+$/u, 'letters only');

// The hospital's catchment: villages in the provinces the demo hospitals serve (not all ~14,500 in Cambodia).
const demoCommuneCodes = geo.demoCommunes.map((c) => c[0].commune_code);
const catchmentProvinces = new Set(geo.demoCommunes.map((c) => c[0].province_code));
const catchment = geo.villages
  .filter((v) => catchmentProvinces.has(v.province_code))
  .map((v) => ({
    code: v.village_code,
    label: `${v.village_name}, ${v.commune_name}, ${v.district_name}`,
    label_km: [v.village_name_kh || v.village_name, v.commune_name_kh || v.commune_name, v.district_name_kh || v.district_name].join(', '),
    commune_code: v.commune_code,
  }));

app.get('/api/hospital/villages', async (req) => {
  const session = await auth.require(req);
  const f = facility(session.scope);
  const place = geo.village(f.village_code);
  return {
    source: geo.source, demo_communes: demoCommuneCodes, villages: catchment, ...dataSource(),
    // The facility block of the notice: type, code and location (Prakas 4772, Annex 1).
    facility: { code: f.code, name: f.name, type: f.type, village_code: f.village_code, location: place && `${place.village_name}, ${place.commune_name}, ${place.district_name}, ${place.province_name}` },
  };
});

// e-KYC information check. POST, not GET: a national ID never appears in a URL.
// The answer is a score and the fields that differ; the Ministry's stored name and date of birth never come back.
const checksPerNurse = rateLimiter(20, 3_600_000); // 20 checks per nurse per hour
const checkBody = z.strictObject({ national_id: nationalId, first_name: namePart, last_name: namePart, dob: z.iso.date() });
app.post('/api/hospital/verify-mother', { preHandler: limit(30) }, async (req) => {
  const session = await auth.require(req);
  const input = checkBody.parse(req.body);
  checksPerNurse(session.subject);
  const result = await call('national-id/identity/check', input, { purpose: 'CIVIL_REGISTRATION', userId: `hospital:${session.subject}` });
  if (!result.ok) throw new HttpError(502, `identity check unavailable: ${result.error}`);
  return result.data;
});

// Feature C: is there already a sandbox MOH birth notice naming this mother (or the father, if his ID is given)?
// Answers with the notice and the child it names, so the nurse links to it instead of creating a second person.
const sandboxPerson = (nationalId: string | null | undefined) => (nationalId ? sandbox.nationalIdDocument(nationalId)?.person_id ?? null : null);
const noticeFor = (motherId: string, fatherId?: string | null) =>
  sandbox.active() ? findBirthNotice(sandbox.data(), { mother: sandboxPerson(motherId), father: sandboxPerson(fatherId) }) : null;
const lookupsPerNurse = rateLimiter(60, 3_600_000);
app.post('/api/hospital/birth-notice-lookup', { preHandler: limit(30) }, async (req) => {
  const session = await auth.require(req);
  const input = z.strictObject({ mother_national_id: nationalId.nullable().default(null), father_national_id: nationalId.nullable().default(null) }).parse(req.body);
  if (!input.mother_national_id && !input.father_national_id) throw new HttpError(400, "give the mother's or the father's ID number");
  lookupsPerNurse(session.subject);
  return { ...dataSource(), match: sandbox.active() ? findBirthNotice(sandbox.data(), { mother: sandboxPerson(input.mother_national_id), father: sandboxPerson(input.father_national_id) }) : null };
});

app.post('/api/hospital/parent-links', { preHandler: limit(30) }, async (req) => {
  const session = await auth.require(req);
  const input = z.strictObject({
    mother_national_id: nationalId.nullable().optional(),
    father_national_id: nationalId.nullable().optional(),
  }).refine((v) => !!(v.mother_national_id || v.father_national_id), {
    message: "give the mother's or the father's ID number",
  }).parse(req.body);
  lookupsPerNurse(session.subject);
  const motherId = input.mother_national_id ?? null;
  const fatherId = input.father_national_id ?? null;
  if (!sandbox.active()) {
    const mAddr = localAddressFor(motherId);
    const fAddr = localAddressFor(fatherId);
    return {
      ...dataSource(),
      marriage: null,
      unregistered_spouse: null,
      household_id: null,
      mother_place_of_birth: null,
      father_place_of_birth: null,
      mother_address: mAddr.address,
      mother_address_kh: mAddr.address_kh,
      father_address: fAddr.address,
      father_address_kh: fAddr.address_kh,
    };
  }
  const today = khDate(Date.now());
  const motherLinks = motherId ? resolveFamilyLinks(sandbox.data(), motherId, today, { includeSpouseNationalId: true }) : null;
  const fatherLinks = fatherId ? resolveFamilyLinks(sandbox.data(), fatherId, today, { includeSpouseNationalId: true }) : null;
  const linkedSpouse = motherLinks?.marriage?.spouse ?? motherLinks?.unregistered_spouse;
  const motherLocal = localAddressFor(motherId);
  const fatherLocal = localAddressFor(fatherId);
  return {
    ...dataSource(),
    marriage: motherLinks?.marriage ?? null,
    unregistered_spouse: motherLinks?.unregistered_spouse ?? null,
    household_id: motherLinks?.household?.household_id ?? fatherLinks?.household?.household_id ?? null,
    mother_place_of_birth: sandboxBirthplace(sandbox.data(), motherLinks?.self?.person_id),
    father_place_of_birth: sandboxBirthplace(sandbox.data(), fatherLinks?.self?.person_id),
    mother_address: motherLinks?.self?.address ?? motherLocal.address,
    mother_address_kh: motherLinks?.self?.address_kh ?? motherLocal.address_kh,
    father_address: fatherLinks?.self?.address ?? linkedSpouse?.address ?? fatherLocal.address,
    father_address_kh: fatherLinks?.self?.address_kh ?? linkedSpouse?.address_kh ?? fatherLocal.address_kh,
  };
});

// Demo mode only: mothers taken from the organizer's sandbox, so the form can be filled with one tap.
// When the sandbox is off or unreachable the page uses its own local demo families instead.
app.get('/api/hospital/demo-mothers', async (req) => {
  await auth.require(req);
  if (!demoMode()) throw new HttpError(404, 'demo mode is off');
  const on = sandbox.active();
  return { ...dataSource(), mothers: on ? demoMothers(sandbox.data(), khDate(Date.now())) : [], linked_families: on ? linkDemos(sandbox.data()) : [] };
});

const phone = z.string().trim().regex(/^\+?[\d ]{6,20}$/, 'phone number: digits only');
const otherText = z.string().trim().min(2).max(60).nullable().default(null);

// The notice of live birth (Inter-Ministerial Prakas 4772, Praka 4 and Annex 1), plus the mother's national ID,
// marriage and acknowledgement questions, which this prototype adds.
const birthBody = z.strictObject({
  submission_id: z.uuid(),
  mother_national_id: nationalId,
  // The nurse types the mother's names and date of birth; they are checked (e-KYC), never copied from the Ministry.
  mother_first_name: namePart.nullable().default(null),
  mother_last_name: namePart.nullable().default(null),
  mother_dob: z.iso.date().nullable().default(null),
  mother_name: name.nullable().default(null), // older clients: one field, "Family Given"
  mother_name_kh: name.nullable().default(null),
  mother_phone: phone.nullable().default(null),
  baby_sex: z.enum(['F', 'M']),
  born_at: z.iso.datetime(),
  weight_grams: z.number().int().min(300).max(7000),
  baby_name: name.nullable(),
  baby_name_kh: name.nullable().default(null),
  father_name: name.nullable(),
  father_name_kh: name.nullable().default(null),
  father_national_id: nationalId.nullable().default(null), // optional; links father in parent portal & finds MOH birth notice
  father_phone: phone.nullable().default(null),
  village_code: z.string().max(40),
  place_of_birth_type: z.enum(['facility', 'home', 'other']).default('facility'),
  place_of_birth_other: otherText,
  place_village_code: z.string().max(40).nullable().default(null),
  birth_type: z.enum(['single', 'twin', 'triplet', 'quadruplet', 'other']).default('single'),
  birth_type_other: otherText,
  attendant_type: z.enum(['surgeon', 'doctor', 'midwife', 'other']).default('midwife'),
  attendant_other: otherText,
  parents_married: z.boolean().nullable().default(null),
  paternity_acknowledged: z.boolean().default(false),
  // Live birth record (Prakas 3068) and parent National ID addresses
  mother_id_address: z.string().trim().max(180).nullable().default(null),
  father_id_address: z.string().trim().max(180).nullable().default(null),
  mother_place_of_birth: z.string().trim().max(100).nullable().default(null),
  father_nationality: z.enum(['khmer', 'undetermined']).nullable().default(null),
  father_dob: z.iso.date().nullable().default(null),
  father_place_of_birth: z.string().trim().max(100).nullable().default(null),
  // The nurse confirmed this is a different baby after the possible-duplicate warning.
  not_duplicate: z.boolean().default(false),
  consent_given: z.literal(true, { error: 'the mother must be informed before sending' }),
});

/** How many babies one delivery of this type can have. */
const BABIES: Record<string, number> = { single: 1, twin: 2, triplet: 3, quadruplet: 4, other: 99 };
const DUPLICATE_WARNING = 'possible duplicate birth: this mother already has a baby recorded within 24 hours of this time';

app.post('/api/hospital/births', async (req) => {
  const session = await auth.require(req);
  const input = birthBody.parse(req.body);
  const motherName = input.mother_last_name && input.mother_first_name ? `${input.mother_last_name} ${input.mother_first_name}` : input.mother_name;
  if (!motherName) throw new HttpError(400, "mother's family name and given name are required");
  if (!geo.village(input.village_code)) throw new HttpError(400, 'unknown village code');
  if (input.place_of_birth_type === 'facility') input.place_village_code = facility(session.scope).village_code;
  else if (!input.place_village_code || !geo.village(input.place_village_code)) throw new HttpError(400, 'choose the village where the birth took place');
  if (input.place_of_birth_type === 'other' && !input.place_of_birth_other) throw new HttpError(400, 'describe the place of birth');
  if (input.attendant_type === 'other' && !input.attendant_other) throw new HttpError(400, 'describe the birth attendant');
  if (input.birth_type === 'other' && !input.birth_type_other) throw new HttpError(400, 'describe the type of birth');
  if (input.paternity_acknowledged && (!input.father_name || input.parents_married !== false)) {
    throw new HttpError(400, "an acknowledgement needs the father's name and parents who are not married");
  }
  const age = Date.now() - new Date(input.born_at).getTime();
  if (age < -5 * 60_000 || age > 60 * 86_400_000) throw new HttpError(400, 'birth time must be within the last 60 days and not in the future');
  if (input.father_dob && (input.father_dob >= input.born_at.slice(0, 10) || input.father_dob < '1900-01-01')) {
    throw new HttpError(400, "the father's date of birth must be before the child's");
  }

  // Double-click protection uses the form's own id, never "same mother, same time" — twins are two births.
  const existing = await db.query('SELECT birth_event_id, created_by FROM births WHERE submission_id=$1', [input.submission_id]);
  if (existing.rows[0] && existing.rows[0].created_by !== session.subject) throw new HttpError(409, 'this form was already used');
  const id: string = existing.rows[0]?.birth_event_id ?? randomUUID();
  const userId = `hospital:${session.subject}`;

  // Duplicate check, aware of multiple births: the same mother within 24 hours is expected for twins (2), triplets (3)
  // or quadruplets (4) of the same type, and a likely duplicate otherwise. The nurse can still confirm a different baby.
  if (!existing.rows[0] && !input.not_duplicate) {
    const near = await db.query(
      "SELECT birth_type FROM births WHERE mother_national_id=$1 AND abs(extract(epoch FROM born_at - $2::timestamptz)) < 86400",
      [input.mother_national_id, input.born_at],
    );
    const n = near.rows.length;
    if (n && (n >= BABIES[input.birth_type] || near.rows.some((r) => (r.birth_type ?? 'single') !== input.birth_type))) {
      throw new HttpError(409, DUPLICATE_WARNING);
    }
  }

  if (!existing.rows[0]) {
    // Never trust the browser's tick: run the e-KYC check again here. Without names and a birth date it cannot pass.
    let verified = false;
    if (input.mother_first_name && input.mother_last_name && input.mother_dob) {
      const check = await call('national-id/identity/check', {
        national_id: input.mother_national_id, first_name: input.mother_first_name, last_name: input.mother_last_name,
        dob: input.mother_dob, birth_event_id: id,
      }, { purpose: 'CIVIL_REGISTRATION', userId });
      verified = check.ok && check.data.matched === true;
    }
    const match = noticeFor(input.mother_national_id, input.father_national_id);
    const linked = match?.kind === 'link' ? match : null;
    await insertRows(db, 'births', [{
      birth_event_id: id, submission_id: input.submission_id, baby_ref: newBabyRef(id), facility_code: session.scope, created_by: session.subject,
      baby_name: input.baby_name, baby_name_kh: input.baby_name_kh, baby_sex: input.baby_sex, born_at: input.born_at, weight_grams: input.weight_grams,
      mother_national_id: input.mother_national_id, mother_name: motherName, mother_name_kh: input.mother_name_kh,
      mother_dob: verified ? input.mother_dob : null, mother_id_verified: verified,
      father_name: input.father_name, father_name_kh: input.father_name ? input.father_name_kh : null,
      village_code: input.village_code, consent_given: input.consent_given,
      tracking_number: newTrackingNumber(id, input.born_at), facility_type: facility(session.scope).type,
      place_of_birth_type: input.place_of_birth_type, place_of_birth_other: input.place_of_birth_other, place_village_code: input.place_village_code,
      birth_type: input.birth_type, birth_type_other: input.birth_type_other, attendant_type: input.attendant_type, attendant_other: input.attendant_other,
      mother_phone: input.mother_phone, father_phone: input.father_name ? input.father_phone : null,
      parents_married: input.parents_married, paternity_acknowledged: input.paternity_acknowledged,
      father_national_id: input.father_name ? input.father_national_id : null,
      sandbox_mother_id: sandboxPerson(input.mother_national_id),
      sandbox_child_id: linked?.child_id ?? null, sandbox_birth_notice_id: linked?.notice_id ?? null,
      mother_place_of_birth: input.mother_place_of_birth || null,
      mother_id_address: input.mother_id_address || null,
      father_id_address: input.father_name ? input.father_id_address || null : null,
      father_nationality: input.father_name ? input.father_nationality : null,
      father_dob: input.father_name ? input.father_dob : null,
      father_place_of_birth: input.father_name ? input.father_place_of_birth || null : null,
    }]);
  }
  const { rows } = await db.query('SELECT * FROM births WHERE birth_event_id=$1', [id]);
  await Promise.all(AGENCIES.map((agency) => deliver(rows[0], agency, userId)));
  return {
    id,
    baby_ref: rows[0].baby_ref,
    tracking_number: rows[0].tracking_number,
    mother_id_verified: rows[0].mother_id_verified,
    linked: rows[0].sandbox_birth_notice_id ? { notice_id: rows[0].sandbox_birth_notice_id, child_id: rows[0].sandbox_child_id } : null,
    deliveries: (await deliveriesFor([id]))(id),
    fields_sent: fieldsSent(rows[0]),
  };
});

app.get('/api/hospital/births', async (req) => {
  const session = await auth.require(req);
  const { rows } = await db.query(
    `SELECT * FROM births WHERE facility_code=$1 AND created_by=$2
       AND (created_at AT TIME ZONE 'Asia/Phnom_Penh')::date = (now() AT TIME ZONE 'Asia/Phnom_Penh')::date
     ORDER BY created_at DESC LIMIT 100`,
    [session.scope, session.subject],
  );
  await recordAccess(db, rows.map((r) => r.birth_event_id), { action: 'Saw it in the list of births sent', actor: 'Hospital nurse', purpose: 'CIVIL_REGISTRATION' });
  const status = await deliveriesFor(rows.map((r) => r.birth_event_id));
  return {
    items: rows.map((r) => ({
      id: r.birth_event_id, baby_ref: r.baby_ref, tracking_number: r.tracking_number,
      baby_name: r.baby_name, baby_name_kh: r.baby_name_kh ?? null, baby_sex: r.baby_sex, born_at: r.born_at,
      mother_name: r.mother_name, mother_name_kh: r.mother_name_kh ?? null,
      mother_id_masked: maskId(r.mother_national_id), mother_id_verified: r.mother_id_verified,
      created_at: r.created_at, deliveries: status(r.birth_event_id),
    })),
  };
});

app.post('/api/hospital/births/:id/retry', async (req) => {
  const session = await auth.require(req);
  const birth = await ownBirth(session, uuidParam.parse(req.params).id);
  const status = (await deliveriesFor([birth.birth_event_id]))(birth.birth_event_id);
  await Promise.all(status.filter((d) => d.status !== 'delivered').map((d) => deliver(birth, d.agency, `hospital:${session.subject}`)));
  return { deliveries: (await deliveriesFor([birth.birth_event_id]))(birth.birth_event_id) };
});

const expose = provider(app, member);
exposeAccessLog(expose, db);
sandboxStatusRoute(app, member, sandbox);
resettable(app, member, async () => {
  await db.query('TRUNCATE births, deliveries, access_log');
  await seed();
});

await start(app, NAME);
