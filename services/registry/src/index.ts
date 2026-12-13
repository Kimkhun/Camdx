import { z } from 'zod';
import { eventEnvelope, sameBirth } from '../../../shared/src/event.ts';
import { AUTH_SCHEMA, seedAccounts } from '../../../shared/src/auth.ts';
import { loadPrivateKey } from '../../../shared/src/crypto.ts';
import { connectDb, insertRows } from '../../../shared/src/db.ts';
import { loadGeo } from '../../../shared/src/geo.ts';
import { HttpError, createApp, env, start } from '../../../shared/src/http.ts';
import { ACCESS_SCHEMA, exchangeClient, loadMember, provider, recordAccess, resettable, sandboxStatusRoute } from '../../../shared/src/member.ts';
import { encodeCertificate } from '../../../shared/src/qr.ts';
import { checklist, childNationality, defaultPaternity, registrationType, workStatus } from '../../../shared/src/legal.ts';
import { buildSeed, khDate } from '../../../shared/src/seed.ts';
import { newUic, recordFacts, registryRoutes } from './routes.ts';
import { NATIONAL_ID_PATTERN } from '../../../shared/src/sandbox/mapping.ts';
import { sandboxFromEnv } from '../../../shared/src/sandbox/cache.ts';

const NAME = 'registry';
const db = await connectDb(NAME, `
  ${AUTH_SCHEMA}
  CREATE SEQUENCE IF NOT EXISTS certificate_seq START 100;
  CREATE TABLE IF NOT EXISTS registrations (
    birth_event_id UUID PRIMARY KEY, baby_ref TEXT NOT NULL, baby_name TEXT, baby_sex TEXT NOT NULL, born_at TIMESTAMPTZ NOT NULL,
    weight_grams INT NOT NULL, mother_national_id TEXT NOT NULL, mother_name TEXT NOT NULL, mother_dob DATE,
    mother_id_verified BOOLEAN NOT NULL, mother_address TEXT NOT NULL, father_name TEXT, village_code TEXT NOT NULL,
    commune_code TEXT NOT NULL, facility_code TEXT NOT NULL, facility_name TEXT NOT NULL, consent_given BOOLEAN NOT NULL,
    status TEXT NOT NULL, status_reason TEXT, certificate_number TEXT UNIQUE, qr_payload TEXT, registered_at TIMESTAMPTZ,
    registered_by TEXT, revoked_at TIMESTAMPTZ, revoke_reason TEXT, nsaf_notified BOOLEAN,
    received_at TIMESTAMPTZ NOT NULL DEFAULT now());
  CREATE INDEX IF NOT EXISTS registrations_commune ON registrations (commune_code);
  CREATE TABLE IF NOT EXISTS certificate_history (
    certificate_number TEXT PRIMARY KEY, birth_event_id UUID NOT NULL, issued_at TIMESTAMPTZ, revoked_at TIMESTAMPTZ,
    revoke_reason TEXT, correction_reason TEXT NOT NULL, replaced_at TIMESTAMPTZ NOT NULL DEFAULT now());
  CREATE TABLE IF NOT EXISTS marriage_certificates (mother_national_id TEXT PRIMARY KEY);
  -- Digital residence / family record book entries (mock). A family with a paper-only book is not here.
  CREATE TABLE IF NOT EXISTS residence_records (mother_national_id TEXT PRIMARY KEY);
  -- Photos a parent uploads for a document category marked missing. The registrar accepts or rejects each one.
  CREATE TABLE IF NOT EXISTS document_uploads (
    upload_id UUID PRIMARY KEY, birth_event_id UUID NOT NULL, category TEXT NOT NULL, document_type TEXT NOT NULL,
    mime TEXT NOT NULL, data BYTEA NOT NULL, status TEXT NOT NULL DEFAULT 'pending', uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    reviewed_at TIMESTAMPTZ, reviewed_by TEXT);
  -- Notice of live birth fields (Prakas 4772, Praka 4) and the registrar's decisions. ALTER for old volumes.
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS tracking_number TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS facility_type TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS place_of_birth_type TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS place_of_birth_other TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS place_village_code TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS birth_type TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS birth_type_other TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS attendant_type TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS attendant_other TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS mother_phone TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS father_phone TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS parents_married BOOLEAN;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS paternity_acknowledged BOOLEAN NOT NULL DEFAULT false;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS paternity_basis TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS registration_type TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS late_reason TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS witness_name TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS ex_officio BOOLEAN NOT NULL DEFAULT true;
  -- Live birth record fields (Prakas 3068, Praka 6) and the UIC step (Praka 27(2)-(3)).
  -- Weight is on the hospital's notice only: the registry does not need it, so it no longer receives it.
  ALTER TABLE registrations ALTER COLUMN weight_grams DROP NOT NULL;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS child_nationality TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS mother_nationality TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS father_nationality TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS father_dob DATE;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS mother_place_of_birth TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS father_place_of_birth TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS uic TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS uic_requested_at TIMESTAMPTZ;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS uic_received_at TIMESTAMPTZ;
  -- CamDX sandbox ids, next to ours: the MOH birth notice and child this birth was linked to (feature C).
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS sandbox_birth_notice_id TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS sandbox_child_id TEXT;
  -- Khmer names and father national ID for dual-parent portal access & official document rendering.
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS mother_name_kh TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS father_name_kh TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS baby_name_kh TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS father_national_id TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS mother_id_address TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS father_id_address TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS parent_confirmed_at TIMESTAMPTZ;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS parent_confirmed_by TEXT;
  ALTER TABLE registrations ADD COLUMN IF NOT EXISTS parent_confirmation_hash TEXT;
  UPDATE registrations SET status='registered', status_reason=NULL
    WHERE status <> 'registered' AND certificate_number IS NOT NULL AND qr_payload IS NOT NULL AND registered_at IS NOT NULL;
  -- Praka 23 has two kinds of acknowledgement; the old single value was the one made before the registrar.
  UPDATE registrations SET paternity_basis='acknowledged_before_registrar_with_mother_consent' WHERE paternity_basis='acknowledgement';
  DROP TABLE IF EXISTS deaths;
  CREATE TABLE IF NOT EXISTS parent_challenges (
    challenge_id UUID PRIMARY KEY, national_id TEXT NOT NULL, full_name TEXT NOT NULL, otp_hash TEXT NOT NULL,
    attempts INT NOT NULL DEFAULT 0, expires_at TIMESTAMPTZ NOT NULL);
  CREATE TABLE IF NOT EXISTS camdigikey_challenges (
    challenge_id UUID PRIMARY KEY, expires_at TIMESTAMPTZ NOT NULL);
  ${ACCESS_SCHEMA}
`);
const geo = loadGeo(env('DATA_DIR'), NAME);
const member = loadMember(NAME);
const certificateKey = loadPrivateKey(env('CERTIFICATE_KEY_FILE'));
const certificatePublicKey = member.publicKeys.get('registry-certificate')!;
const RECEIVED = { action: 'Received the birth for registration', actor: 'Civil Registry (MoI)' };

