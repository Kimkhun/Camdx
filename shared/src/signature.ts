// System-to-system request signing (Ed25519), used client -> gateway and gateway -> provider.
import { randomUUID } from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import { sha256, signText, verifyText } from './crypto.ts';

export const MAX_AGE_MS = 60_000;

export type SignedParts = {
  method: string;
  path: string;
  client: string;
  purpose: string;
  requestedFields: string;
  userId: string;
  messageId: string;
  timestamp: string;
  nonce: string;
  body: string;
};

export const signingString = (p: SignedParts): string =>
  [p.method.toUpperCase(), p.path, p.client, p.purpose, p.requestedFields, p.userId, p.messageId, p.timestamp, p.nonce, sha256(p.body)].join('\n');

export function signedHeaders(
  key: KeyObject,
  input: { method?: string; path: string; client: string; purpose?: string; requestedFields?: string[]; userId?: string; messageId?: string; body: string; now?: number; nonce?: string },
): Record<string, string> {
  const parts: SignedParts = {
    method: input.method ?? 'POST',
    path: input.path,
    client: input.client,
    purpose: input.purpose ?? '',
    requestedFields: (input.requestedFields ?? []).join(','),
    userId: input.userId ?? '',
    messageId: input.messageId ?? randomUUID(),
    timestamp: String(input.now ?? Date.now()),
    nonce: input.nonce ?? randomUUID(),
    body: input.body,
  };
  return {
    'content-type': 'application/json',
    'x-road-client': parts.client,
    'x-road-id': parts.messageId,
    'x-road-userid': parts.userId,
    'x-purpose-code': parts.purpose,
    'x-requested-fields': parts.requestedFields,
    'x-br-timestamp': parts.timestamp,
    'x-br-nonce': parts.nonce,
    'x-br-signature': signText(key, signingString(parts)),
  };
}

/** Remembers nonces for the freshness window so a captured request cannot be replayed. */
export class NonceStore {
  #seen = new Map<string, number>();

  /** Returns false if this nonce was already used. */
  use(nonce: string, now = Date.now()): boolean {
    for (const [n, expires] of this.#seen) {
      if (expires > now) break; // Map keeps insertion order, which is expiry order
      this.#seen.delete(n);
    }
    if (this.#seen.has(nonce)) return false;
    this.#seen.set(nonce, now + 2 * MAX_AGE_MS);
    return true;
  }
}

export type VerifyResult = { ok: true; parts: SignedParts } | { ok: false; reason: string };

export function verifySignedRequest(
  req: { method: string; path: string; headers: Record<string, unknown>; body: string },
  keyFor: (client: string) => KeyObject | undefined,
  nonces: NonceStore,
  now = Date.now(),
): VerifyResult {
  const h = (name: string) => {
    const v = req.headers[name];
    return typeof v === 'string' ? v : '';
  };
  const parts: SignedParts = {
    method: req.method,
    path: req.path,
    client: h('x-road-client'),
    purpose: h('x-purpose-code'),
    requestedFields: h('x-requested-fields'),
    userId: h('x-road-userid'),
    messageId: h('x-road-id'),
    timestamp: h('x-br-timestamp'),
    nonce: h('x-br-nonce'),
    body: req.body,
  };
  const signature = h('x-br-signature');
  if (!parts.client || !signature || !parts.nonce || !parts.timestamp) return { ok: false, reason: 'missing signature headers' };
  const key = keyFor(parts.client);
  if (!key) return { ok: false, reason: 'unknown member' };
  if (!verifyText(key, signingString(parts), signature)) return { ok: false, reason: 'bad signature' };
  const age = now - Number(parts.timestamp);
  if (!Number.isFinite(age) || Math.abs(age) > MAX_AGE_MS) return { ok: false, reason: 'stale timestamp (older than 60 s)' };
  if (!nonces.use(`${parts.client}|${parts.nonce}`, now)) return { ok: false, reason: 'replayed nonce' };
  return { ok: true, parts };
}
