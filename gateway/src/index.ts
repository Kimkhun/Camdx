import { z } from 'zod';
import { chainEntry, verifyChain } from '../../shared/src/audit.ts';
import type { AuditData, AuditEntry } from '../../shared/src/audit.ts';
import { AUTH_SCHEMA, seedAccounts, staffAuth } from '../../shared/src/auth.ts';
import { loadPrivateKey, loadPublicKeys } from '../../shared/src/crypto.ts';
import { connectDb } from '../../shared/src/db.ts';
import { HttpError, createApp, demoMode, env, limit, start } from '../../shared/src/http.ts';
import { log } from '../../shared/src/mask.ts';
import { loadPolicy } from '../../shared/src/policy.ts';
import { signedHeaders } from '../../shared/src/signature.ts';
import { SANDBOX_SNAPSHOT } from '../../shared/src/sandbox/mapping.ts';
import { exchangeRoutes } from './core.ts';

const NAME = 'gateway';
// audit_log is created by deploy/init.sql and owned by the database admin:
// this user may INSERT and SELECT only. It cannot edit or delete history.
const db = await connectDb(NAME, `${AUTH_SCHEMA} SELECT 1 FROM audit_log LIMIT 1;`);
const policy = loadPolicy(env('POLICY_FILE'));
const privateKey = loadPrivateKey(env('PRIVATE_KEY_FILE'));
const urls = Object.fromEntries(Object.keys(policy.members).map((m) => [m, env(`${m.toUpperCase().replace('-', '_')}_URL`)]));

const COLUMNS = ['seq', 'ts', 'message_id', 'client', 'service', 'purpose', 'user_id', 'result', 'status_code', 'reason', 'request_hash', 'response_hash', 'stripped_fields', 'event', 'prev_hash', 'entry_hash'] as const;

// One append at a time, so each entry links to exactly one predecessor.
let queue: Promise<unknown> = Promise.resolve();
function audit(data: AuditData): Promise<unknown> {
  const next = queue.then(async () => {
    const last = (await db.query('SELECT seq, entry_hash FROM audit_log ORDER BY seq DESC LIMIT 1')).rows[0];
    const entry = chainEntry(data, last ? { seq: Number(last.seq), entry_hash: last.entry_hash } : undefined);
    await db.query(`INSERT INTO audit_log (${COLUMNS.join(',')}) VALUES (${COLUMNS.map((_, i) => `$${i + 1}`).join(',')})`, COLUMNS.map((c) => entry[c] ?? ''));
  });
  queue = next.catch((error) => log(NAME, `audit write failed: ${error.message}`));
  return next;
}

const toEntry = (row: any): AuditEntry => ({ ...row, seq: Number(row.seq) });

await seedAccounts(db, [{ username: 'admin.exchange', display_name: 'Exchange Admin', role: 'exchange', scope: 'gateway', scope_label: 'Gateway metadata only — never payloads' }]);

const app = createApp(NAME);
exchangeRoutes(app, { policy, privateKey, publicKeys: loadPublicKeys(env('PUBLIC_KEYS_DIR')), urls, audit });

// ───────── Warm-up: wakes every agency system (and its database) before a demo ─────────
// Public and harmless: it sends no data and returns only "ready" and a time per system. The exchange console calls it
// when it opens, so the first real call does not land on a system that is still waking up.
async function wake(member: string): Promise<{ member: string; ok: boolean; ms: number; tries: number }> {
  const started = Date.now();
  for (let tries = 1; tries <= 3; tries++) {
    try {
      const res = await fetch(`${urls[member]}/health`, { signal: AbortSignal.timeout(10_000) });
      if (res.ok) return { member, ok: true, ms: Date.now() - started, tries };
    } catch {
      // not up yet
    }
    if (tries < 3) await new Promise((r) => setTimeout(r, tries * 500));
  }
  return { member, ok: false, ms: Date.now() - started, tries: 3 };
}

