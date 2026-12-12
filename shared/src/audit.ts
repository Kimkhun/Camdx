// Tamper-evident audit log: every entry carries the hash of the one before it.
import { canonical, sha256 } from './crypto.ts';

export const GENESIS = '0'.repeat(64);

export type AuditData = {
  ts: string;
  message_id: string;
  client: string;
  service: string;
  purpose: string;
  user_id: string;
  result: 'ALLOWED' | 'DENIED' | 'ERROR';
  status_code: number;
  reason: string;
  request_hash: string;
  response_hash: string;
  stripped_fields: string;
  /**
   * Feature F: the EventNotification envelope carried by the message, as canonical JSON ('' when there was none).
   * Together with request_hash (the hash of the payload) it is all the exchange keeps about a message.
   */
  event?: string;
};

export type AuditEntry = AuditData & { seq: number; prev_hash: string; entry_hash: string };

export function entryHash(entry: Omit<AuditEntry, 'entry_hash'>): string {
  const { entry_hash: _ignored, event, ...rest } = entry as AuditEntry;
  // Entries written before envelopes existed have no event: hash them exactly as they were hashed then.
  return sha256(canonical(event ? { ...rest, event } : rest));
}

export function chainEntry(data: AuditData, previous: { seq: number; entry_hash: string } | undefined): AuditEntry {
  const entry = { ...data, seq: (previous?.seq ?? 0) + 1, prev_hash: previous?.entry_hash ?? GENESIS };
  return { ...entry, entry_hash: entryHash(entry) };
}

export type ChainReport = { intact: boolean; count: number; broken_at?: number; problem?: string };

/** Entries must be ordered by seq ascending. */
export function verifyChain(entries: AuditEntry[]): ChainReport {
  let previous = GENESIS;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const fail = (problem: string): ChainReport => ({ intact: false, count: entries.length, broken_at: e.seq, problem });
    if (e.seq !== i + 1) return fail('an entry is missing or out of order');
    if (e.prev_hash !== previous) return fail('link to the previous entry does not match');
    if (entryHash(e) !== e.entry_hash) return fail('contents were changed after it was written');
    previous = e.entry_hash;
  }
  return { intact: true, count: entries.length };
}
