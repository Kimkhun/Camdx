// The mini exchange: authenticate the calling system, check the policy, forward, filter, log.
// It carries data and never stores it — the audit log holds only metadata and hashes.
import { randomUUID, createHash } from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { AuditData } from '../../shared/src/audit.ts';
import { canonical, sha256 } from '../../shared/src/crypto.ts';
import { eventEnvelope } from '../../shared/src/event.ts';
import { rateLimiter } from '../../shared/src/http.ts';
import { log, redact } from '../../shared/src/mask.ts';
import { evaluate, filterFields, memberKey, serviceFromXroadId } from '../../shared/src/policy.ts';
import type { Policy } from '../../shared/src/policy.ts';
import { NonceStore, signedHeaders, verifySignedRequest } from '../../shared/src/signature.ts';

export type GatewayDeps = {
  policy: Policy;
  privateKey: KeyObject;
  publicKeys: Map<string, KeyObject>;
  urls: Record<string, string>;
  audit: (entry: AuditData) => Promise<unknown>;
};

/** How long the gateway waits for a provider. Shorter than a caller's own wait per try (15 s). */
export const PROVIDER_TIMEOUT_MS = 12_000;

/** True when the connection could not be opened at all, so the provider never saw the request. */
export function connectionRefused(error: unknown): boolean {
  const code = (error as { cause?: { code?: string } })?.cause?.code;
  return code === 'ECONNREFUSED' || code === 'ECONNRESET' || code === 'EAI_AGAIN' || code === 'ENOTFOUND';
}

export function exchangeRoutes(app: FastifyInstance, deps: GatewayDeps): void {
  const nonces = new NonceStore();
  const perMember = rateLimiter(600);
  const perSource = rateLimiter(1200);

  app.post('/r1/*', async (req, reply) => {
    perSource(req.ip);
    const path = req.url.split('?')[0];
    const serviceId = path.slice('/r1/'.length);
    const headerClient = String(req.headers['x-road-client'] ?? '');
    const client = memberKey(deps.policy, headerClient);
    const target = serviceFromXroadId(deps.policy, serviceId);
    const messageId = /^[0-9a-f-]{36}$/i.test(String(req.headers['x-road-id'] ?? '')) ? String(req.headers['x-road-id']) : randomUUID();

    const entry: AuditData = {
      ts: new Date().toISOString(),
      message_id: messageId,
      client: client ?? 'unknown',
      service: target?.service ?? 'unknown',
      purpose: redact(String(req.headers['x-purpose-code'] ?? '')).slice(0, 60),
      user_id: redact(String(req.headers['x-road-userid'] ?? '')).slice(0, 60),
      result: 'DENIED',
      status_code: 0,
      reason: '',
      request_hash: sha256(req.rawBody),
      response_hash: '',
      stripped_fields: '',
      event: '',
    };

    reply.header('x-road-id', messageId).header('x-road-client', headerClient.slice(0, 120));

    /** Every refusal is logged with its reason and returned in the X-Road error shape. */
    const refuse = async (status: number, type: string, reason: string, result: AuditData['result'] = 'DENIED') => {
      Object.assign(entry, { result, status_code: status, reason: redact(reason).slice(0, 200) });
      await deps.audit(entry);
      log('gateway', `${result} ${entry.client} -> ${entry.service} [${entry.purpose}] ${reason}`);
      return reply.code(status).header('x-road-error', type).send({ type, message: reason, detail: messageId });
    };

    // 1. Who is calling? Signature, freshness and replay are checked before anything else.
    const signature = verifySignedRequest(
      { method: req.method, path, headers: req.headers, body: req.rawBody },
      (id) => {
        const key = memberKey(deps.policy, id);
        return key ? deps.publicKeys.get(key) : undefined;
      },
      nonces,
    );
    if (!signature.ok) return refuse(401, 'Server.ClientProxy.AuthenticationFailed', signature.reason);
    perMember(client!);

    // 2. Is this allowed? Deny by default.
    if (!target) return refuse(404, 'Server.ClientProxy.UnknownService', 'unknown service');
    const requestedFields = signature.parts.requestedFields ? signature.parts.requestedFields.split(',') : [];
    const requestFields = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? Object.keys(req.body) : [];
    const decision = evaluate(deps.policy, { client: client!, service: target.service, purpose: signature.parts.purpose, requestedFields, requestFields });
    if (!decision.allowed) return refuse(403, 'Server.ServerProxy.AccessDenied', decision.reason);

    // 2b. Feature F: an EventNotification envelope, if the message carries one, must be well formed, name the real
    //     sender, and be about the same subject as the payload. It holds no personal data, so it is logged whole.
    const body = req.body as Record<string, unknown> | null;
    if (body && typeof body === 'object' && 'event' in body) {
      const parsed = eventEnvelope.safeParse(body.event);
      if (!parsed.success) return refuse(400, 'Server.ClientProxy.InvalidEvent', 'malformed event envelope');
      if (memberKey(deps.policy, parsed.data.source_id) !== client) return refuse(403, 'Server.ClientProxy.InvalidEvent', 'event source_id is not the sending member');
      if ('birth_event_id' in body && body.birth_event_id !== parsed.data.correlation_id) {
        return refuse(400, 'Server.ClientProxy.InvalidEvent', 'event correlation_id does not match the payload');
      }
      entry.event = canonical(parsed.data);
    }

    // 3. Forward to the provider, signed by the gateway so the provider knows it came through here.
    //    A connection that fails before anything was sent (the provider is still starting) is tried once more.
    //    A slow answer is not: the provider may already be working on it, and the caller retries anyway.
    const internal = `/internal/${target.code}`;
    let response: Response | undefined;
    let data: unknown;
    let timedOut = false;
    for (let attempt = 1; attempt <= 2 && !response; attempt++) {
      const headers = signedHeaders(deps.privateKey, {
        path: internal,
        client: headerClient,
        purpose: signature.parts.purpose,
        requestedFields,
        userId: signature.parts.userId,
        messageId,
        body: req.rawBody,
      });
      try {
        const res = await fetch(deps.urls[target.provider] + internal, { method: 'POST', headers, body: req.rawBody, signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS) });
        data = await res.json();
        response = res;
      } catch (error) {
        timedOut = (error as Error)?.name === 'TimeoutError';
        if (attempt === 2 || !connectionRefused(error)) break;
        await new Promise((r) => setTimeout(r, 300));
      }
    }
    if (!response) {
      return timedOut
        ? refuse(504, 'Server.ServerProxy.Timeout', `${target.provider} did not answer within ${PROVIDER_TIMEOUT_MS / 1000} s`, 'ERROR')
        : refuse(502, 'Server.ServerProxy.NetworkError', `${target.provider} is unreachable`, 'ERROR');
    }
    if (!response.ok) return refuse(response.status, 'Server.ServerProxy.ServiceFailed', `${target.provider} returned ${response.status}`, 'ERROR');

    // 4. Filter again, whatever the provider sent.
    const allowed = requestedFields.length ? requestedFields : decision.rule.response_fields;
    const filtered = filterFields(data, allowed);
    const answer = JSON.stringify(filtered.data);
    Object.assign(entry, { result: 'ALLOWED', status_code: 200, response_hash: sha256(answer), stripped_fields: filtered.stripped.join(', ') });
    await deps.audit(entry);

    return reply
      .header('x-road-service', serviceId)
      .header('x-road-request-hash', createHash('sha512').update(req.rawBody).digest('base64'))
      .header('content-type', 'application/json; charset=utf-8')
      .send(answer);
  });
}
