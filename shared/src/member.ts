// What an agency system needs to take part in the exchange: its own key, the policy,
// a signed client for calling others, and a way to expose services to the gateway only.
import type { KeyObject } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { loadPrivateKey, loadPublicKeys } from './crypto.ts';
import type { Db } from './db.ts';
import { HttpError, env } from './http.ts';
import { log } from './mask.ts';
import { evaluate, filterFields, loadPolicy, memberKey, xroadServiceId } from './policy.ts';
import type { Policy } from './policy.ts';
import { NonceStore, signedHeaders, verifySignedRequest } from './signature.ts';

export type Member = {
  name: string;
  id: string;
  policy: Policy;
  privateKey: KeyObject;
  publicKeys: Map<string, KeyObject>;
};

export function loadMember(name: string): Member {
  const policy = loadPolicy(env('POLICY_FILE'));
  return {
    name,
    id: policy.members[name].id,
    policy,
    privateKey: loadPrivateKey(env('PRIVATE_KEY_FILE')),
    publicKeys: loadPublicKeys(env('PUBLIC_KEYS_DIR')),
  };
}

export type CallResult = { ok: boolean; status: number; data: any; error?: string };

export type CallOptions = { purpose: string; userId?: string; requestedFields?: string[] };

/** Per try. Longer than the gateway's own wait for a provider (12 s), so the gateway answers first. */
export const CALL_TIMEOUT_MS = 15_000;
export const CALL_TRIES = 3;
/** Waits between tries: 0.5 s, then 1.5 s. */
export const CALL_BACKOFF_MS = [500, 1500];

/**
 * Worth trying again: no answer at all, the gateway could not reach the provider (502), or something was briefly
 * unavailable (503, 504). Never a refusal (401, 403, 404, 409, 429): sending the same thing again would not change it.
 */
export const retryable = (status: number): boolean => status === 0 || status === 502 || status === 503 || status === 504;

/**
 * Calls another agency's service. There is no other way to reach one: always through the gateway.
 * A service that has been idle can be slow to answer the first call, so a failed call is tried again, up to 3 times
 * with a short wait in between. Each try is signed afresh (new message id, nonce and timestamp), so the gateway's
 * replay check does not refuse it. Every receiving service treats a repeated event id as the same event.
 */
export function exchangeClient(member: Member, sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))) {
  const gateway = env('GATEWAY_URL');
  return async function call(service: string, payload: object, options: CallOptions): Promise<CallResult> {
    const path = `/r1/${xroadServiceId(member.policy, service)}`;
    const body = JSON.stringify(payload);
    let result: CallResult = { ok: false, status: 0, data: null, error: 'exchange unreachable' };
    for (let attempt = 1; attempt <= CALL_TRIES; attempt++) {
      const headers = signedHeaders(member.privateKey, { path, client: member.id, body, ...options });
      try {
        const res = await fetch(gateway + path, { method: 'POST', headers, body, signal: AbortSignal.timeout(CALL_TIMEOUT_MS) });
        const data: any = await res.json().catch(() => ({}));
        result = { ok: res.ok, status: res.status, data, error: res.ok ? undefined : (data.message ?? `HTTP ${res.status}`) };
      } catch {
        result = { ok: false, status: 0, data: null, error: 'exchange unreachable' };
      }
      if (result.ok || !retryable(result.status) || attempt === CALL_TRIES) break;
      log(member.name, `${service} failed (${result.error}), try ${attempt + 1} of ${CALL_TRIES}`);
      await sleep(CALL_BACKOFF_MS[attempt - 1] ?? 1500);
    }
    return result;
  };
}

export type ExchangeContext = { client: string; purpose: string; userId: string; messageId: string };

/** Accepts requests only from the gateway (verified by its signature). */
export function gatewayOnly(app: FastifyInstance, member: Member) {
  const nonces = new NonceStore();
  return (path: string, headers: Record<string, unknown>, body: string) => {
    const key = member.publicKeys.get('gateway');
    const checked = verifySignedRequest({ method: 'POST', path, headers, body }, () => key, nonces);
    if (!checked.ok) throw new HttpError(401, `not signed by the exchange gateway: ${checked.reason}`);
    return checked.parts;
  };
}

