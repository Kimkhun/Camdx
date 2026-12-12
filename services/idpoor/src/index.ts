// Ministry of Planning IDPoor (mock). The only thing that ever leaves: poor / vulnerable / none.
import { z } from 'zod';
import { connectDb, insertRows } from '../../../shared/src/db.ts';
import { loadGeo } from '../../../shared/src/geo.ts';
import { createApp, env, start } from '../../../shared/src/http.ts';
import { ACCESS_SCHEMA, exposeAccessLog, loadMember, provider, recordAccess, resettable } from '../../../shared/src/member.ts';
import { buildSeed } from '../../../shared/src/seed.ts';
import { NATIONAL_ID_PATTERN } from '../../../shared/src/sandbox/mapping.ts';

const NAME = 'idpoor';
const db = await connectDb(NAME, `
  CREATE TABLE IF NOT EXISTS households (
    national_id TEXT PRIMARY KEY, status TEXT NOT NULL CHECK (status IN ('poor','vulnerable','none')),
    deceased_on DATE);
  ${ACCESS_SCHEMA}
`);
const geo = loadGeo(env('DATA_DIR'), NAME);
const CHECKED = { action: 'Checked household status', actor: 'IDPoor (MoP)' };

async function seed() {
  const { families, births } = buildSeed(geo);
  await insertRows(db, 'households', families.filter((f) => f.idpoor !== 'none').map((f) => ({ national_id: f.national_id, status: f.idpoor })));
  for (const b of births) {
    await db.query(`INSERT INTO access_log (birth_event_id, action, actor, purpose, accessed_at) VALUES ($1,$2,$3,$4,$5)`,
      [b.birth_event_id, CHECKED.action, CHECKED.actor, 'FAMILY_PACKAGE_ELIGIBILITY', b.recorded_at]);
  }
}
if ((await db.query('SELECT 1 FROM households LIMIT 1')).rowCount === 0) await seed();

const app = createApp(NAME);
const member = loadMember(NAME);
const expose = provider(app, member);
const nationalId = z.string().regex(NATIONAL_ID_PATTERN);

expose('households/check', z.strictObject({ national_id: nationalId, birth_event_id: z.uuid() }), async (input, ctx) => {
  const { rows } = await db.query('SELECT status FROM households WHERE national_id=$1', [input.national_id]);
  await recordAccess(db, [input.birth_event_id], { ...CHECKED, purpose: ctx.purpose });
  return { status: rows[0]?.status ?? 'none' };
});

expose('death-registered', z.strictObject({ national_id: nationalId, registered_on: z.iso.date() }), async (input) => {
  await db.query('UPDATE households SET deceased_on=$2 WHERE national_id=$1', [input.national_id, input.registered_on]);
  return { received: true };
});

exposeAccessLog(expose, db);
resettable(app, member, async () => {
  await db.query('TRUNCATE households, access_log');
  await seed();
});

await start(app, NAME);
