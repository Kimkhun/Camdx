// Ministry of Planning IDPoor (mock). The only thing that ever leaves: poor / vulnerable / pending / none.
// With DATA_SOURCE=sandbox, a mother who is in the sandbox's MOI records is answered from the sandbox's IDPOOR coverage
// of her household (feature E). Everyone else is answered from our own table.
// When a birth is registered and the mother's household is IDPoor, the baby is added to that household automatically.
// The sandbox is read-only, so the addition is kept here, linked to the sandbox household id; the card's validity is
// always re-read from the live sandbox coverage.
import { z } from 'zod';
import { eventEnvelope, sameBirth } from '../../../shared/src/event.ts';
import { connectDb, insertRows } from '../../../shared/src/db.ts';
import { loadGeo } from '../../../shared/src/geo.ts';
import { HttpError, createApp, env, start } from '../../../shared/src/http.ts';
import { ACCESS_SCHEMA, exchangeClient, exposeAccessLog, loadMember, provider, recordAccess, resettable, sandboxStatusRoute } from '../../../shared/src/member.ts';
import { buildSeed, khDate } from '../../../shared/src/seed.ts';
import { NATIONAL_ID_PATTERN } from '../../../shared/src/sandbox/mapping.ts';
import { sandboxFromEnv } from '../../../shared/src/sandbox/cache.ts';
import { eligibleHousehold, householdCoverage } from '../../../shared/src/sandbox/eligibility.ts';

const NAME = 'idpoor';
const db = await connectDb(NAME, `
  CREATE TABLE IF NOT EXISTS households (
    national_id TEXT PRIMARY KEY, status TEXT NOT NULL CHECK (status IN ('poor','vulnerable','none')),
    deceased_on DATE);
  -- Babies added to an IDPoor household after their birth was registered. household_ref is the sandbox household id
  -- (data_source 'sandbox') or the mother's ID in our own table (data_source 'local'). No IDPoor level, no score.
  CREATE TABLE IF NOT EXISTS household_additions (
    birth_event_id UUID PRIMARY KEY, household_ref TEXT NOT NULL, data_source TEXT NOT NULL,
    baby_name TEXT, baby_sex TEXT, date_of_birth DATE NOT NULL, added_on DATE NOT NULL);
  ${ACCESS_SCHEMA}
`);
const geo = loadGeo(env('DATA_DIR'), NAME);
const CHECKED = { action: 'Checked household status', actor: 'IDPoor (MoP)' };
const ADDED = { action: 'Added the baby to the IDPoor household', actor: 'IDPoor (MoP)' };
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
  // No babies are pre-added: an addition only ever happens through the live flow below.
  for (const b of births) {
    await db.query(`INSERT INTO access_log (birth_event_id, action, actor, purpose, accessed_at) VALUES ($1,$2,$3,$4,$5)`,
      [b.birth_event_id, CHECKED.action, CHECKED.actor, 'FAMILY_PACKAGE_ELIGIBILITY', b.recorded_at]);
  }
}
if ((await db.query('SELECT 1 FROM households LIMIT 1')).rowCount === 0) await seed();

const app = createApp(NAME);
const member = loadMember(NAME);
const expose = provider(app, member);
const call = exchangeClient(member);
const nationalId = z.string().regex(NATIONAL_ID_PATTERN);

expose('households/check', z.strictObject({ national_id: nationalId, birth_event_id: z.uuid() }), async (input, ctx) => {
  await recordAccess(db, [input.birth_event_id], { ...CHECKED, purpose: ctx.purpose });
  const fromSandbox = sandboxStatus(input.national_id);
  if (fromSandbox) return { status: fromSandbox, data_source: 'sandbox' };
  const { rows } = await db.query('SELECT status FROM households WHERE national_id=$1', [input.national_id]);
  return { status: rows[0]?.status ?? 'none', data_source: 'local' };
});

/** The mother's IDPoor household today: the sandbox's live coverage for sandbox people, our own table otherwise. */
async function householdOf(nationalId: string): Promise<{ ref: string; source: 'sandbox' | 'local'; valid_until: string | null } | null> {
  if (sandbox.active()) {
    const doc = sandbox.nationalIdDocument(nationalId);
    if (doc) {
      const h = eligibleHousehold(sandbox.data(), doc.person_id, sandbox.data().idpoor, khDate(Date.now()));
      return h ? { ref: h.household_id, source: 'sandbox', valid_until: h.valid_until } : null;
    }
  }
  const { rows } = await db.query("SELECT 1 FROM households WHERE national_id=$1 AND status IN ('poor','vulnerable') AND deceased_on IS NULL", [nationalId]);
  return rows[0] ? { ref: nationalId, source: 'local', valid_until: null } : null;
}

// A registered birth: if the mother's household is IDPoor, add the baby to it. Idempotent (a re-issued certificate
// updates the name). Answers only whether the baby was added.
expose(
  'birth-registered',
  z.strictObject({
    event: eventEnvelope.optional(),
    national_id: nationalId, birth_event_id: z.uuid(), baby_name: z.string().max(60).nullable(), baby_sex: z.enum(['F', 'M']),
    date_of_birth: z.iso.date(), registered_on: z.iso.date(),
  }),
  async (b, ctx) => {
    sameBirth(b);
    // Do not take the message's word for it: ask the civil registry (the owner of the fact) whether this birth is registered.
    const reg = await call('registry/registration-status', { birth_event_id: b.birth_event_id }, { purpose: 'HOUSEHOLD_UPDATE' });
    if (!reg.ok) throw new HttpError(502, 'could not confirm the registration with the civil registry');
    if (reg.data.registration_status !== 'registered') return { added: false };
    const household = await householdOf(b.national_id);
    if (!household) return { added: false };
    await db.query(
      `INSERT INTO household_additions (birth_event_id, household_ref, data_source, baby_name, baby_sex, date_of_birth, added_on)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (birth_event_id) DO UPDATE SET baby_name=$4, baby_sex=$5, date_of_birth=$6`,
      [b.birth_event_id, household.ref, household.source, b.baby_name, b.baby_sex, b.date_of_birth, b.registered_on],
    );
    await recordAccess(db, [b.birth_event_id], { ...ADDED, purpose: ctx.purpose });
    return { added: true };
  },
);

// For the parent: is my baby on our household's IDPoor card, and until when is the card valid?
expose('household-member/status', z.strictObject({ birth_event_id: z.uuid() }), async ({ birth_event_id }) => {
  const { rows } = await db.query("SELECT household_ref, data_source, to_char(added_on, 'YYYY-MM-DD') AS added_on FROM household_additions WHERE birth_event_id=$1", [birth_event_id]);
  const r = rows[0];
  if (!r) return { added: false };
  // Validity comes from the live sandbox coverage each time, not from a copy.
  let valid: string | null = null;
  if (r.data_source === 'sandbox' && sandbox.active()) {
    valid = sandbox.data().idpoor?.find((c) => c.household_id === r.household_ref && c.status === 'ELIGIBLE')?.valid_until ?? null;
  }
  return { added: true, added_on: r.added_on, card_valid_until: valid, data_source: r.data_source };
});

expose('death-registered', z.strictObject({ national_id: nationalId, registered_on: z.iso.date() }), async (input) => {
  await db.query('UPDATE households SET deceased_on=$2 WHERE national_id=$1', [input.national_id, input.registered_on]);
  return { received: true };
});

exposeAccessLog(expose, db);
sandboxStatusRoute(app, member, sandbox);
resettable(app, member, async () => {
  await db.query('TRUNCATE households, household_additions, access_log');
  await seed();
});

await start(app, NAME);
