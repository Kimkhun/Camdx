export const MAX_QR_IMAGE_BYTES = 15 * 1024 * 1024;

export type QrImageValidationResult =
  | { ok: true }
  | { ok: false; reason: 'unsupported_type' | 'file_too_large' };

export function validateQrImageFile(file: { type: string; size: number }): QrImageValidationResult {
  if (!file.type || !file.type.startsWith('image/')) {
    return { ok: false, reason: 'unsupported_type' };
  }
  if (file.size > MAX_QR_IMAGE_BYTES) {
    return { ok: false, reason: 'file_too_large' };
  }
  return { ok: true };
}

export function normalizeQrPayload(raw: string): string {
  return raw.trim();
}
