// Compact signed certificate payload for the QR code: BR1.<base64url JSON>.<Ed25519 signature>
import type { KeyObject } from 'node:crypto';
import { signText, verifyText } from './crypto.ts';

export type Certificate = { no: string; name: string; name_kh?: string; dob: string; commune: string; issued: string };

export function encodeCertificate(cert: Certificate, privateKey: KeyObject): string {
  const body = `BR1.${Buffer.from(JSON.stringify(cert)).toString('base64url')}`;
  return `${body}.${signText(privateKey, body)}`;
}

/** Returns the certificate only if the signature is valid. */
export function decodeCertificate(qr: string, publicKey: KeyObject): Certificate | null {
  const [prefix, payload, signature, extra] = qr.trim().split('.');
  if (prefix !== 'BR1' || !payload || !signature || extra !== undefined) return null;
  // Reject non-canonical base64url so that no edited string can pass.
  for (const part of [payload, signature]) {
    if (Buffer.from(part, 'base64url').toString('base64url') !== part) return null;
  }
  if (!verifyText(publicKey, `${prefix}.${payload}`, signature)) return null;
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Certificate;
}
