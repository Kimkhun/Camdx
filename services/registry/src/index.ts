import { z } from 'zod';
import { AUTH_SCHEMA, seedAccounts } from '../../../shared/src/auth.ts';
import { loadPrivateKey } from '../../../shared/src/crypto.ts';
import { connectDb, insertRows } from '../../../shared/src/db.ts';
import { loadGeo } from '../../../shared/src/geo.ts';
import { HttpError, createApp, env, start } from '../../../shared/src/http.ts';
import { ACCESS_SCHEMA, exchangeClient, loadMember, provider, recordAccess, resettable } from '../../../shared/src/member.ts';
import { encodeCertificate } from '../../../shared/src/qr.ts';
import { buildSeed, khDate } from '../../../shared/src/seed.ts';
import { initialStatus, registryRoutes } from './routes.ts';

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
  CREATE TABLE IF NOT EXISTS deaths (
    death_event_id UUID PRIMARY KEY, deceased_national_id TEXT NOT NULL, deceased_name TEXT NOT NULL, died_on DATE NOT NULL,
    commune_code TEXT NOT NULL, facility_name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new', registered_on DATE,
    nsaf_notified BOOLEAN, idpoor_notified BOOLEAN, received_at TIMESTAMPTZ NOT NULL DEFAULT now());
  CREATE TABLE IF NOT EXISTS parent_challenges (
    challenge_id UUID PRIMARY KEY, national_id TEXT NOT NULL, full_name TEXT NOT NULL, otp_hash TEXT NOT NULL,
    attempts INT NOT NULL DEFAULT 0, expires_at TIMESTAMPTZ NOT NULL);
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
  await db.query("SELECT setval('certificate_seq', 100, false)");
  let number = 1;
  for (const b of births) {
    const f = b.family;
    const registered = b.state === 'registered';
    const certificate = registered ? `DEMO-BC-${khDate(b.registered_at!).slice(0, 4)}-${String(number++).padStart(5, '0')}` : null;
    const state = registered ? { status: 'registered', reason: null } : initialStatus({ baby_name: b.baby_name, mother_id_verified: f.id_valid, has_marriage_certificate: f.married });
    await insertRows(db, 'registrations', [{
      birth_event_id: b.birth_event_id, baby_ref: b.baby_ref, baby_name: b.baby_name, baby_sex: b.baby_sex, born_at: b.born_at,
      weight_grams: b.weight_grams, mother_national_id: f.national_id, mother_name: f.mother_name, mother_dob: f.id_valid ? f.mother_dob : null,
      mother_id_verified: f.id_valid, mother_address: address(f.village.village_code), father_name: f.father_name,
      village_code: f.village.village_code, commune_code: f.village.commune_code, facility_code: b.facility.code, facility_name: b.facility.name,
      consent_given: true, status: state.status, status_reason: state.reason, certificate_number: certificate,
      qr_payload: certificate ? encodeCertificate({ no: certificate, name: b.baby_name!, dob: b.dob, commune: f.village.commune_code, issued: khDate(b.registered_at!) }, certificateKey) : null,
      registered_at: b.registered_at, registered_by: registered ? 'seed' : null, nsaf_notified: registered ? true : null, received_at: b.recorded_at,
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
registryRoutes(app, { db, geo, call: exchangeClient(member), certificateKey, certificatePublicKey });

// ───────── Services offered to the exchange ─────────
const expose = provider(app, member);
const name = z.string().max(60).nullable();

expose(
  'birth-notifications',
  z.strictObject({
    birth_event_id: z.uuid(), baby_ref: z.string().max(20), baby_name: name, baby_sex: z.enum(['F', 'M']), born_at: z.iso.datetime(),
    weight_grams: z.number().int(), mother_national_id: z.string().regex(/^\d{9,12}$/), mother_name: z.string().max(60),
    mother_dob: z.iso.date().nullable(), mother_id_verified: z.boolean(), father_name: name, village_code: z.string().max(40),
    facility_code: z.string().max(40), facility_name: z.string().max(100), consent_given: z.literal(true),
  }),
  async (b, ctx) => {
    const village = geo.village(b.village_code);
    if (!village) throw new HttpError(400, 'unknown village code');
    const married = (await db.query('SELECT 1 FROM marriage_certificates WHERE mother_national_id=$1', [b.mother_national_id])).rows.length > 0;
    const state = initialStatus({ baby_name: b.baby_name, mother_id_verified: b.mother_id_verified, has_marriage_certificate: married });
    // The commune code decides which registrar's inbox the record lands in.
    await insertRows(db, 'registrations', [{ ...b, commune_code: village.commune_code, mother_address: address(b.village_code), status: state.status, status_reason: state.reason }]);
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

expose(
  'death-notifications',
  z.strictObject({ death_event_id: z.uuid(), deceased_national_id: z.string().regex(/^\d{9,12}$/), deceased_name: z.string().max(60), died_on: z.iso.date(), village_code: z.string().max(40), facility_name: z.string().max(100) }),
  async ({ village_code, ...d }) => {
    const village = geo.village(village_code);
    if (!village) throw new HttpError(400, 'unknown village code');
    await insertRows(db, 'deaths', [{ ...d, commune_code: village.commune_code }]);
    return { death_event_id: d.death_event_id, received: true };
  },
);

resettable(app, member, async () => {
  await db.query('TRUNCATE registrations, certificate_history, marriage_certificates, deaths, parent_challenges, access_log');
  await seed();
});

await start(app, NAME);
