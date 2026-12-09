// Ministry of Interior identity check (mock). Answers only: valid?, name, date of birth.
import { z } from 'zod';
import { connectDb, insertRows } from '../../../shared/src/db.ts';
import { loadGeo } from '../../../shared/src/geo.ts';
import { createApp, env, start } from '../../../shared/src/http.ts';
import { ACCESS_SCHEMA, exposeAccessLog, loadMember, provider, recordAccess, resettable } from '../../../shared/src/member.ts';
import { buildSeed } from '../../../shared/src/seed.ts';

const NAME = 'national-id';
const db = await connectDb(NAME, `
  CREATE TABLE IF NOT EXISTS citizens (national_id TEXT PRIMARY KEY, full_name TEXT NOT NULL, date_of_birth DATE NOT NULL);
  ${ACCESS_SCHEMA}
`);
const geo = loadGeo(env('DATA_DIR'), NAME);

async function seed() {
  const { families, births } = buildSeed(geo);
  await insertRows(db, 'citizens', families.filter((f) => f.id_valid).map((f) => ({ national_id: f.national_id, full_name: f.mother_name, date_of_birth: f.mother_dob })));
  for (const b of births) {
    await db.query(`INSERT INTO access_log (birth_event_id, action, actor, purpose, accessed_at) VALUES ($1,$2,$3,$4,$5)`,
      [b.birth_event_id, "Checked mother's identity", 'National ID (MoI)', 'CIVIL_REGISTRATION', b.recorded_at]);
  }
}
if ((await db.query('SELECT 1 FROM citizens LIMIT 1')).rowCount === 0) await seed();

const app = createApp(NAME);
const member = loadMember(NAME);
const expose = provider(app, member);

expose(
  'identity/verify',
  z.strictObject({ national_id: z.string().regex(/^\d{9,12}$/), birth_event_id: z.uuid().optional() }),
  async ({ national_id, birth_event_id }, ctx) => {
    const { rows } = await db.query('SELECT full_name, date_of_birth FROM citizens WHERE national_id=$1', [national_id]);
    if (birth_event_id) await recordAccess(db, [birth_event_id], { action: "Checked mother's identity", actor: 'National ID (MoI)', purpose: ctx.purpose });
    return rows[0] ? { valid: true, ...rows[0] } : { valid: false };
  },
);
exposeAccessLog(expose, db);
resettable(app, member, async () => {
  await db.query('TRUNCATE citizens, access_log');
  await seed();
});

await start(app, NAME);
