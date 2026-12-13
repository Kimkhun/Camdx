// Writes services/*/openapi.yaml and gateway/openapi.yaml. Exchange fields come straight from
// policies.yaml, so the documentation cannot drift from what is enforced.   npm run openapi
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { stringify } from 'yaml';
import { loadPolicy, xroadServiceId } from '../shared/src/policy.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const policy = loadPolicy(`${root}/deploy/policies.yaml`);

type Route = [method: 'get' | 'post', path: string, summary: string, body?: string[]];

const SERVICES: Record<string, { title: string; auth: string; routes: Route[] }> = {
  hospital: {
    title: 'Hospital system (MoH)',
    auth: 'Nurse session cookie br_nurse. Scope: own facility, own submissions.',
    routes: [
      ['post', '/api/hospital/login', 'Sign in', ['username', 'password']],
      ['get', '/api/hospital/me', 'Current session and CSRF token'],
      ['post', '/api/hospital/logout', 'Sign out'],
      ['get', '/api/hospital/villages', 'Village codes for the form'],
      ['post', '/api/hospital/verify-mother', 'e-KYC check of the mother with national-id: returns a score and the fields that differ, never the stored values (20 per nurse per hour)', ['national_id', 'first_name', 'last_name', 'dob']],
      ['get', '/api/hospital/demo-mothers', 'Demo mode only: demo mothers from the CamDX sandbox', []],
      ['post', '/api/hospital/birth-notice-lookup', 'Find a CamDX sandbox MOH birth notice naming the mother or father (link instead of a new person)', ['mother_national_id', 'father_national_id']],
      ['post', '/api/hospital/parent-links', 'Resolve verified MOI marriage, family links, and National ID addresses for mother/father IDs', ['mother_national_id', 'father_national_id']],
      ['post', '/api/hospital/births', 'Record a birth and send it to three agencies', ['submission_id', 'mother_national_id', 'mother_first_name', 'mother_last_name', 'mother_name_kh', 'mother_dob', 'mother_id_address', 'father_national_id', 'father_name', 'father_name_kh', 'father_id_address', 'baby_sex', 'born_at', 'weight_grams', 'baby_name', 'baby_name_kh', 'village_code', 'consent_given']],
      ['get', '/api/hospital/births', 'Births you sent today (IDs masked)'],
      ['post', '/api/hospital/births/{id}/retry', 'Retry failed deliveries'],
    ],
  },
  registry: {
    title: 'Civil registry (MoI / commune)',
    auth: 'Registrar cookie br_registrar (own commune), parent cookie br_parent (own children), or none for /public.',
    routes: [
      ['post', '/api/registry/staff/login', 'Registrar sign in', ['username', 'password']],
      ['get', '/api/registry/staff/me', 'Current session and CSRF token'],
      ['post', '/api/registry/staff/logout', 'Sign out'],
      ['get', '/api/registry/records', 'Inbox for your commune'],
      ['get', '/api/registry/records/{id}', 'One record (403 for another commune)'],
      ['get', '/api/registry/records/{id}/sandbox-checks', 'Document checklist from the CamDX sandbox MOI records (mother identity, residence, paternity, birth proof)'],
      ['get', '/api/registry/records/{id}/idpoor', 'Asks IDPoor live whether the registered baby is on the household IDPoor card'],
      ['post', '/api/registry/records/{id}/approve', 'Approve and issue certificate', ['documents_confirmed', 'manual_id_check_confirmed']],
      ['post', '/api/registry/records/{id}/needs-documents', 'Ask for documents', ['reason']],
      ['post', '/api/registry/records/{id}/revoke', 'Revoke a certificate', ['reason']],
      ['post', '/api/registry/records/{id}/reissue', 'Correct a revoked record and issue a new certificate', ['baby_name', 'baby_name_kh', 'baby_sex', 'date_of_birth', 'reason']],
      ['post', '/api/registry/records/{id}/retry-nsaf', 'Tell IDPoor and NSAF again that the birth is registered'],
      ['post', '/api/registry/parent/camdigikey/start', 'Mock CamDigiKey: create a 5-minute QR challenge'],
      ['post', '/api/registry/parent/camdigikey/approve', 'Demo mode only: bypass QR scan and sign in as a linked parent', ['challenge_id', 'national_id']],
      ['get', '/api/registry/parent/demo-accounts', 'Demo mode only: list demo parents (mothers and fathers) with sandbox family links'],
      ['post', '/api/registry/parent/start', 'Mock CamDigiKey: request a code', ['national_id']],
      ['post', '/api/registry/parent/verify', 'Mock CamDigiKey: confirm the code', ['challenge_id', 'otp']],
      ['get', '/api/registry/parent/me', 'Current parent session'],
      ['get', '/api/registry/parent/profile', 'Signed-in parent National ID profile and MOI/MOH family links'],
      ['post', '/api/registry/parent/logout', 'Sign out'],
      ['get', '/api/registry/parent/children', 'Own children and certificates (both linked parents)'],
      ['post', '/api/registry/parent/children/{id}/confirm', 'Confirm the current birth details as a linked parent', ['confirmation_token']],
      ['get', '/api/registry/parent/children/{id}/family-package', 'Family Package status'],
      ['get', '/api/registry/parent/children/{id}/access-log', 'Who viewed this record'],
      ['post', '/api/registry/parent/children/{id}/name', 'Add a missing name (Latin and optional Khmer)', ['name', 'name_kh']],
      ['post', '/api/registry/public/verify', 'Verify a certificate QR', ['qr']],
      ['get', '/api/registry/public/statistics', 'Counts by commune, small numbers hidden'],
    ],
  },
  nsaf: {
    title: 'NSAF Family Package',
    auth: 'NSAF officer cookie br_nsaf.',
    routes: [
      ['post', '/api/nsaf/login', 'Sign in', ['username', 'password']],
      ['get', '/api/nsaf/me', 'Current session and CSRF token'],
      ['post', '/api/nsaf/logout', 'Sign out'],
      ['get', '/api/nsaf/cases', 'Eligible babies (mother ID masked)'],
      ['post', '/api/nsaf/cases/{id}/pay', 'Confirm enrolment and mark paid (demo)'],
    ],
  },
  'national-id': { title: 'National ID check (MoI)', auth: 'No human API.', routes: [] },
  idpoor: { title: 'IDPoor (MoP)', auth: 'No human API.', routes: [] },
};

