// The mini exchange: authenticate the calling system, check the policy, forward, filter, log.
// It carries data and never stores it — the audit log holds only metadata and hashes.
import { randomUUID, createHash } from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { AuditData } from '../../shared/src/audit.ts';
import { sha256 } from '../../shared/src/crypto.ts';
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

    // 3. Forward to the provider, signed by the gateway so the provider knows it came through here.
    const internal = `/internal/${target.code}`;
    const headers = signedHeaders(deps.privateKey, {
      path: internal,
      client: headerClient,
      purpose: signature.parts.purpose,
      requestedFields,
      userId: signature.parts.userId,
      messageId,
      body: req.rawBody,
    });
    let response: Response;
    let data: unknown;
    try {
      response = await fetch(deps.urls[target.provider] + internal, { method: 'POST', headers, body: req.rawBody, signal: AbortSignal.timeout(6000) });
      data = await response.json();
    } catch {
      return refuse(502, 'Server.ServerProxy.NetworkError', `${target.provider} is unreachable`, 'ERROR');
    }
    if (!response.ok) return refuse(response.status, 'Server.ServerProxy.ServiceFailed', `${target.provider} returned ${response.status}`, 'ERROR');

    // 4. Filter again, whatever the provider sent.
    const allowed = requestedFields.length ? requestedFields : decision.rule.response_fields;
    const filtered = filterFields(data, allowed);
    const body = JSON.stringify(filtered.data);
    Object.assign(entry, { result: 'ALLOWED', status_code: 200, response_hash: sha256(body), stripped_fields: filtered.stripped.join(', ') });
    await deps.audit(entry);

    return reply
      .header('x-road-service', serviceId)
      .header('x-road-request-hash', createHash('sha512').update(req.rawBody).digest('base64'))
      .header('content-type', 'application/json; charset=utf-8')
      .send(body);
  });
}
