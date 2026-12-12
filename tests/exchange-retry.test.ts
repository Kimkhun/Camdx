import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { exchangeClient, retryable } from '../shared/src/member.ts';
import type { Member } from '../shared/src/member.ts';
import { loadPolicy } from '../shared/src/policy.ts';

const policy = loadPolicy(fileURLToPath(new URL('../deploy/policies.yaml', import.meta.url)));
const { privateKey } = generateKeyPairSync('ed25519');
const member: Member = { name: 'hospital', id: policy.members.hospital.id, policy, privateKey, publicKeys: new Map() };
const noWait = async () => {};

/** A fake gateway that answers with the given status codes in turn, and records each request's nonce. */
async function fakeGateway(statuses: number[]) {
  const nonces: string[] = [];
  const server = createServer((req, res) => {
    nonces.push(String(req.headers['x-br-nonce']));
    const status = statuses[Math.min(nonces.length - 1, statuses.length - 1)];
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(status === 200 ? { received: true } : { message: `failed ${status}` }));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  process.env.GATEWAY_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { nonces, close: () => new Promise((r) => server.close(r)) };
}

test('only "no answer" and gateway/provider unavailability are retried, never a refusal', () => {
  for (const s of [0, 502, 503, 504]) assert.equal(retryable(s), true, String(s));
  for (const s of [400, 401, 403, 404, 409, 429, 500]) assert.equal(retryable(s), false, String(s));
});

test('a first call that fails (cold start) succeeds on the second try, signed afresh', async () => {
  const gw = await fakeGateway([502, 200]);
  try {
    const result = await exchangeClient(member, noWait)('nsaf/registration-confirmed', { birth_event_id: 'x' }, { purpose: 'FAMILY_PACKAGE_ELIGIBILITY' });
    assert.equal(result.ok, true);
    assert.equal(gw.nonces.length, 2);
    assert.notEqual(gw.nonces[0], gw.nonces[1], 'a retry must not reuse the nonce, or the gateway refuses it as a replay');
  } finally {
    await gw.close();
  }
});

test('gives up after 3 tries and reports the last error', async () => {
  const gw = await fakeGateway([502]);
  try {
    const result = await exchangeClient(member, noWait)('nsaf/registration-confirmed', {}, { purpose: 'FAMILY_PACKAGE_ELIGIBILITY' });
    assert.equal(result.ok, false);
    assert.equal(result.status, 502);
    assert.equal(gw.nonces.length, 3);
  } finally {
    await gw.close();
  }
});

test('a 403 policy refusal is not retried', async () => {
  const gw = await fakeGateway([403]);
  try {
    const result = await exchangeClient(member, noWait)('nsaf/registration-confirmed', {}, { purpose: 'FAMILY_PACKAGE_ELIGIBILITY' });
    assert.equal(result.status, 403);
    assert.equal(gw.nonces.length, 1);
  } finally {
    await gw.close();
  }
});

test('waits 0.5 s then 1.5 s between tries', async () => {
  const gw = await fakeGateway([503]);
  const waits: number[] = [];
  try {
    await exchangeClient(member, async (ms) => void waits.push(ms))('nsaf/registration-confirmed', {}, { purpose: 'FAMILY_PACKAGE_ELIGIBILITY' });
    assert.deepEqual(waits, [500, 1500]);
  } finally {
    await gw.close();
  }
});
