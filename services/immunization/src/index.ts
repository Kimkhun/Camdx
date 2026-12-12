// Ministry of Health immunization (mock). Knows a baby reference, birth date, sex and facility — no parents.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { eventEnvelope, sameBirth } from '../../../shared/src/event.ts';
import { AUTH_SCHEMA, seedAccounts, staffAuth } from '../../../shared/src/auth.ts';
import { connectDb, insertRows } from '../../../shared/src/db.ts';
import { loadGeo } from '../../../shared/src/geo.ts';
import { createApp, env, start } from '../../../shared/src/http.ts';
import { ACCESS_SCHEMA, exposeAccessLog, loadMember, provider, recordAccess, resettable } from '../../../shared/src/member.ts';
import { buildSeed, khDate } from '../../../shared/src/seed.ts';

const NAME = 'immunization';
const db = await connectDb(NAME, `
  ${AUTH_SCHEMA}
  CREATE TABLE IF NOT EXISTS facilities (code TEXT PRIMARY KEY, name TEXT NOT NULL, province_code TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS newborns (
    birth_event_id UUID PRIMARY KEY, baby_ref TEXT NOT NULL, date_of_birth DATE NOT NULL,
    sex TEXT NOT NULL, facility_code TEXT NOT NULL REFERENCES facilities(code), received_at TIMESTAMPTZ NOT NULL DEFAULT now());
  ${ACCESS_SCHEMA}
`);
const geo = loadGeo(env('DATA_DIR'), NAME);
const schedule = z
  .object({ note: z.string(), visits: z.array(z.object({ days: z.number(), label: z.string(), vaccines: z.array(z.string()) })) })
  .parse(JSON.parse(readFileSync(join(env('DATA_DIR'), 'vaccine_schedule.json'), 'utf8')));
const RECEIVED = { action: 'Received birth date to plan vaccines', actor: 'Immunization (MoH)' };

async function seed() {
  const { facilities, births } = buildSeed(geo);
  await insertRows(db, 'facilities', facilities.map((f) => ({ code: f.code, name: f.name, province_code: f.province_code })));
  await insertRows(db, 'newborns', births.map((b) => ({
    birth_event_id: b.birth_event_id, baby_ref: b.baby_ref, date_of_birth: b.dob, sex: b.baby_sex, facility_code: b.facility.code, received_at: b.recorded_at,
  })));
  for (const b of births) {
    await db.query(`INSERT INTO access_log (birth_event_id, action, actor, purpose, accessed_at) VALUES ($1,$2,$3,$4,$5)`,
      [b.birth_event_id, RECEIVED.action, RECEIVED.actor, 'VACCINATION_SCHEDULE', b.recorded_at]);
  }
}
if ((await db.query('SELECT 1 FROM facilities LIMIT 1')).rowCount === 0) await seed();

const provinces = [...new Set(buildSeed(geo).facilities.map((f) => f.province_code))];
await seedAccounts(db, provinces.map((code, i) => ({
  username: i === 0 ? 'officer.health' : 'officer.health2',
  display_name: i === 0 ? 'Health Officer Rithy' : 'Health Officer Sina',
  role: 'health',
  scope: code,
  scope_label: geo.provinceName(code),
})));

function visitsFor(dob: string) {
  const birth = new Date(`${dob}T00:00:00Z`).getTime();
  const today = khDate(Date.now());
  const visits = schedule.visits.map((v) => ({ ...v, due: new Date(birth + v.days * 86_400_000).toISOString().slice(0, 10) }));
  return { visits, next: visits.find((v) => v.due >= today) ?? null };
}

const app = createApp(NAME);
const member = loadMember(NAME);
const auth = staffAuth(app, db, {
  prefix: '/api/immunization', role: 'health', kind: 'health',
  scopeLabelKm: (scope) => geo.provinceName(scope, 'km'),
});

app.get('/api/immunization/newborns', async (req) => {
  const session = await auth.require(req);
  const { rows } = await db.query(
    `SELECT n.birth_event_id, n.baby_ref, n.date_of_birth, n.sex, f.name AS facility_name
     FROM newborns n JOIN facilities f ON f.code = n.facility_code
     WHERE f.province_code=$1 ORDER BY n.date_of_birth DESC, n.received_at DESC LIMIT 200`,
    [session.scope],
  );
  await recordAccess(db, rows.map((r) => r.birth_event_id), { action: 'Viewed in vaccination list', actor: 'Provincial health officer', purpose: 'VACCINATION_SCHEDULE' });
  return {
    note: schedule.note,
    items: rows.map(({ birth_event_id, ...r }) => ({ ...r, ...visitsFor(r.date_of_birth) })),
  };
});

const expose = provider(app, member);
expose(
  'birth-notifications',
  z.strictObject({ event: eventEnvelope.optional(), birth_event_id: z.uuid(), baby_ref: z.string().max(20), baby_dob: z.iso.date(), baby_sex: z.enum(['F', 'M']), facility_code: z.string().max(40) }),
  async (b, ctx) => {
    sameBirth(b);
    await db.query(
      `INSERT INTO newborns (birth_event_id, baby_ref, date_of_birth, sex, facility_code) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
      [b.birth_event_id, b.baby_ref, b.baby_dob, b.baby_sex, b.facility_code],
    );
    await recordAccess(db, [b.birth_event_id], { ...RECEIVED, purpose: ctx.purpose });
    return { birth_event_id: b.birth_event_id, received: true };
  },
);
exposeAccessLog(expose, db);
resettable(app, member, async () => {
  await db.query('TRUNCATE newborns, facilities, access_log');
  await seed();
});

await start(app, NAME);
