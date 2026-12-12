// Ministry of Interior identity service (mock), backed by the CamDX sandbox's MOI records when DATA_SOURCE=sandbox.
// Two services:
//   identity/check  — e-KYC information check for the hospital: answers only a score and the fields that differ.
//   identity/verify — parent sign-in for the registry: valid? and the name to greet them with.
// Lookup order: the sandbox (via our document_ref index), then our own seed. The answer says which one matched.
import { z } from 'zod';
import { connectDb, insertRows } from '../../../shared/src/db.ts';
import { loadGeo } from '../../../shared/src/geo.ts';
import { createApp, env, start } from '../../../shared/src/http.ts';
import { maskId, log } from '../../../shared/src/mask.ts';
import { ACCESS_SCHEMA, exposeAccessLog, loadMember, provider, recordAccess, resettable, sandboxStatusRoute } from '../../../shared/src/member.ts';
import { sandboxFromEnv } from '../../../shared/src/sandbox/cache.ts';
import { compareIdentity, splitLocalName } from '../../../shared/src/sandbox/ekyc.ts';
import type { StoredIdentity } from '../../../shared/src/sandbox/ekyc.ts';
import { NATIONAL_ID_PATTERN } from '../../../shared/src/sandbox/mapping.ts';
import { buildSeed } from '../../../shared/src/seed.ts';

const NAME = 'national-id';
const db = await connectDb(NAME, `
  CREATE TABLE IF NOT EXISTS citizens (national_id TEXT PRIMARY KEY, full_name TEXT NOT NULL, date_of_birth DATE NOT NULL);
  -- Card status, as in the sandbox's IdentityDocument (VALID, EXPIRED, LOST). Added after the first release.
  ALTER TABLE citizens ADD COLUMN IF NOT EXISTS document_status TEXT NOT NULL DEFAULT 'VALID';
  -- Every identity check, kept by the service that answers it. The ID is masked; no name or date of birth is stored.
  CREATE TABLE IF NOT EXISTS identity_checks (
    id BIGSERIAL PRIMARY KEY, checked_at TIMESTAMPTZ NOT NULL DEFAULT now(), requester TEXT NOT NULL, user_id TEXT,
    purpose TEXT NOT NULL, national_id_masked TEXT NOT NULL, score NUMERIC NOT NULL, incorrect_fields TEXT[] NOT NULL,
    matched BOOLEAN NOT NULL, document_status TEXT, data_source TEXT NOT NULL, external_person_id TEXT);
  ${ACCESS_SCHEMA}
`);
const geo = loadGeo(env('DATA_DIR'), NAME);
const sandbox = sandboxFromEnv(NAME, ['people', 'identityDocuments']);
void sandbox.start(); // in the background: a slow or dead sandbox must not delay start-up

async function seed() {
  const { families, births } = buildSeed(geo);
  // Every card the Ministry knows about, whatever its status. NONE means the Ministry has no record of the number.
  await insertRows(db, 'citizens', families.filter((f) => f.id_status !== 'NONE').map((f) => ({
    national_id: f.national_id, full_name: f.mother_name, date_of_birth: f.mother_dob, document_status: f.id_status,
  })));
  for (const b of births) {
    await db.query(`INSERT INTO access_log (birth_event_id, action, actor, purpose, accessed_at) VALUES ($1,$2,$3,$4,$5)`,
      [b.birth_event_id, "Checked mother's identity", 'National ID (MoI)', 'CIVIL_REGISTRATION', b.recorded_at]);
  }
}
if ((await db.query('SELECT 1 FROM citizens LIMIT 1')).rowCount === 0) await seed();

type Found = { stored: StoredIdentity; full_name: string; source: 'sandbox' | 'local'; person_id: string | null };

/** Finds the person behind a national ID number. Sandbox first (any document status), then our seed. */
async function lookup(nationalId: string): Promise<Found | null> {
  if (sandbox.active()) {
    const doc = sandbox.nationalIdDocument(nationalId);
    const person = doc && sandbox.personById(doc.person_id);
    if (doc && person) {
      return {
        stored: { first_name: person.first_name_en ?? '', last_name: person.last_name_en ?? '', dob: person.dob, document_status: doc.status },
        full_name: person.full_name, source: 'sandbox', person_id: person.id,
      };
    }
  }
  const { rows } = await db.query("SELECT full_name, document_status, to_char(date_of_birth, 'YYYY-MM-DD') AS dob FROM citizens WHERE national_id=$1", [nationalId]);
  if (!rows[0]) return null;
  return { stored: { ...splitLocalName(rows[0].full_name), dob: rows[0].dob, document_status: rows[0].document_status }, full_name: rows[0].full_name, source: 'local', person_id: null };
}

const app = createApp(NAME);
const member = loadMember(NAME);
const expose = provider(app, member);
const nationalId = z.string().trim().toUpperCase().regex(NATIONAL_ID_PATTERN);
const namePart = z.string().trim().min(1).max(40);

expose(
  'identity/check',
  z.strictObject({ national_id: nationalId, first_name: namePart, last_name: namePart, dob: z.iso.date(), birth_event_id: z.uuid().optional() }),
  async ({ national_id, first_name, last_name, dob, birth_event_id }, ctx) => {
    const found = await lookup(national_id);
    const result = compareIdentity(found?.stored ?? null, { first_name, last_name, dob });
    const data_source = found?.source ?? (sandbox.active() ? 'sandbox' : 'local');
    await insertRows(db, 'identity_checks', [{
      requester: ctx.client, user_id: ctx.userId || null, purpose: ctx.purpose, national_id_masked: maskId(national_id),
      score: result.score, incorrect_fields: result.incorrect_fields, matched: result.matched,
      document_status: result.document_status, data_source, external_person_id: found?.person_id ?? null,
    }]);
    log(NAME, `identity check by ${ctx.userId || ctx.client}: ${maskId(national_id)} score ${result.score}${result.incorrect_fields.length ? ` wrong: ${result.incorrect_fields.join(',')}` : ''} doc ${result.document_status ?? 'none'} (${data_source})`);
    if (birth_event_id) await recordAccess(db, [birth_event_id], { action: "Checked mother's identity", actor: 'National ID (MoI)', purpose: ctx.purpose });
    // Only the IdentityVerification shape, plus whether it passed, the card status and where the record came from.
    return { ...result, data_source };
  },
);

expose(
  'identity/verify',
  z.strictObject({ national_id: nationalId, birth_event_id: z.uuid().optional() }),
  async ({ national_id, birth_event_id }, ctx) => {
    const found = await lookup(national_id);
    if (birth_event_id) await recordAccess(db, [birth_event_id], { action: "Checked mother's identity", actor: 'National ID (MoI)', purpose: ctx.purpose });
    const valid = !!found && found.stored.document_status === 'VALID';
    return valid ? { valid, full_name: found.full_name } : { valid: false };
  },
);
exposeAccessLog(expose, db);
sandboxStatusRoute(app, member, sandbox);
resettable(app, member, async () => {
  await db.query('TRUNCATE citizens, access_log, identity_checks');
  await seed();
});

await start(app, NAME);
