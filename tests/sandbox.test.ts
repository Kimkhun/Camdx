import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createSandboxCache } from '../shared/src/sandbox/cache.ts';
import { SandboxError, sandboxClient } from '../shared/src/sandbox/client.ts';
import { documentCheckOf, eligibilityOf, recordStatusOf, sameName, sexOf } from '../shared/src/sandbox/mapping.ts';

const TOKEN = 'camdx_TEST-token-should-never-leak';
const noWait = async () => {};

/** A fake sandbox. `handler` returns [status, body] for each request. */
async function fakeSandbox(handler: (url: URL, n: number) => [number, unknown]) {
  const requests: { url: URL; auth: string | undefined }[] = [];
  const server = createServer((req, res) => {
    const url = new URL(req.url!, 'http://x');
    requests.push({ url, auth: req.headers.authorization });
    const [status, body] = handler(url, requests.length);
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { baseUrl, requests, close: () => new Promise((r) => server.close(r)) };
}

/** Captures console.log output while fn runs. */
async function captureLogs(fn: () => Promise<unknown>): Promise<string> {
  const lines: string[] = [];
  const original = console.log;
  console.log = (...args: unknown[]) => lines.push(args.join(' '));
  try {
    await fn().catch(() => {});
  } finally {
    console.log = original;
  }
  return lines.join('\n');
}

const page = (all: unknown[], url: URL) => {
  const limit = Number(url.searchParams.get('limit') ?? 100);
  const offset = Number(url.searchParams.get('offset') ?? 0);
  return { items: all.slice(offset, offset + limit), total: all.length, limit, offset };
};

test('pagination fetches every record when total > 100', async () => {
  const people = Array.from({ length: 250 }, (_, i) => ({ id: `PERSON-${String(i + 1).padStart(4, '0')}` }));
  const sb = await fakeSandbox((url) => [200, page(people, url)]);
  try {
    const client = sandboxClient({ baseUrl: sb.baseUrl, token: TOKEN, service: 'test', sleep: noWait });
    const all = await client.listAll<{ id: string }>('/moi/open-api/v1/people');
    assert.equal(all.length, 250);
    assert.equal(new Set(all.map((p) => p.id)).size, 250);
    assert.deepEqual(sb.requests.map((r) => r.url.searchParams.get('offset')), ['0', '100', '200']);
    assert.ok(sb.requests.every((r) => r.url.searchParams.get('limit') === '100'));
    assert.ok(sb.requests.every((r) => r.auth === `Bearer ${TOKEN}`));
  } finally {
    await sb.close();
  }
});

test('an undocumented filter is refused before anything is sent (the API would answer 400)', async () => {
  const sb = await fakeSandbox(() => [200, { items: [], total: 0, limit: 100, offset: 0 }]);
  try {
    const client = sandboxClient({ baseUrl: sb.baseUrl, token: TOKEN, service: 'test', sleep: noWait });
    await assert.rejects(client.list('/moi/open-api/v1/people', { document_ref: 'DOC-0001' }), /does not accept the filter/);
    await client.list('/moi/open-api/v1/people/PERSON-0001/civil-records', { record_type: 'MARRIAGE' });
    assert.equal(sb.requests.length, 1);
  } finally {
    await sb.close();
  }
});

test('retries a 503 and succeeds; never retries a 400; logs correlation_id', async () => {
  const sb = await fakeSandbox((url, n) => {
    if (url.pathname.endsWith('/people')) return n === 1 ? [503, { code: 503, message: 'busy', correlation_id: 'c-1' }] : [200, { items: [], total: 0, limit: 100, offset: 0 }];
    return [400, { code: 400, message: 'bad filter', correlation_id: 'c-400' }];
  });
  try {
    const client = sandboxClient({ baseUrl: sb.baseUrl, token: TOKEN, service: 'test', sleep: noWait });
    const logs = await captureLogs(async () => {
      await client.list('/moi/open-api/v1/people');
      await assert.rejects(client.list('/moh/open-api/v1/facilities'), (e: SandboxError) => e.status === 400 && e.correlationId === 'c-400');
    });
    assert.equal(sb.requests.length, 3, '2 for people (503 then 200), 1 for facilities (400, not retried)');
    assert.match(logs, /correlation_id c-1/);
    assert.match(logs, /correlation_id c-400/);
  } finally {
    await sb.close();
  }
});

test('sandbox down → cache stays inactive (local mocks), start() does not throw', async () => {
  const client = sandboxClient({ baseUrl: 'http://127.0.0.1:1', token: TOKEN, service: 'test', sleep: noWait, timeoutMs: 500 });
  const cache = createSandboxCache({ client, service: 'test', collections: ['people'] });
  await captureLogs(() => cache.start());
  cache.stop();
  assert.equal(cache.active(), false);
  const s = cache.status();
  assert.equal(s.data_source, 'local');
  assert.equal(s.online, false);
  assert.ok(s.last_error);
  assert.deepEqual(cache.data(), {});
});

test('a failed refresh keeps the last good copy, marked offline', async () => {
  let up = true;
  const sb = await fakeSandbox((url) => (up ? [200, page([{ id: 'PERSON-0001' }], url)] : [503, { code: 503, message: 'down', correlation_id: 'c' }]));
  try {
    const client = sandboxClient({ baseUrl: sb.baseUrl, token: TOKEN, service: 'test', sleep: noWait });
    const cache = createSandboxCache({ client, service: 'test', collections: ['people'] });
    await captureLogs(() => cache.refresh());
    up = false;
    await captureLogs(() => cache.refresh());
    assert.equal(cache.active(), true);
    assert.equal(cache.status().online, false);
    assert.equal(cache.data().people?.length, 1);
  } finally {
    await sb.close();
  }
});

test('national ID index finds a document by document_ref, whatever its status', async () => {
  const docs = [
    { id: 'IDENTITY-DOCUMENT-0001', person_id: 'PERSON-0001', document_type: 'NATIONAL_ID', document_ref: 'DOC-0001', status: 'LOST' },
    { id: 'IDENTITY-DOCUMENT-0002', person_id: 'PERSON-0002', document_type: 'NATIONAL_ID', document_ref: 'DOC-0002', status: 'VALID' },
    { id: 'IDENTITY-DOCUMENT-0003', person_id: 'PERSON-0002', document_type: 'FAMILY_BOOK', document_ref: 'DOC-0100', status: 'VALID' },
  ];
  const sb = await fakeSandbox((url) => [200, page(url.pathname.endsWith('identity-documents') ? docs : [], url)]);
  try {
    const client = sandboxClient({ baseUrl: sb.baseUrl, token: TOKEN, service: 'test', sleep: noWait });
    const cache = createSandboxCache({ client, service: 'test', collections: ['identityDocuments', 'people'] });
    await captureLogs(() => cache.refresh());
    assert.equal(cache.nationalIdDocument('doc-0001 ')?.status, 'LOST');
    assert.equal(cache.nationalIdDocument('DOC-0002')?.person_id, 'PERSON-0002');
    assert.equal(cache.nationalIdDocument('DOC-0100'), undefined, 'a family book is not a national ID');
  } finally {
    await sb.close();
  }
});

test('mappings', () => {
  assert.equal(sexOf({ gender: 'F' }), 'female');
  assert.equal(sexOf({ gender: 'M' }), 'male');
  assert.equal(sexOf({ gender: 'UNSPECIFIED' }), 'unspecified');
  assert.equal(sameName('  Socheata ', 'SOCHEATA'), true);
  assert.equal(sameName('', ''), false);
  assert.equal(recordStatusOf('PENDING', 'waiting_for_name'), 'waiting_for_name');
  assert.equal(recordStatusOf('REGISTERED'), 'registered');
  assert.deepEqual(documentCheckOf({ status: 'LOST' }), { ok: false, icon: '⚠️', reason: 'lost' });
  assert.equal(documentCheckOf({ status: 'VALID' }).ok, true);
});

test('coverage: ELIGIBLE but expired → not eligible; PENDING → check pending', () => {
  assert.equal(eligibilityOf({ status: 'ELIGIBLE', valid_until: '2026-12-01' }, '2026-12-12'), 'not_eligible');
  assert.equal(eligibilityOf({ status: 'ELIGIBLE', valid_until: '2027-11-25' }, '2026-12-12'), 'eligible');
  assert.equal(eligibilityOf({ status: 'ELIGIBLE' }, '2026-12-12'), 'eligible');
  assert.equal(eligibilityOf({ status: 'EXPIRED' }, '2026-12-12'), 'not_eligible');
  assert.equal(eligibilityOf({ status: 'PENDING' }, '2026-12-12'), 'check_pending');
  assert.equal(eligibilityOf({ status: 'UNKNOWN' }, '2026-12-12'), 'check_pending');
});

test('the token never appears in logs, even on errors', async () => {
  const sb = await fakeSandbox(() => [500, { code: 500, message: `echo Bearer ${TOKEN}`, correlation_id: 'c' }]);
  try {
    const client = sandboxClient({ baseUrl: sb.baseUrl, token: TOKEN, service: 'test', sleep: noWait });
    const logs = await captureLogs(() => client.list('/moi/open-api/v1/people'));
    assert.ok(logs.length > 0);
    assert.ok(!logs.includes(TOKEN), 'token leaked into a log line');
  } finally {
    await sb.close();
  }
});

test('the token is never in the frontend source or bundle', () => {
  const root = fileURLToPath(new URL('../web/', import.meta.url));
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules') continue;
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx|js|mjs|html|json|css)$/.test(name)) files.push(p);
    }
  };
  walk(root);
  const realToken = process.env.SANDBOX_TOKEN;
  for (const f of files) {
    const text = readFileSync(f, 'utf8');
    assert.ok(!/camdx_[A-Za-z0-9_-]{10,}/.test(text), `${f} contains something that looks like a sandbox token`);
    assert.ok(!text.includes('SANDBOX_TOKEN'), `${f} mentions SANDBOX_TOKEN: the web app must never read it`);
    if (realToken) assert.ok(!text.includes(realToken), `${f} contains the real token`);
  }
  if (existsSync(join(root, 'dist'))) assert.ok(files.some((f) => f.includes('dist')), 'built bundle checked too');
});
