# Security design

Prototype with mock data only. This page says what is enforced, where, and what we simplified.

## 1. Principles and where they are enforced

| Principle | How | Code |
|---|---|---|
| Deny by default | A call passes only if a rule matches caller, service, purpose and every field | `shared/src/policy.ts`, `deploy/policies.yaml` |
| Data stays with its owner | One database and one DB user per system; `CONNECT` revoked from `PUBLIC`; one Docker network per agency | `deploy/init.sql`, `deploy/docker-compose.yml` |
| Field minimisation, outbound | The gateway rejects a request body containing a field the rule does not list | `gateway/src/core.ts` |
| Field minimisation, inbound | The provider filters its own response, then the gateway filters again | `shared/src/member.ts`, `gateway/src/core.ts` |
| Purpose on every request | `X-Purpose-Code` is signed and must be granted for that caller and service | `policy.ts` |
| Log everything, store nothing sensitive | Audit holds caller, service, purpose, result, reason and SHA-256 hashes; ID-like numbers redacted | `core.ts`, `shared/src/mask.ts` |
| Tamper-evident audit | Each entry stores the previous entry's hash; DB user may only `INSERT`/`SELECT` | `shared/src/audit.ts`, `init.sql` |
| No personal data in URLs | Paths carry UUIDs only; lookups by national ID are `POST` bodies | all services |
| Secrets in environment | `.env` (git-ignored); keys generated into volumes, never committed | `.env.example`, `deploy/setup-keys.ts` |
| Input validation | zod schemas with unknown keys rejected; parameterised SQL only; 32 KiB body limit | every route |
| Rate limiting | Gateway (per member and source), logins, parent codes, public verifier | `shared/src/http.ts` |

## 2. System-to-system calls

### Request

```
POST /r1/KH-DEMO/GOV/MOP/idpoor/households/check
X-Road-Client:      KH-DEMO/GOV/NSAF/family-package
X-Road-Id:          <uuid>
X-Road-UserId:      <system or portal user that triggered it>
X-Purpose-Code:     FAMILY_PACKAGE_ELIGIBILITY
X-Requested-Fields: status                     (optional)
X-BR-Timestamp:     <unix ms>
X-BR-Nonce:         <uuid>
X-BR-Signature:     base64url(Ed25519(signing string))
```

The signing string is the newline-joined list: method, path, client, purpose, requested fields, user id,
message id, timestamp, nonce, SHA-256(body). Changing any of them breaks the signature.

### Gateway checks, in order
1. Known member and valid signature with that member's public key.
2. Timestamp within 60 seconds.
3. Nonce not seen before.
4. Service exists.
5. Policy: caller → service → purpose → requested fields → body fields.
6. Forward to the provider, **re-signed with the gateway key**. The provider rejects anything not signed by the gateway, then checks the policy again.
7. Filter the response and write the audit entry.

Every refusal is logged with its reason and returned as `{type, message, detail}` with an `X-Road-Error` header.

## 3. What we took from X-Road, and what we simplified