const address = (villageCode: string) => {
  const v = geo.village(villageCode)!;
  return `${v.village_name}, ${v.commune_name}, ${v.district_name}, ${v.province_name}`;
};

async function seed() {
  const { families, births } = buildSeed(geo);
  await insertRows(db, 'marriage_certificates', families.filter((f) => f.married).map((f) => ({ mother_national_id: f.national_id })));
  await insertRows(db, 'residence_records', families.filter((f) => f.residence === 'digital').map((f) => ({ mother_national_id: f.national_id })));
  await db.query("SELECT setval('certificate_seq', 100, false)");
  let number = 1;
  for (const b of births) {
    const f = b.family;
    const registered = b.state === 'registered';
    const certificate = registered ? `DEMO-BC-${khDate(b.registered_at!).slice(0, 4)}-${String(number++).padStart(5, '0')}` : null;
    const facts = {
      facility_notice: true, mother_id_verified: f.id_valid, father_name: f.father_name, marriage_record: f.married,
      paternity_acknowledged: f.acknowledged, residence_record: f.residence === 'digital', paternity_basis: null, uploads: [],
    };
    const paternity = registered ? defaultPaternity(facts) : null;
    const state = registered ? { status: 'registered', reason: null } : workStatus(b.baby_name, checklist(facts, registrationType(b.born_at)));
    // Praka 28: parents' nationality from their documents (a checked Khmer ID card), the child's from the parents'.
    const motherNationality = f.id_valid ? 'khmer' : null;
    const fatherNationality = registered && paternity !== 'not_recorded' && f.father_name ? 'khmer' : null;
    const uicAt = registered ? new Date(new Date(b.registered_at!).getTime() - 90_000) : null;
    await insertRows(db, 'registrations', [{
      birth_event_id: b.birth_event_id, baby_ref: b.baby_ref, baby_name: b.baby_name, baby_name_kh: b.baby_name_kh, baby_sex: b.baby_sex, born_at: b.born_at,
      weight_grams: null, mother_national_id: f.national_id, mother_name: f.mother_name, mother_name_kh: f.mother_name_kh,
      mother_dob: f.id_valid ? f.mother_dob : null,
      mother_id_verified: f.id_valid, mother_address: address(f.village.village_code),
      mother_id_address: `${address(f.village.village_code)}, Cambodia`,
      father_name: paternity === 'not_recorded' ? null : f.father_name,
      father_name_kh: paternity === 'not_recorded' ? null : f.father_name_kh,
      father_national_id: paternity === 'not_recorded' ? null : f.father_national_id,
      father_id_address: paternity === 'not_recorded' || !f.father_national_id ? null : `${address(f.village.village_code)}, Cambodia`,
      village_code: f.village.village_code, commune_code: f.village.commune_code, facility_code: b.facility.code, facility_name: b.facility.name,
      consent_given: true, status: state.status, status_reason: state.reason, certificate_number: certificate,
      qr_payload: certificate ? encodeCertificate({ no: certificate, name: b.baby_name!, ...(b.baby_name_kh ? { name_kh: b.baby_name_kh } : {}), dob: b.dob, commune: f.village.commune_code, issued: khDate(b.registered_at!) }, certificateKey) : null,
      registered_at: b.registered_at, registered_by: registered ? 'seed' : null, nsaf_notified: registered ? true : null, received_at: b.recorded_at,
      tracking_number: b.tracking_number, facility_type: b.facility.type, place_of_birth_type: b.place_of_birth_type,
      place_village_code: b.place_village_code, birth_type: b.birth_type, attendant_type: b.attendant_type,
      mother_phone: f.mother_phone, father_phone: f.father_phone, parents_married: f.marriage !== 'none',
      paternity_acknowledged: f.acknowledged, paternity_basis: paternity,
      registration_type: registered ? registrationType(b.born_at, b.registered_at!) : null,
      late_reason: registered && registrationType(b.born_at, b.registered_at!) !== 'on_time' ? 'Family lives far from the commune office' : null,
      ex_officio: true,
      mother_nationality: registered ? motherNationality ?? 'undetermined' : null,
      father_nationality: fatherNationality,
      child_nationality: registered ? childNationality(motherNationality, fatherNationality) : null,
      uic: registered ? newUic(b.birth_event_id) : null,
      uic_requested_at: uicAt,
      uic_received_at: uicAt && new Date(uicAt.getTime() + 60_000),
    }]);
    await db.query('INSERT INTO access_log (birth_event_id, action, actor, purpose, accessed_at) VALUES ($1,$2,$3,$4,$5)',
      [b.birth_event_id, RECEIVED.action, RECEIVED.actor, 'CIVIL_REGISTRATION', b.recorded_at]);
  }
}
if ((await db.query('SELECT 1 FROM registrations LIMIT 1')).rowCount === 0) await seed();

