import { createHash, createHmac, createPrivateKey, createPublicKey, randomBytes, scryptSync, sign, timingSafeEqual, verify } from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/** Deterministic JSON: object keys sorted, so the same data always hashes the same way. */
export function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
}

export const sha256 = (data: string): string => createHash('sha256').update(data).digest('hex');

/**
 * Salted (keyed) hash of an identifier: the same ID always gives the same value, so records can be matched, but the ID
 * cannot be read back from it, nor guessed by hashing all 12-digit numbers without the secret.
 */
export const keyedHash = (secret: Buffer | string, value: string): string => createHmac('sha256', secret).update(value).digest('hex');

export const randomToken = (bytes = 32): string => randomBytes(bytes).toString('base64url');

export const signText = (key: KeyObject, text: string): string =>
  sign(null, Buffer.from(text), key).toString('base64url');

export function verifyText(key: KeyObject, text: string, signature: string): boolean {
  try {
    return verify(null, Buffer.from(text), key, Buffer.from(signature, 'base64url'));
  } catch {
    return false;
  }
}

export const loadPrivateKey = (file: string): KeyObject => createPrivateKey(readFileSync(file));

/** Loads every <name>.pem in a folder of public keys. */
export function loadPublicKeys(dir: string): Map<string, KeyObject> {
  const keys = new Map<string, KeyObject>();
  for (const file of readdirSync(dir)) {
    if (file.endsWith('.pem')) keys.set(file.slice(0, -4), createPublicKey(readFileSync(join(dir, file))));
  }
  return keys;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${scryptSync(password, salt, 32).toString('hex')}`;
}

export function checkPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  const actual = scryptSync(password, Buffer.from(salt, 'hex'), 32);
  return timingSafeEqual(actual, Buffer.from(hash, 'hex'));
}

/** A stable, valid UUIDv4-shaped id derived from a label (used only for mock seed data). */
export function seedUuid(label: string): string {
  const h = sha256(`born-registered:${label}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