const object = (fields: string[]) => ({ type: 'object', additionalProperties: false, properties: Object.fromEntries(fields.map((f) => [f, {}])) });
const json = (schema: object) => ({ required: true, content: { 'application/json': { schema } } });
const idParameter = (path: string) => (path.includes('{id}') ? { parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }] } : {});

for (const [name, service] of Object.entries(SERVICES)) {
  const paths: Record<string, any> = {};
  for (const [method, path, summary, body] of service.routes) {
    paths[path] ??= {};
    paths[path][method] = { summary, tags: ['people'], ...idParameter(path), ...(body ? { requestBody: json(object(body)) } : {}), responses: { '200': { description: 'OK' }, '401': { description: 'Not signed in' }, '403': { description: 'Not allowed' } } };
  }
  const exposed = new Map(policy.rules.filter((r) => r.service.startsWith(`${name}/`)).map((r) => [r.service, policy.rules.filter((x) => x.service === r.service)]));
  for (const [serviceName, rules] of exposed) {
    paths[`/internal/${serviceName.slice(name.length + 1)}`] = {
      post: {
        summary: `Exchange service ${serviceName}`,
        description: `Reachable only through the gateway (signature checked). Callers: ${rules.map((r) => `${r.client} [${r.purposes.join(', ')}] receives ${r.response_fields.join(', ')}`).join('; ')}`,
        tags: ['exchange'],
        requestBody: json(object([...new Set(rules.flatMap((r) => r.request_fields))])),
        responses: { '200': { description: 'Only the fields the policy allows' }, '401': { description: 'Not signed by the gateway' }, '403': { description: 'Policy does not allow it' } },
      },
    };
  }
  const doc = { openapi: '3.0.3', info: { title: service.title, version: '1.0.0', description: `Prototype with mock data. ${service.auth} State-changing requests need the X-CSRF-Token header.` }, paths };
  writeFileSync(`${root}/services/${name}/openapi.yaml`, stringify(doc, { lineWidth: 110 }));
}

// ───────── Gateway ─────────
const header = (name: string, description: string, required = true) => ({ name, in: 'header', required, description, schema: { type: 'string' } });
const gatewayPaths: Record<string, any> = {};
for (const rule of policy.rules) {
  const path = `/r1/${xroadServiceId(policy, rule.service)}`;
  gatewayPaths[path] ??= {
    post: {
      summary: rule.service,
      parameters: [
        header('X-Road-Client', 'Calling member identifier'),
        header('X-Purpose-Code', 'Why the data is needed'),
        header('X-Road-Id', 'Message UUID'),
        header('X-Road-UserId', 'Person or role that triggered the call', false),
        header('X-Requested-Fields', 'Comma-separated response fields', false),
        header('X-BR-Timestamp', 'Unix milliseconds; rejected after 60 s'),
        header('X-BR-Nonce', 'Single use'),
        header('X-BR-Signature', 'Ed25519 signature, base64url'),
      ],
      requestBody: json(object([...new Set(policy.rules.filter((r) => r.service === rule.service).flatMap((r) => r.request_fields))])),
      responses: { '200': { description: 'Filtered response' }, '401': { description: 'Bad signature, stale or replayed' }, '403': { description: 'Denied by policy' }, '429': { description: 'Rate limited' }, '502': { description: 'Provider unreachable' } },
    },
  };
}
for (const [method, path, summary, body] of [
  ['post', '/api/gateway/login', 'Exchange admin sign in', ['username', 'password']],
  ['get', '/api/gateway/audit', 'Audit metadata and event envelopes (never payloads)'],
  ['get', '/api/gateway/data-sources', 'CamDX sandbox status per agency system (counts and times only)'],
  ['get', '/api/gateway/policy', 'The loaded access policy'],
  ['post', '/api/gateway/verify-integrity', 'Recompute the hash chain'],
  ['post', '/api/gateway/demo/attempt', 'Demo: NSAF tries something it may not', ['scenario']],
  ['post', '/api/gateway/demo/tamper', 'Demo: edit a log entry behind the gateway'],
  ['post', '/api/gateway/demo/reset', 'Demo: reseed everything'],
] as Route[]) {
  gatewayPaths[path] = { [method]: { summary, tags: ['console'], ...(body ? { requestBody: json(object(body)) } : {}), responses: { '200': { description: 'OK' }, '401': { description: 'Not signed in' } } } };
}
writeFileSync(`${root}/gateway/openapi.yaml`, stringify({ openapi: '3.0.3', info: { title: 'Born Registered exchange gateway (mini CamDX, prototype)', version: '1.0.0' }, paths: gatewayPaths }, { lineWidth: 110 }));
console.log('openapi specs written');