await seedAccounts(db, geo.demoCommunes.map((villages, i) => ({
  username: `registrar.${'abc'[i]}`,
  display_name: `Registrar ${['Chanthou', 'Bunna', 'Kimsan'][i]}`,
  role: 'registrar',
  scope: villages[0].commune_code,
  scope_label: villages[0].commune_name,
})));

const app = createApp(NAME);
// Organizer sandbox (read-only): the MOI records behind the registrar's document checklist and family links.
const sandbox = sandboxFromEnv(NAME, ['people', 'identityDocuments', 'households', 'residences', 'civilRecords', 'geoAreas', 'birthNotices', 'serviceDefinitions', 'serviceApplications', 'lostReports', 'idpoor', 'familyPackage']);
void sandbox.start();
registryRoutes(app, { db, geo, call: exchangeClient(member), certificateKey, certificatePublicKey, sandbox, memberId: member.id });

// ───────── Services offered to the exchange ─────────
const expose = provider(app, member);
const name = z.string().max(60).nullable();

const text = (max: number) => z.string().max(max).nullable().default(null);

expose(
  'birth-notifications',
  z.strictObject({
    event: eventEnvelope.optional(), // feature F: the EventNotification envelope
    birth_event_id: z.uuid(), baby_ref: z.string().max(20), baby_name: name, baby_name_kh: name.optional().default(null),
    baby_sex: z.enum(['F', 'M']), born_at: z.iso.datetime(),
    mother_national_id: z.string().regex(NATIONAL_ID_PATTERN), mother_name: z.string().max(60), mother_name_kh: name.optional().default(null),
    mother_dob: z.iso.date().nullable(), mother_id_verified: z.boolean(),
    father_name: name, father_name_kh: name.optional().default(null), father_national_id: z.string().regex(NATIONAL_ID_PATTERN).nullable().default(null),
    village_code: z.string().max(40),
    facility_code: z.string().max(40), facility_name: z.string().max(100), consent_given: z.literal(true),
    // Notice of live birth (Prakas 4772, Praka 4)
    tracking_number: text(40), facility_type: text(20), place_of_birth_type: text(20), place_of_birth_other: text(60),
    place_village_code: text(40), birth_type: text(20), birth_type_other: text(60), attendant_type: text(20), attendant_other: text(60),
    mother_phone: text(20), father_phone: text(20),
    parents_married: z.boolean().nullable().default(null), paternity_acknowledged: z.boolean().default(false),
    sandbox_birth_notice_id: text(40), sandbox_child_id: text(40),
    // Live birth record (Prakas 3068) details the family gave at the hospital, so nobody has to go to the commune.
    // All optional; the mother's nationality is not asked: a verified Khmer ID card already shows it.
    mother_id_address: text(180), father_id_address: text(180),
    mother_place_of_birth: text(100), father_nationality: z.enum(['khmer', 'undetermined']).nullable().default(null),
    father_dob: z.iso.date().nullable().default(null), father_place_of_birth: text(100),
  }),
  async (message, ctx) => {
    sameBirth(message);
    // The envelope was checked (and logged by the exchange); the registration stores the birth, not the envelope.
    const { event: _event, ...b } = message;
    const village = geo.village(b.village_code);
    if (!village) throw new HttpError(400, 'unknown village code');
    const record = { ...b, paternity_basis: null };
    const state = workStatus(b.baby_name, checklist(await recordFacts(db, record), registrationType(b.born_at)));
    // The commune code decides which registrar's inbox the record lands in. It arrives as a health facility's notification,
    // so the registrar may register it ex officio (Law Art. 25(6); MoI guidance 2024).
    await insertRows(db, 'registrations', [{ ...b, commune_code: village.commune_code, mother_address: address(b.village_code), status: state.status, status_reason: state.reason, ex_officio: true }]);
    await recordAccess(db, [b.birth_event_id], { ...RECEIVED, purpose: ctx.purpose });
    return { birth_event_id: b.birth_event_id, received: true };
  },
);

expose('registration-status', z.strictObject({ birth_event_id: z.uuid() }), async ({ birth_event_id }, ctx) => {
  const { rows } = await db.query('SELECT status, certificate_number, mother_address, revoked_at FROM registrations WHERE birth_event_id=$1', [birth_event_id]);
  const r = rows[0];
  await recordAccess(db, r ? [birth_event_id] : [], { action: 'Asked whether the birth is registered', actor: member.policy.members[ctx.client].label, purpose: ctx.purpose });
  // The provider hands back what it has; the policy filter below keeps only what the caller may see.
  return {
    birth_event_id,
    registration_status: !r ? 'not_found' : r.revoked_at ? 'revoked' : r.status,
    certificate_number: r?.certificate_number,
    mother_address: r?.mother_address,
  };
});

sandboxStatusRoute(app, member, sandbox);
resettable(app, member, async () => {
  await db.query('TRUNCATE registrations, certificate_history, marriage_certificates, residence_records, document_uploads, parent_challenges, camdigikey_challenges, access_log');
  await seed();
});

await start(app, NAME);