app.get('/api/gateway/warmup', { preHandler: limit(20) }, async () => {
  const started = Date.now();
  const [services] = await Promise.all([
    Promise.all(Object.keys(urls).map(wake)),
    db.query('SELECT 1 FROM audit_log LIMIT 1'),
  ]);
  return { ok: services.every((s) => s.ok), ms: Date.now() - started, services };
});

// ───────── Exchange admin console: metadata only, never payloads ─────────
const auth = staffAuth(app, db, { prefix: '/api/gateway', role: 'exchange', kind: 'exchange' });

app.get('/api/gateway/audit', async (req) => {
  await auth.require(req);
  const q = z.strictObject({ result: z.enum(['ALLOWED', 'DENIED', 'ERROR']).optional() }).parse(req.query);
  const { rows } = q.result
    ? await db.query('SELECT * FROM audit_log WHERE result=$1 ORDER BY seq DESC LIMIT 150', [q.result])
    : await db.query('SELECT * FROM audit_log ORDER BY seq DESC LIMIT 150');
  const total = await db.query("SELECT count(*)::int AS total, count(*) FILTER (WHERE result='DENIED')::int AS denied FROM audit_log");
  return { items: rows.map(toEntry), ...total.rows[0] };
});

app.get('/api/gateway/policy', async (req) => {
  await auth.require(req);
  return policy;
});

app.post('/api/gateway/verify-integrity', async (req) => {
  await auth.require(req);
  await queue;
  const { rows } = await db.query('SELECT * FROM audit_log ORDER BY seq');
  return verifyChain(rows.map(toEntry));
});

/** Sends a signed instruction to one agency (demo functions only). */
async function instruct(member: string, path: string, body: object) {
  const text = JSON.stringify(body);
  const headers = signedHeaders(privateKey, { path, client: 'KH-DEMO/GOV/EXCHANGE/gateway', body: text });
  const res = await fetch(urls[member] + path, { method: 'POST', headers, body: text, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new HttpError(502, `${member} answered ${res.status}`);
  return res.json() as Promise<any>;
}

// ───────── Feature G: data sources ─────────
// Asks each agency system how its copy of the organizer's CamDX sandbox is doing: online or offline, how many records
// of each kind, when it last refreshed. Counts and times only. Systems that do not read the sandbox answer 404.
app.get('/api/gateway/data-sources', { preHandler: limit(30) }, async (req) => {
  await auth.require(req);
  const services = await Promise.all(Object.keys(urls).map(async (m) => {
    try {
      return { member: m, reads_sandbox: true, ...(await instruct(m, '/internal/meta/sandbox-status', {})) };
    } catch (error) {
      const notUsed = /answered 404/.test((error as Error).message);
      return { member: m, reads_sandbox: !notUsed, unreachable: !notUsed };
    }
  }));
  return { snapshot: SANDBOX_SNAPSHOT, services };
});

function requireDemo() {
  if (!demoMode()) throw new HttpError(403, 'demo mode is off');
}

app.post('/api/gateway/demo/attempt', { preHandler: limit(30) }, async (req) => {
  await auth.require(req);
  requireDemo();
  const { scenario } = z.strictObject({ scenario: z.enum(['mother_address', 'full_record', 'wrong_purpose', 'replay', 'forged']) }).parse(req.body);
  // The gateway does not hold NSAF's private key: NSAF's own system makes the attempt.
  return instruct('nsaf', '/internal/demo/attempt', { scenario });
});

app.post('/api/gateway/demo/tamper', async (req) => {
  await auth.require(req);
  requireDemo();
  const { rows } = await db.query('SELECT demo_tamper() AS seq');
  if (rows[0].seq === null) throw new HttpError(409, 'nothing in the log to tamper with yet');
  return { tampered_seq: Number(rows[0].seq) };
});

app.post('/api/gateway/demo/reset', { preHandler: limit(10) }, async (req) => {
  await auth.require(req);
  requireDemo();
  const started = Date.now();
  await Promise.all(Object.keys(urls).map((m) => instruct(m, '/internal/admin/reset', {})));
  await queue;
  await db.query('SELECT demo_reset_audit()');
  log(NAME, 'demo reset complete');
  return { ok: true, ms: Date.now() - started };
});

await start(app, NAME);