/**
 * Publishes a service to the exchange. The provider re-checks the policy itself and returns only
 * the allowed fields — the gateway then filters again (defence in depth).
 */
export function provider(app: FastifyInstance, member: Member) {
  const verify = gatewayOnly(app, member);
  return function expose<T extends z.ZodType>(
    code: string,
    schema: T,
    handler: (input: z.infer<T>, ctx: ExchangeContext) => Promise<Record<string, unknown>>,
  ) {
    app.post(`/internal/${code}`, async (req) => {
      const parts = verify(`/internal/${code}`, req.headers, req.rawBody);
      const client = memberKey(member.policy, parts.client) ?? '';
      const requestedFields = parts.requestedFields ? parts.requestedFields.split(',') : [];
      const decision = evaluate(member.policy, { client, service: `${member.name}/${code}`, purpose: parts.purpose, requestedFields });
      if (!decision.allowed) throw new HttpError(403, decision.reason);
      const result = await handler(schema.parse(req.body), { client, purpose: parts.purpose, userId: parts.userId, messageId: parts.messageId });
      const allowed = requestedFields.length ? requestedFields : decision.rule.response_fields;
      return filterFields(result, allowed).data;
    });
  };
}

/** Demo-only: lets the exchange console wipe and reseed this agency's mock data. */
export function resettable(app: FastifyInstance, member: Member, reseed: () => Promise<void>) {
  const verify = gatewayOnly(app, member);
  app.post('/internal/admin/reset', async (req) => {
    verify('/internal/admin/reset', req.headers, req.rawBody);
    if (env('DEMO_MODE', 'false') !== 'true') throw new HttpError(403, 'demo mode is off');
    await reseed();
    log(member.name, 'demo data reset');
    return { ok: true };
  });
}

/**
 * Feature G: the exchange console asks each agency system how its copy of the organizer's sandbox is doing.
 * Gateway-signed only. Returns counts and times, never records (and never the token).
 */
export function sandboxStatusRoute(app: FastifyInstance, member: Member, cache: { status: () => object }) {
  const verify = gatewayOnly(app, member);
  app.post('/internal/meta/sandbox-status', async (req) => {
    verify('/internal/meta/sandbox-status', req.headers, req.rawBody);
    return cache.status();
  });
}

export const ACCESS_SCHEMA = `
  CREATE TABLE IF NOT EXISTS access_log (
    id BIGSERIAL PRIMARY KEY, birth_event_id UUID NOT NULL, action TEXT NOT NULL,
    actor TEXT NOT NULL, purpose TEXT NOT NULL, accessed_at TIMESTAMPTZ NOT NULL DEFAULT now());
  CREATE INDEX IF NOT EXISTS access_log_event ON access_log (birth_event_id, accessed_at);
`;

export type Access = { action: string; actor: string; purpose: string };

/** Records that a child's record was used. Repeats within 10 minutes (screen refreshes) count once. */
export async function recordAccess(db: Db, birthEventIds: string[], a: Access): Promise<void> {
  if (birthEventIds.length === 0) return;
  await db.query(
    `INSERT INTO access_log (birth_event_id, action, actor, purpose)
     SELECT e, $2, $3, $4 FROM unnest($1::uuid[]) AS e
     WHERE NOT EXISTS (SELECT 1 FROM access_log l WHERE l.birth_event_id = e AND l.action = $2
       AND l.actor = $3 AND l.purpose = $4 AND l.accessed_at > now() - interval '10 minutes')`,
    [birthEventIds, a.action, a.actor, a.purpose],
  );
}

export async function readAccessLog(db: Db, birthEventId: string) {
  const { rows } = await db.query(
    'SELECT action, actor, purpose, accessed_at FROM access_log WHERE birth_event_id=$1 ORDER BY accessed_at',
    [birthEventId],
  );
  return rows;
}

/** Standard service every agency offers so a parent can see who used their child's record. */
export function exposeAccessLog(expose: ReturnType<typeof provider>, db: Db) {
  expose('access-log/query', z.strictObject({ birth_event_id: z.uuid() }), async ({ birth_event_id }) => ({
    items: await readAccessLog(db, birth_event_id),
  }));
}
