// Ministry of Interior / commune civil registry: registrar portal, parent portal, public verifier.
// Every route checks the session and the scope on the server. The UI is never trusted.
import { randomInt, randomUUID } from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { sessionKit, staffAuth } from '../../../shared/src/auth.ts';
import type { Session } from '../../../shared/src/auth.ts';
import { sha256 } from '../../../shared/src/crypto.ts';
import type { Db } from '../../../shared/src/db.ts';
import type { Geo } from '../../../shared/src/geo.ts';
import { HttpError, demoMode, limit, rateLimiter, uuidParam } from '../../../shared/src/http.ts';
import { readAccessLog, recordAccess } from '../../../shared/src/member.ts';
import type { CallOptions, CallResult } from '../../../shared/src/member.ts';
import { maskId } from '../../../shared/src/mask.ts';
import { decodeCertificate, encodeCertificate } from '../../../shared/src/qr.ts';
import { khDate } from '../../../shared/src/seed.ts';

export type RegistryDeps = {
  db: Db;
  geo: Geo;
  call: (service: string, payload: object, options: CallOptions) => Promise<CallResult>;
  certificateKey: KeyObject;
  certificatePublicKey: KeyObject;
};

export const REGISTRAR = 'Commune registrar';

export function initialStatus(r: { baby_name: string | null; mother_id_verified: boolean; has_marriage_certificate: boolean }): { status: string; reason: string | null } {
  if (!r.baby_name) return { status: 'waiting_for_name', reason: 'The parents have not confirmed a name yet' };
  if (r.mother_id_verified && !r.has_marriage_certificate) return { status: 'needs_documents', reason: 'No marriage certificate on file' };
  return { status: 'new', reason: null };
}

/**
 * Hides small counts. If only one part of a total were hidden, it could be worked out by subtraction,
 * so a second part is hidden with it (secondary suppression).
 */
export function suppress(births: number, parts: number[], minimum: number): { births: number | null; parts: (number | null)[] } {
  if (births < minimum) return { births: null, parts: parts.map(() => null) };
  const out: (number | null)[] = parts.map((n) => (n > 0 && n < minimum ? null : n));
  if (out.filter((n) => n === null).length === 1) {
    const visible = out.filter((n): n is number => n !== null);
    out[out.indexOf(Math.min(...visible))] = null;
  }
  return { births, parts: out };
}

