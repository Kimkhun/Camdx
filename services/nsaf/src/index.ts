// NSAF Family Package (mock). Learns only that an eligible baby's birth was REGISTERED, from the civil registry.
// It never hears from the hospital. It never stores the mother's full ID, the IDPoor category, or anything medical.
// The full ID arrives with the registry's message only so NSAF can ask IDPoor; after that check NSAF keeps a masked ID
// (for staff to read) and a salted hash (to match the same mother again), never the number itself.
// Feature E: eligible = the household is IDPoor (asked of IDPoor through the exchange) OR the household is already in
// the Family Package (the sandbox's FAMILY_PACKAGE coverage, read here at the moment of the check). Either way NSAF
// keeps only yes/no: no household id, no IDPoor level, no programme record.
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { eventEnvelope, sameBirth } from '../../../shared/src/event.ts';
import { AUTH_SCHEMA, seedAccounts, staffAuth } from '../../../shared/src/auth.ts';
import { connectDb, insertRows } from '../../../shared/src/db.ts';
import { loadGeo } from '../../../shared/src/geo.ts';
import { HttpError, createApp, demoMode, env, start, uuidParam } from '../../../shared/src/http.ts';
import { ACCESS_SCHEMA, exchangeClient, exposeAccessLog, gatewayOnly, loadMember, provider, recordAccess, resettable, sandboxStatusRoute } from '../../../shared/src/member.ts';
import { keyedHash } from '../../../shared/src/crypto.ts';
import { maskId } from '../../../shared/src/mask.ts';
import { signedHeaders } from '../../../shared/src/signature.ts';
import { xroadServiceId } from '../../../shared/src/policy.ts';
import { buildSeed, khDate } from '../../../shared/src/seed.ts';
import { NATIONAL_ID_PATTERN } from '../../../shared/src/sandbox/mapping.ts';
import { sandboxFromEnv } from '../../../shared/src/sandbox/cache.ts';
import { householdCoverage } from '../../../shared/src/sandbox/eligibility.ts';

const NAME = 'nsaf';
const PURPOSE = 'FAMILY_PACKAGE_ELIGIBILITY';
const db = await connectDb(NAME, `
  ${AUTH_SCHEMA}
  CREATE TABLE IF NOT EXISTS cases (
    birth_event_id UUID PRIMARY KEY, eligible BOOLEAN, baby_ref TEXT, date_of_birth DATE, commune_code TEXT,
    mother_id_masked TEXT, registered_on DATE, paid_at TIMESTAMPTZ, stopped_on DATE,
    received_at TIMESTAMPTZ NOT NULL DEFAULT now());
  ALTER TABLE cases ADD COLUMN IF NOT EXISTS mother_id_hash TEXT;
  -- Where the yes/no came from: 'sandbox' (CamDX sandbox coverage) or 'local' (our own mock). Never the reason.
  ALTER TABLE cases ADD COLUMN IF NOT EXISTS data_source TEXT;
  ${ACCESS_SCHEMA}
`);
const geo = loadGeo(env('DATA_DIR'), NAME);
const member = loadMember(NAME);
const call = exchangeClient(member);
// The salt is secret to this deployment: NSAF_ID_SALT if set, otherwise derived from NSAF's own private key.
const salt = process.env.NSAF_ID_SALT || createHash('sha256').update(member.privateKey.export({ format: 'der', type: 'pkcs8' })).digest('hex');
const idHash = (nationalId: string) => keyedHash(salt, nationalId);
const RECEIVED = { action: 'Checked Family Package eligibility', actor: 'NSAF' };
const sandbox = sandboxFromEnv(NAME, ['identityDocuments', 'households', 'familyPackage']);
void sandbox.start();

/** Is the mother's household already in the Family Package (sandbox FAMILY_PACKAGE coverage)? null: not in the sandbox. */
function inFamilyPackage(nationalId: string): boolean | null {
  if (!sandbox.active()) return null;
  const doc = sandbox.nationalIdDocument(nationalId);
  if (!doc) return null;
  return householdCoverage(sandbox.data(), doc.person_id, sandbox.data().familyPackage, khDate(Date.now())) === 'eligible';
}