Checked against the [X-Road Message Protocol for REST](https://docs.x-road.global/Protocols/pr-rest_x-road_message_protocol_for_rest.html).

| Followed | Simplified or different |
|---|---|
| `/r1/{instance}/{class}/{member}/{subsystem}/{service…}` | One central gateway. Real X-Road has a **Security Server at each member**, talking peer to peer |
| `X-Road-Client`, `X-Road-Id`, `X-Road-UserId`, `X-Road-Service` | Real X-Road signs and verifies between Security Servers with X.509 certificates over mutual TLS; we sign HTTP requests with raw Ed25519 keys |
| `X-Road-Error` with `{type, message, detail}` | Our error `type` strings are modelled on X-Road's, not a complete set |
| `X-Road-Request-Hash` (SHA-512) in responses | Ours hashes the body only; real X-Road hashes headers and body, and the consumer side verifies it |
| Synchronous request/response, payloads not stored | No central server, no global configuration, no OCSP, no timestamping authority, no message-log archiving |
| Access rights per client and service | **Purpose codes, field lists and `X-BR-*` headers are our own additions**, not part of X-Road |

We do not claim to be CamDX. The goal was to make our services easy to place behind real Security Servers.

## 4. People

| Role | Scope (checked on the server) | Sees | Never sees |
|---|---|---|---|
| Nurse | own facility, own submissions | the birth she entered; mother's ID while entering, masked after | other facilities, IDPoor, NSAF, registry decisions beyond delivery |
| Commune registrar | own commune | full record and parents' identity; ID shown until approval, masked after | other communes (403), poverty status, payments |
| NSAF officer | national queue, eligible cases only | baby reference, birth date, commune, eligible, registration, payment | names, address, full ID, medical data, poor/vulnerable category |
| Health officer | own province | baby reference, birth date, sex, facility, vaccines | names, parents, IDs, benefits |
| Parent | own children | own certificate, package status, access log | anyone else (403) |
| Exchange admin | gateway | metadata and policy | payloads (they are never stored) |
| Public verifier | — | valid/invalid, name, birth date, commune | everything else |

**Sessions:** 15-minute absolute lifetime, random 256-bit token stored only as a hash, `HttpOnly`,
`SameSite=Strict` cookie (`Secure` when `COOKIE_SECURE=true`). State-changing requests need the
`X-CSRF-Token` header. Only `application/json` bodies are accepted. Passwords are stored with scrypt.

**Parent sign-in** is a **mock** of CamDigiKey: the ID is checked with the national-id service, then a
6-digit code (5-minute expiry, 5 attempts) is shown on screen in demo mode.

## 5. Certificates

The QR holds `BR1.<certificate number, name, birth date, commune code, issue date>.<signature>`, signed
with a registry **certificate key** that is separate from its exchange key. The verifier checks the
signature **and** asks the registry whether the certificate is still in force, so revocation works.

## 6. Transparency

Each agency keeps its own access log (receipt, checks, officer views). The parent portal collects them
through the exchange, each agency answering only `action, actor, purpose, time`. Officer screens that
refresh repeatedly record one entry per 10 minutes.

## 7. Containers and network

Non-root user, read-only filesystem, all Linux capabilities dropped, `no-new-privileges`. Only the web
container publishes a port, bound to `127.0.0.1` by default. It forwards `/api/…` only, so `/r1` and
`/internal` cannot be reached from a browser. Each service can mount only its own private key.

## 8. Known limitations (say these before a judge does)

- **No TLS** between containers or to the browser. Production needs TLS everywhere (X-Road uses mutual TLS).
- **Keys are files** in Docker volumes. Production: HSM, rotation, revocation.
- **Nonce store and rate limits are in memory**: one gateway instance only, and they reset on restart.
- **Hash chain without an external anchor**: editing or deleting a middle entry is detected, but an attacker with database admin rights could rewrite the whole chain or cut off the newest entries. Next step: sign or publish the latest hash regularly.
- **The audit write happens after the provider has answered**; a crash in between would leave a call unlogged. Production should log the request before forwarding.
- **The database admin** can read every database. Production separates agencies physically.
- **One policy file** is mounted into every service. In reality each provider owns its own access rights.
- **Web proxy and database** sit on every agency network. Services still need a session or a gateway signature, but production would use real network boundaries.
- **National IDs are stored as plain text** inside the owning services; production would encrypt them at rest.
- **Identity lookups can be probed.** A signed-in nurse can check any ID, and parent sign-in answers differently for an unknown ID. Both are rate limited and logged; production needs real CamDigiKey and alerting on unusual volumes.
- **Demo features** (on-screen codes, reset, tamper, attack scenarios, shared demo password) are switched by `DEMO_MODE` and must not exist in production. The two demo SQL functions in `init.sql` would be removed.
- **Prefilled sign-in in demo mode.** With `DEMO_MODE=true` the web server answers `/demo.json` with the shared demo password so sign-in forms open filled in, and forms open with demo records. Anyone who can reach the page can read that password, which is acceptable only because every account and record is mock. With `DEMO_MODE` off (the compose default) `/demo.json` returns `{"demo":false}` and nothing is filled in. The server-side checks are the same either way: the password is still checked, sessions still expire, and the consent box is never ticked in advance.