export function registryRoutes(app: FastifyInstance, deps: RegistryDeps): void {
  const { db, geo, call } = deps;

  const hasMarriage = async (nationalId: string) => (await db.query('SELECT 1 FROM marriage_certificates WHERE mother_national_id=$1', [nationalId])).rows.length > 0;

  // ───────────────────────── Commune registrar ─────────────────────────
  const staff = staffAuth(app, db, {
    prefix: '/api/registry/staff', role: 'registrar', kind: 'registrar',
    scopeLabelKm: (scope) => geo.communeName(scope, 'km'),
  });

  /** 404 if it does not exist, 403 if it belongs to another commune. */
  async function ownRecord(req: FastifyRequest): Promise<{ session: Session; record: any }> {
    const session = await staff.require(req);
    const { id } = uuidParam.parse(req.params);
    const { rows } = await db.query('SELECT * FROM registrations WHERE birth_event_id=$1', [id]);
    if (!rows[0]) throw new HttpError(404, 'no such record');
    if (rows[0].commune_code !== session.scope) throw new HttpError(403, 'this record belongs to another commune');
    return { session, record: rows[0] };
  }

  app.get('/api/registry/records', async (req) => {
    const session = await staff.require(req);
    const { rows } = await db.query(
      `SELECT birth_event_id AS id, baby_ref, baby_name, baby_sex, born_at, facility_name, status, status_reason,
              mother_id_verified, certificate_number, revoked_at, received_at
       FROM registrations WHERE commune_code=$1
       ORDER BY (status='registered'), received_at DESC LIMIT 200`,
      [session.scope],
    );
    await recordAccess(db, rows.map((r) => r.id), { action: 'Saw it in the commune inbox', actor: REGISTRAR, purpose: 'CIVIL_REGISTRATION' });
    return { items: rows };
  });

  app.get('/api/registry/records/:id', async (req) => {
    const { record } = await ownRecord(req);
    const village = geo.village(record.village_code);
    await recordAccess(db, [record.birth_event_id], { action: 'Opened the birth record', actor: REGISTRAR, purpose: 'CIVIL_REGISTRATION' });
    return {
      ...record,
      id: record.birth_event_id,
      // The full ID is needed only while checking the record. After approval the server masks it.
      mother_national_id: record.status === 'registered' ? maskId(record.mother_national_id) : record.mother_national_id,
      commune_name: geo.communeName(record.commune_code),
      commune_name_km: geo.communeName(record.commune_code, 'km'),
      mother_address_km: village && [village.village_name_kh || village.village_name,
        village.commune_name_kh || village.commune_name, village.district_name_kh || village.district_name,
        village.province_name_kh || village.province_name].join(', '),
      has_marriage_certificate: await hasMarriage(record.mother_national_id),
      replaced_certificates: (await db.query(
        'SELECT certificate_number, revoke_reason, correction_reason, replaced_at FROM certificate_history WHERE birth_event_id=$1 ORDER BY replaced_at DESC',
        [record.birth_event_id],
      )).rows,
    };
  });

  async function notifyNsaf(record: any, userId: string): Promise<boolean> {
    const result = await call('nsaf/registration-confirmed', { birth_event_id: record.birth_event_id, registered_on: khDate(record.registered_at) }, { purpose: 'FAMILY_PACKAGE_ELIGIBILITY', userId });
    await db.query('UPDATE registrations SET nsaf_notified=$2 WHERE birth_event_id=$1', [record.birth_event_id, result.ok]);
    return result.ok;
  }

  app.post('/api/registry/records/:id/approve', async (req) => {
    const { session, record } = await ownRecord(req);
    const input = z.strictObject({ documents_confirmed: z.boolean().optional(), manual_id_check_confirmed: z.boolean().optional() }).parse(req.body);
    if (record.status === 'registered') throw new HttpError(409, 'already registered');
    if (!record.baby_name) throw new HttpError(409, 'the baby has no name yet — the parents can add it in the parent portal');
    if (record.status === 'needs_documents' && !input.documents_confirmed) throw new HttpError(409, 'confirm that the missing documents were received');
    if (!record.mother_id_verified && !input.manual_id_check_confirmed) throw new HttpError(409, "confirm that you checked the mother's identity by hand");

    const seq = await db.query("SELECT nextval('certificate_seq') AS n");
    const issued = new Date();
    const number = `DEMO-BC-${khDate(issued).slice(0, 4)}-${String(seq.rows[0].n).padStart(5, '0')}`;
    const qr = encodeCertificate({ no: number, name: record.baby_name, dob: khDate(record.born_at), commune: record.commune_code, issued: khDate(issued) }, deps.certificateKey);
    const updated = await db.query(
      `UPDATE registrations SET status='registered', status_reason=NULL, certificate_number=$2, qr_payload=$3, registered_at=$4, registered_by=$5
       WHERE birth_event_id=$1 AND status <> 'registered' RETURNING *`,
      [record.birth_event_id, number, qr, issued.toISOString(), session.subject],
    );
    if (!updated.rows[0]) throw new HttpError(409, 'already registered');
    const nsaf = await notifyNsaf(updated.rows[0], `registry:${session.subject}`);
    return { certificate_number: number, nsaf_notified: nsaf };
  });

  app.post('/api/registry/records/:id/needs-documents', async (req) => {
    const { record } = await ownRecord(req);
    const { reason } = z.strictObject({ reason: z.string().trim().min(3).max(200) }).parse(req.body);
    if (record.status === 'registered') throw new HttpError(409, 'already registered');
    await db.query("UPDATE registrations SET status='needs_documents', status_reason=$2 WHERE birth_event_id=$1", [record.birth_event_id, reason]);
    return { ok: true };
  });

  app.post('/api/registry/records/:id/revoke', async (req) => {
    const { record } = await ownRecord(req);
    const { reason } = z.strictObject({ reason: z.string().trim().min(3).max(200) }).parse(req.body);
    if (record.status !== 'registered' || record.revoked_at) throw new HttpError(409, 'there is no active certificate to revoke');
    await db.query('UPDATE registrations SET revoked_at=now(), revoke_reason=$2 WHERE birth_event_id=$1', [record.birth_event_id, reason]);
    return { ok: true };
  });

  // A revoked certificate is not a dead end: the registrar corrects the record and issues a new number.
  // The old number stays in certificate_history, and its QR no longer verifies (it no longer matches the record).
  app.post('/api/registry/records/:id/reissue', async (req) => {
    const { session, record } = await ownRecord(req);
    const input = z.strictObject({
      baby_name: z.string().trim().min(2).max(60).regex(/^[\p{L}\p{M}' .-]+$/u, 'letters only'),
      baby_sex: z.enum(['F', 'M']),
      date_of_birth: z.iso.date(),
      reason: z.string().trim().min(3).max(200),
    }).parse(req.body);
    if (record.status !== 'registered' || !record.revoked_at) throw new HttpError(409, 'revoke the certificate before issuing a corrected one');
    if (input.date_of_birth > khDate(Date.now())) throw new HttpError(400, 'date of birth cannot be in the future');

    const seq = await db.query("SELECT nextval('certificate_seq') AS n");
    const issued = new Date();
    const number = `DEMO-BC-${khDate(issued).slice(0, 4)}-${String(seq.rows[0].n).padStart(5, '0')}`;
    const qr = encodeCertificate({ no: number, name: input.baby_name, dob: input.date_of_birth, commune: record.commune_code, issued: khDate(issued) }, deps.certificateKey);
    await db.query(
      `INSERT INTO certificate_history (certificate_number, birth_event_id, issued_at, revoked_at, revoke_reason, correction_reason)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [record.certificate_number, record.birth_event_id, record.registered_at, record.revoked_at, record.revoke_reason, input.reason],
    );
    // Keep the time of birth; only the calendar date (Cambodian time) changes.
    const updated = await db.query(
      `UPDATE registrations SET baby_name=$2, baby_sex=$3,
         born_at = (($4::date + (born_at AT TIME ZONE 'Asia/Phnom_Penh')::time) AT TIME ZONE 'Asia/Phnom_Penh'),
         certificate_number=$5, qr_payload=$6, registered_at=$7, registered_by=$8, revoked_at=NULL, revoke_reason=NULL
       WHERE birth_event_id=$1 AND revoked_at IS NOT NULL RETURNING *`,
      [record.birth_event_id, input.baby_name, input.baby_sex, input.date_of_birth, number, qr, issued.toISOString(), session.subject],
    );
    if (!updated.rows[0]) throw new HttpError(409, 'the certificate was already reissued');
    await recordAccess(db, [record.birth_event_id], { action: 'Corrected the record and issued a new certificate', actor: REGISTRAR, purpose: 'CIVIL_REGISTRATION' });
    const nsaf = await notifyNsaf(updated.rows[0], `registry:${session.subject}`);
    return { certificate_number: number, replaces: record.certificate_number, nsaf_notified: nsaf };
  });

  app.post('/api/registry/records/:id/retry-nsaf', async (req) => {
    const { session, record } = await ownRecord(req);
    if (record.status !== 'registered') throw new HttpError(409, 'not registered yet');
    return { nsaf_notified: await notifyNsaf(record, `registry:${session.subject}`) };
  });

  // ───────────────────────── Death registration ─────────────────────────
  app.get('/api/registry/deaths', async (req) => {
    const session = await staff.require(req);
    const { rows } = await db.query('SELECT * FROM deaths WHERE commune_code=$1 ORDER BY received_at DESC LIMIT 100', [session.scope]);
    return { items: rows.map(({ deceased_national_id, ...d }) => ({ ...d, id: d.death_event_id, id_masked: maskId(deceased_national_id) })) };
  });

  app.post('/api/registry/deaths/:id/approve', async (req) => {
    const session = await staff.require(req);
    const { id } = uuidParam.parse(req.params);
    const { rows } = await db.query('SELECT * FROM deaths WHERE death_event_id=$1', [id]);
    const death = rows[0];
    if (!death) throw new HttpError(404, 'no such record');
    if (death.commune_code !== session.scope) throw new HttpError(403, 'this record belongs to another commune');
    // Approving twice must not tell NSAF and IDPoor twice. A failed notification is resent, nothing else.
    if (death.status === 'registered' && death.nsaf_notified && death.idpoor_notified) throw new HttpError(409, 'already registered');
    const today = khDate(Date.now());
    const userId = `registry:${session.subject}`;
    await db.query("UPDATE deaths SET status='registered', registered_on=coalesce(registered_on,$2) WHERE death_event_id=$1", [id, today]);

    // NSAF only learns which benefit cases to stop — not who died or why. IDPoor only needs the ID.
    const linked = await db.query('SELECT birth_event_id FROM registrations WHERE mother_national_id=$1', [death.deceased_national_id]);
    const nsaf = linked.rows.length
      ? await call('nsaf/death-registered', { birth_event_ids: linked.rows.map((r) => r.birth_event_id), registered_on: today }, { purpose: 'BENEFIT_STOP', userId })
      : null;
    const idpoor = await call('idpoor/death-registered', { national_id: death.deceased_national_id, registered_on: today }, { purpose: 'HOUSEHOLD_UPDATE', userId });
    await db.query('UPDATE deaths SET nsaf_notified=$2, idpoor_notified=$3 WHERE death_event_id=$1', [id, nsaf ? nsaf.ok : true, idpoor.ok]);
    return { nsaf_notified: nsaf ? nsaf.ok : true, payments_stopped: nsaf?.data?.stopped ?? 0, idpoor_notified: idpoor.ok };
  });

  // ───────────────────────── Parent (mock CamDigiKey) ─────────────────────────
  const parents = sessionKit(db, { kind: 'parent', path: '/api/registry' });
  const otpPerId = rateLimiter(10);

  app.post('/api/registry/parent/start', { preHandler: limit(20) }, async (req) => {
    const { national_id } = z.strictObject({ national_id: z.string().regex(/^\d{9,12}$/, 'national ID must be 9 to 12 digits') }).parse(req.body);
    otpPerId(sha256(national_id));
    const check = await call('national-id/identity/verify', { national_id }, { purpose: 'PARENT_SIGN_IN' });
    if (!check.ok) throw new HttpError(502, 'sign-in is temporarily unavailable');
    if (!check.data.valid) throw new HttpError(401, 'we could not sign you in with this ID');
    const challenge = randomUUID();
    const otp = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await db.query('DELETE FROM parent_challenges WHERE expires_at < now() OR national_id=$1', [national_id]);
    await db.query(
      "INSERT INTO parent_challenges (challenge_id, national_id, full_name, otp_hash, expires_at) VALUES ($1,$2,$3,$4, now() + interval '5 minutes')",
      [challenge, national_id, check.data.full_name, sha256(`${challenge}:${otp}`)],
    );
    // A real system sends the code by SMS or app. Only demo mode shows it on screen.
    return { challenge_id: challenge, demo_otp: demoMode() ? otp : undefined };
  });

  app.post('/api/registry/parent/verify', { preHandler: limit(20) }, async (req, reply) => {
    const input = z.strictObject({ challenge_id: z.uuid(), otp: z.string().regex(/^\d{6}$/) }).parse(req.body);
    const { rows } = await db.query(
      'UPDATE parent_challenges SET attempts = attempts + 1 WHERE challenge_id=$1 AND expires_at > now() RETURNING *',
      [input.challenge_id],
    );
    const c = rows[0];
    if (!c || c.attempts > 5 || c.otp_hash !== sha256(`${c.challenge_id}:${input.otp}`)) throw new HttpError(401, 'wrong or expired code');
    await db.query('DELETE FROM parent_challenges WHERE challenge_id=$1', [input.challenge_id]);
    const session = await parents.create(reply, { subject: c.national_id, role: 'parent', scope: 'own-children', display_name: c.full_name, scope_label: 'My children' });
    return { display_name: session.display_name, csrf: session.csrf };
  });

  app.get('/api/registry/parent/me', async (req) => {
    const s = await parents.require(req, 'parent');
    return { display_name: s.display_name, csrf: s.csrf };
  });
  app.post('/api/registry/parent/logout', async (req, reply) => {
    await parents.require(req, 'parent');
    await parents.destroy(req, reply);
    return { ok: true };
  });

  async function ownChild(req: FastifyRequest) {
    const session = await parents.require(req, 'parent');
    const { id } = uuidParam.parse(req.params);
    const { rows } = await db.query('SELECT * FROM registrations WHERE birth_event_id=$1', [id]);
    if (!rows[0] || rows[0].mother_national_id !== session.subject) throw new HttpError(403, 'you can only see your own child');
    return { session, record: rows[0] };
  }

  app.get('/api/registry/parent/children', async (req) => {
    const session = await parents.require(req, 'parent');
    const { rows } = await db.query('SELECT * FROM registrations WHERE mother_national_id=$1 ORDER BY born_at DESC, baby_ref', [session.subject]);
    return {
      items: rows.map((r) => ({
        id: r.birth_event_id,
        baby_ref: r.baby_ref,
        baby_name: r.baby_name,
        baby_sex: r.baby_sex,
        date_of_birth: khDate(r.born_at),
        commune_name: geo.communeName(r.commune_code),
        commune_name_km: geo.communeName(r.commune_code, 'km'),
        facility_name: r.facility_name,
        mother_name: r.mother_name,
        father_name: r.father_name,
        status: r.status,
        status_reason: r.status_reason,
        certificate: r.status === 'registered'
          ? { number: r.certificate_number, issued_on: khDate(r.registered_at), qr: r.qr_payload, revoked: !!r.revoked_at }
          : null,
      })),
    };
  });

  app.get('/api/registry/parent/children/:id/family-package', async (req) => {
    const { record } = await ownChild(req);
    const result = await call('nsaf/family-package/status', { birth_event_id: record.birth_event_id }, { purpose: 'PARENT_SELF_SERVICE', userId: 'parent' });
    return result.ok ? result.data : { eligibility: 'unavailable', payment_status: 'unavailable' };
  });

  app.get('/api/registry/parent/children/:id/access-log', async (req) => {
    const { record } = await ownChild(req);
    const id = record.birth_event_id;
    const agencies = ['hospital', 'national-id', 'idpoor', 'nsaf', 'immunization'];
    const results = await Promise.all(agencies.map((a) => call(`${a}/access-log/query`, { birth_event_id: id }, { purpose: 'PARENT_SELF_SERVICE', userId: 'parent' })));
    const items = [...(await readAccessLog(db, id)), ...results.flatMap((r) => (r.ok ? r.data.items : []))]
      .map((i: any) => ({ ...i, accessed_at: new Date(i.accessed_at).toISOString() }))
      .sort((a, b) => b.accessed_at.localeCompare(a.accessed_at));
    return { items, unavailable: agencies.filter((_, i) => !results[i].ok) };
  });

  app.post('/api/registry/parent/children/:id/name', async (req) => {
    const { record } = await ownChild(req);
    const { name } = z.strictObject({ name: z.string().trim().min(2).max(60).regex(/^[\p{L}\p{M}' .-]+$/u, 'letters only') }).parse(req.body);
    if (record.baby_name) throw new HttpError(409, 'the name is already recorded — ask the commune office to correct it');
    const next = initialStatus({ baby_name: name, mother_id_verified: record.mother_id_verified, has_marriage_certificate: await hasMarriage(record.mother_national_id) });
    await db.query('UPDATE registrations SET baby_name=$2, status=$3, status_reason=$4 WHERE birth_event_id=$1', [record.birth_event_id, name, next.status, next.reason]);
    return { ok: true };
  });

  // ───────────────────────── Public (no login) ─────────────────────────
  app.post('/api/registry/public/verify', { preHandler: limit(30) }, async (req) => {
    const { qr } = z.strictObject({ qr: z.string().max(1000) }).parse(req.body);
    const cert = decodeCertificate(qr, deps.certificatePublicKey);
    if (!cert) return { valid: false };
    // The signature proves it was issued; the status check proves it is still in force.
    const { rows } = await db.query('SELECT revoked_at FROM registrations WHERE certificate_number=$1 AND qr_payload=$2', [cert.no, qr.trim()]);
    if (!rows[0] || rows[0].revoked_at) return { valid: false };
    const localized = (req.query as { localized?: string }).localized === '1';
    return {
      valid: true, baby_name: cert.name, date_of_birth: cert.dob, issuing_commune: geo.communeName(cert.commune),
      ...(localized ? { issuing_commune_km: geo.communeName(cert.commune, 'km') } : {}),
    };
  });

  // Counts only. Small numbers are hidden so a count can never point at one family.
  app.get('/api/registry/public/statistics', { preHandler: limit(60) }, async () => {
    const minimum = Number(process.env.STATS_MIN_CELL ?? 3);
    const { rows } = await db.query(`
      SELECT commune_code,
        count(*)::int AS births,
        count(*) FILTER (WHERE status='registered' AND registered_at - born_at <= interval '30 days')::int AS within_30_days,
        count(*) FILTER (WHERE status='registered' AND registered_at - born_at > interval '30 days')::int AS late,
        count(*) FILTER (WHERE status<>'registered')::int AS pending
      FROM registrations GROUP BY commune_code ORDER BY commune_code`);
    return {
      minimum_cell: minimum,
      items: rows.map((r) => {
        const safe = suppress(r.births, [r.within_30_days, r.late, r.pending], minimum);
        const [within_30_days, late, pending] = safe.parts;
        return { commune_code: r.commune_code, commune_name: geo.communeName(r.commune_code),
          commune_name_km: geo.communeName(r.commune_code, 'km'), births: safe.births, within_30_days, late, pending };
      }),
    };
  });
}