async function seed() {
  // Only registered births reach NSAF. For babies who are not eligible we keep nothing but the event id and "no".
  const births = buildSeed(geo).births.filter((b) => b.registered_at);
  await insertRows(db, 'cases', births.map((b) => {
    const eligible = b.family.idpoor !== 'none';
    return {
      birth_event_id: b.birth_event_id,
      eligible,
      baby_ref: eligible ? b.baby_ref : null,
      date_of_birth: eligible ? b.dob : null,
      commune_code: eligible ? b.family.village.commune_code : null,
      mother_id_masked: eligible ? maskId(b.family.national_id) : null,
      mother_id_hash: eligible ? idHash(b.family.national_id) : null,
      registered_on: b.registered_at ? khDate(b.registered_at) : null,
      paid_at: b.paid ? b.registered_at : null,
      received_at: b.recorded_at,
    };
  }));
  for (const b of births) {
    await db.query(`INSERT INTO access_log (birth_event_id, action, actor, purpose, accessed_at) VALUES ($1,$2,$3,$4,$5)`,
      [b.birth_event_id, RECEIVED.action, RECEIVED.actor, PURPOSE, b.recorded_at]);
  }
}
if ((await db.query('SELECT 1 FROM cases LIMIT 1')).rowCount === 0) await seed();
await seedAccounts(db, [{ username: 'officer.nsaf', display_name: 'NSAF Officer Sreymao', role: 'nsaf', scope: 'national', scope_label: 'National queue' }]);

type Case = { eligible: boolean | null; registered_on: string | null; paid_at: Date | null; stopped_on: string | null };

function paymentStatus(c: Case): string {
  if (c.stopped_on) return 'stopped';
  if (c.paid_at) return 'paid';
  if (!c.eligible) return 'not_eligible';
  return c.registered_on ? 'ready_for_payment' : 'flagged';
}

const app = createApp(NAME);
const auth = staffAuth(app, db, { prefix: '/api/nsaf', role: 'nsaf', kind: 'nsaf' });

app.get('/api/nsaf/cases', async (req) => {
  await auth.require(req);
  const { rows } = await db.query('SELECT * FROM cases WHERE eligible ORDER BY received_at DESC LIMIT 200');
  const other = await db.query('SELECT count(*)::int AS n FROM cases WHERE eligible = false');
  await recordAccess(db, rows.map((r) => r.birth_event_id), { action: 'Viewed in benefits queue', actor: 'NSAF benefits officer', purpose: PURPOSE });
  const s = sandbox.status();
  return {
    data_source: s.data_source, offline: s.requested && s.data_source === 'local',
    not_eligible_count: other.rows[0].n,
    items: rows.map((r) => ({
      id: r.birth_event_id,
      baby_ref: r.baby_ref,
      date_of_birth: r.date_of_birth,
      commune_code: r.commune_code,
      commune_name: geo.communeName(r.commune_code),
      commune_name_km: geo.communeName(r.commune_code, 'km'),
      mother_id_masked: r.mother_id_masked,
      eligible: true,
      data_source: r.data_source ?? 'local',
      registration: r.registered_on ? 'registered' : 'awaiting',
      payment_status: paymentStatus(r),
    })),
  };
});

app.post('/api/nsaf/cases/:id/pay', async (req) => {
  const session = await auth.require(req);
  const { id } = uuidParam.parse(req.params);
  const { rows } = await db.query('SELECT * FROM cases WHERE birth_event_id=$1', [id]);
  if (!rows[0]) throw new HttpError(404, 'no such case');
  if (paymentStatus(rows[0]) !== 'ready_for_payment') throw new HttpError(409, 'payment waits for civil registration');
  // Double-check with the owner of the fact before paying.
  const check = await call('registry/registration-status', { birth_event_id: id }, { purpose: PURPOSE, userId: `nsaf:${session.subject}` });
  if (!check.ok) throw new HttpError(502, `could not confirm with the civil registry: ${check.error}`);
  if (check.data.registration_status !== 'registered') throw new HttpError(409, 'the civil registry does not show this birth as registered');
  await db.query('UPDATE cases SET paid_at=now() WHERE birth_event_id=$1', [id]);
  return { ok: true };
});

const expose = provider(app, member);

