// Ministry of Planning IDPoor (mock). The only thing that ever leaves: poor / vulnerable / pending / none.
// With DATA_SOURCE=sandbox, a mother who is in the sandbox's MOI records is answered from the sandbox's IDPOOR coverage
// of her household (feature E). Everyone else is answered from our own table.
import { z } from 'zod';
import { connectDb, insertRows } from '../../../shared/src/db.ts';
import { loadGeo } from '../../../shared/src/geo.ts';
import { createApp, env, start } from '../../../shared/src/http.ts';
import { ACCESS_SCHEMA, exposeAccessLog, loadMember, provider, recordAccess, resettable, sandboxStatusRoute } from '../../../shared/src/member.ts';
import { buildSeed, khDate } from '../../../shared/src/seed.ts';
import { NATIONAL_ID_PATTERN } from '../../../shared/src/sandbox/mapping.ts';
import { sandboxFromEnv } from '../../../shared/src/sandbox/cache.ts';
import { householdCoverage } from '../../../shared/src/sandbox/eligibility.ts';

const NAME = 'idpoor';
const db = await connectDb(NAME, `
  CREATE TABLE IF NOT EXISTS households (
    national_id TEXT PRIMARY KEY, status TEXT NOT NULL CHECK (status IN ('poor','vulnerable','none')),
    deceased_on DATE);
  ${ACCESS_SCHEMA}
`);
const geo = loadGeo(env('DATA_DIR'), NAME);
const CHECKED = { action: 'Checked household status', actor: 'IDPoor (MoP)' };
const sandbox = sandboxFromEnv(NAME, ['identityDocuments', 'households', 'idpoor']);
void sandbox.start();

/** Sandbox IDPOOR coverage for this ID number, or null when the person is not in the sandbox (or it is off). */
function sandboxStatus(nationalId: string): 'poor' | 'pending' | 'none' | null {
  if (!sandbox.active()) return null;
  const doc = sandbox.nationalIdDocument(nationalId);
  if (!doc) return null;
  // The sandbox has no poor/vulnerable level: an ELIGIBLE household counts as IDPoor, which is what NSAF needs.
  const answer = householdCoverage(sandbox.data(), doc.person_id, sandbox.data().idpoor, khDate(Date.now()));
  return answer === 'eligible' ? 'poor' : answer === 'check_pending' ? 'pending' : 'none';
}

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
  await recordAccess(db, [input.birth_event_id], { ...CHECKED, purpose: ctx.purpose });
  const fromSandbox = sandboxStatus(input.national_id);
  if (fromSandbox) return { status: fromSandbox, data_source: 'sandbox' };
  const { rows } = await db.query('SELECT status FROM households WHERE national_id=$1', [input.national_id]);
  return { status: rows[0]?.status ?? 'none', data_source: 'local' };
});

expose('death-registered', z.strictObject({ national_id: nationalId, registered_on: z.iso.date() }), async (input) => {
  await db.query('UPDATE households SET deceased_on=$2 WHERE national_id=$1', [input.national_id, input.registered_on]);
  return { received: true };
});

exposeAccessLog(expose, db);
sandboxStatusRoute(app, member, sandbox);
resettable(app, member, async () => {
  await db.query('TRUNCATE households, access_log');
  await seed();
});

await start(app, NAME);