// Step by step: NSAF hears about a baby only AFTER the commune has registered the birth (never from the hospital).
// The registry sends the registered birth; NSAF then asks IDPoor (the owner of the fact) whether the household is poor.
// The full ID arrives only so NSAF can ask; NSAF keeps a masked ID and a salted hash, never the number.
expose(
  'registration-confirmed',
  z.strictObject({
    event: eventEnvelope.optional(), birth_event_id: z.uuid(), registered_on: z.iso.date(),
    baby_ref: z.string().max(20), date_of_birth: z.iso.date(), commune_code: z.string().max(40), mother_national_id: z.string().regex(NATIONAL_ID_PATTERN),
  }),
  async (b, ctx) => {
    sameBirth(b);
    const existing = await db.query('SELECT eligible FROM cases WHERE birth_event_id=$1', [b.birth_event_id]);
    if (existing.rows[0]?.eligible == null) {
      const check = await call('idpoor/households/check', { national_id: b.mother_national_id, birth_event_id: b.birth_event_id }, { purpose: PURPOSE });
      if (!check.ok) throw new HttpError(502, 'IDPoor check unavailable, please send again');
      const familyPackage = inFamilyPackage(b.mother_national_id);
      const eligible = check.data.status === 'poor' || check.data.status === 'vulnerable' || familyPackage === true;
      const source = check.data.data_source === 'sandbox' || familyPackage !== null ? 'sandbox' : 'local';
      await db.query(
        `INSERT INTO cases (birth_event_id, eligible, baby_ref, date_of_birth, commune_code, mother_id_masked, mother_id_hash, data_source, registered_on)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (birth_event_id) DO UPDATE SET eligible=$2, baby_ref=$3, date_of_birth=$4, commune_code=$5, mother_id_masked=$6, mother_id_hash=$7, data_source=$8, registered_on=$9`,
        [b.birth_event_id, eligible, ...(eligible ? [b.baby_ref, b.date_of_birth, b.commune_code, maskId(b.mother_national_id), idHash(b.mother_national_id)] : [null, null, null, null, null]), source, b.registered_on],
      );
      // From here on the full ID is not kept anywhere: not in the table, not in the log (log() redacts ID numbers).
    } else {
      await db.query('UPDATE cases SET registered_on=$2 WHERE birth_event_id=$1', [b.birth_event_id, b.registered_on]);
    }
    await recordAccess(db, [b.birth_event_id], { action: 'Told the birth is registered', actor: 'NSAF', purpose: ctx.purpose });
    await recordAccess(db, [b.birth_event_id], { ...RECEIVED, purpose: ctx.purpose });
    return { birth_event_id: b.birth_event_id, received: true };
  },
);

expose('family-package/status', z.strictObject({ birth_event_id: z.uuid() }), async ({ birth_event_id }) => {
  const { rows } = await db.query('SELECT * FROM cases WHERE birth_event_id=$1', [birth_event_id]);
  const c = rows[0];
  if (!c || c.eligible === null) return { eligibility: 'unknown', payment_status: 'unknown' };
  return { eligibility: c.eligible ? 'eligible' : 'not_eligible', payment_status: paymentStatus(c) };
});

expose('death-registered', z.strictObject({ birth_event_ids: z.array(z.uuid()).max(50), registered_on: z.iso.date() }), async (input) => {
  const { rowCount } = await db.query('UPDATE cases SET stopped_on=$2 WHERE birth_event_id = ANY($1::uuid[]) AND eligible AND stopped_on IS NULL', [input.birth_event_ids, input.registered_on]);
  return { received: true, stopped: rowCount ?? 0 };
});

exposeAccessLog(expose, db);
sandboxStatusRoute(app, member, sandbox);
resettable(app, member, async () => {
  await db.query('TRUNCATE cases, access_log');
  await seed();
});

// ---- Demo only: NSAF's own system tries things it is not allowed to do, signed with its real key. ----
const verifyGateway = gatewayOnly(app, member);
app.post('/internal/demo/attempt', async (req) => {
  verifyGateway('/internal/demo/attempt', req.headers, req.rawBody);
  if (!demoMode()) throw new HttpError(403, 'demo mode is off');
  const { scenario } = z.strictObject({ scenario: z.enum(['mother_address', 'full_record', 'wrong_purpose', 'replay', 'forged']) }).parse(req.body);
  const id = (await db.query('SELECT birth_event_id FROM cases WHERE eligible LIMIT 1')).rows[0].birth_event_id;
  const payload = { birth_event_id: id };

  if (scenario === 'mother_address') {
    return call('registry/registration-status', payload, { purpose: PURPOSE, requestedFields: ['mother_address'] });
  }
  if (scenario === 'full_record') return call('registry/birth-notifications', payload, { purpose: PURPOSE });
  if (scenario === 'wrong_purpose') return call('registry/registration-status', payload, { purpose: 'CIVIL_REGISTRATION' });

  const path = `/r1/${xroadServiceId(member.policy, 'registry/registration-status')}`;
  const body = JSON.stringify(payload);
  const headers = signedHeaders(member.privateKey, { path, client: member.id, purpose: PURPOSE, body });
  const send = async (sentBody: string) => {
    const res = await fetch(env('GATEWAY_URL') + path, { method: 'POST', headers, body: sentBody, signal: AbortSignal.timeout(8000) });
    const data: any = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data, error: data.message };
  };
  if (scenario === 'forged') return send(JSON.stringify({ birth_event_id: '00000000-0000-4000-8000-000000000000' })); // body changed after signing
  await send(body); // the genuine request...
  return send(body); // ...captured and sent again
});

await start(app, NAME);
