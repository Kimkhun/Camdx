# Born Registered — system report

How the whole prototype works, from the screen down to the database.
Everything is mock data and none of the systems is real.

---

## 1. In one paragraph

A nurse records a birth once and checks the mother's ID. The hospital sends its notice of live birth through a
small exchange modelled on X-Road (the technology under CamDX) to the commune civil registry, and to no one else:
a notice is not a certificate. A registrar checks and approves; the registry issues a certificate signed as a QR
code. Only then does it tell IDPoor (which confirms the registration and adds the baby to the household if it is
IDPoor, using live CamDX sandbox coverage) and NSAF (which asks IDPoor yes/no and can then pay). The mother signs in
on her phone to see the certificate, the benefit status and who used her child's record.

## 2. The parts

| Part | Plays the role of | Port (internal) | Database | Owns |
|---|---|---|---|---|
| `web` | The portals | 8080 → laptop 8088 | none | React app, forwards `/api/*` |
| `gateway` | CamDX / X-Road | 4000 | `gateway_db` | policy, audit log, console login |
| `hospital` | MoH hospital system | 4001 | `hospital_db` | births, delivery status, nurses |
| `registry` | MoI commune civil registry | 4002 | `registry_db` | registrations, certificates, marriage records, registrars, parent sign-in |
| `national-id` | MoI identity | 4003 | `national_id_db` | citizens (ID, name, birth date) |
| `idpoor` | MoP IDPoor | 4004 | `idpoor_db` | household category, babies added to households |
| `nsaf` | NSAF Family Package | 4005 | `nsaf_db` | eligibility cases, payments, officers |
| `postgres` | — | 5432 | all of the above | one user per database |
| `keygen` | key ceremony | — | none | creates keys on first start, then exits |

Shared code in `shared/src`:

| File | Does |
|---|---|
| `signature.ts` | signs and verifies system requests; replay protection |
| `policy.ts` | loads the policy, decides allow/deny, filters fields |
| `audit.ts` | builds and verifies the hash chain |
| `member.ts` | how a system calls others and publishes services; access log |
| `auth.ts` | passwords, sessions, CSRF, roles |
| `http.ts` | server setup, validation errors, rate limits |
| `qr.ts` | certificate payload signing and checking |
| `mask.ts` | masking and log redaction |
| `geo.ts` | DataEF administrative codes |
| `seed.ts` | the 20 mock families |

## 3. Starting up

1. `postgres` starts and runs `deploy/init.sql`: creates 7 users and 7 databases, removes the default right for any user to connect to any database, and creates the audit table owned by the admin.
2. `keygen` creates an Ed25519 key pair for each member, one for the gateway and one for signing certificates. Each private key goes to a volume only its owner mounts.
3. Each service connects with its own database user, creates its tables, loads the admin codes and seeds its slice of the mock data if empty.

## 4. Following one birth

Example: TEP Socheata (`DOC-0184`) has a boy, TEP Dara.

### 4.1 The nurse
- Signs in; gets a 15-minute `HttpOnly` cookie and a CSRF token.
- Types the mother's ID number, family name, given name and date of birth, and presses **Verify**. This is an e-KYC information check (the CamDigiKey pattern from the CamDX sandbox wiki): the hospital asks `national-id/identity/check` through the exchange, which compares them with the MOI record (the CamDX sandbox when `DATA_SOURCE=sandbox`, else our seed). Back come only `check_type`, `score`, `incorrect_fields`, whether it passed and the card's status, never the stored name or date of birth. 20 checks per nurse per hour; every check is logged by national-id with the ID masked.
- Ticks consent and submits. The hospital validates every field, **checks the ID again itself** (never trusting the browser), saves the birth and gives it a random `birth_event_id` and a short reference such as `BR-1A2B3C4D`.

### 4.2 One message from the hospital, then step by step

| Step | From → to | Purpose | What |
|---|---|---|---|
| 1 | Hospital → Registry | `CIVIL_REGISTRATION` | the notice of live birth (no weight) + a `BIRTH_REPORTED` envelope |
| 2 | Registrar approves | — | the birth certificate |
| 3 | Registry → IDPoor | `HOUSEHOLD_UPDATE` | mother ID, baby name/sex/birth date + a `STATUS_CHANGED` envelope; IDPoor asks the registry back whether the birth is registered |
| 4 | Registry → NSAF | `FAMILY_PACKAGE_ELIGIBILITY` | event id, reference, birth date, commune, mother ID + envelope; NSAF asks IDPoor yes/no |

A failed delivery shows ✕ with **Retry**; receivers ignore duplicates, so retrying is safe.

### 4.3 Inside the exchange
For every message: verify signature → check age and nonce → find the service → apply the policy to caller,
purpose, requested fields and body fields → forward, re-signed → provider verifies it came from the gateway,
re-checks the policy and returns only allowed fields → gateway filters again → writes the audit entry → answers.

### 4.4 NSAF
Hears about a baby only when the registry says the birth is registered. Asks IDPoor "is this household poor?" and
gets one word back (and checks the sandbox's Family Package coverage). If yes, it stores the reference, birth date,
commune and the **last four digits** of the ID, *ready for payment*. If no, it stores only the event id and "not
eligible". The full ID and the category are never saved.

### 4.5 The registry
Looks up the commune from the village code; that decides which inbox gets the record. Starting status:
*Waiting for name* if unnamed, *Needs documents* if there is no marriage certificate on file, otherwise *New*.
A mother whose ID failed is flagged **Check ID**.

### 4.6 The registrar
Sees only their commune. Opening another commune's record by ID returns **403**. Approving requires a name, plus
a confirmation for missing documents or a manual identity check. On approval the registry:
1. numbers the certificate (`DEMO-BC-2026-…`),
2. signs `BR1.<number, name, birth date, commune, issue date>.<signature>` for the QR,
3. masks the mother's ID in all later views,
4. tells IDPoor (baby added to an IDPoor household) and NSAF (new case, *ready for payment* if eligible).

If a certificate is wrong, the registrar **revokes** it (its QR stops verifying at once), then **corrects the
name, sex or date of birth and issues a new number**. The old number is kept in `certificate_history` with the
reason, the parent's portal shows the new certificate, and NSAF is told again.


### 4.7 Payment
The NSAF officer presses **Confirm enrolment and pay**. NSAF first asks the registry for the status (it receives
only that status), then records the demo payment. It cannot pay before registration.

### 4.8 The parent
Signs in on the mock CamDigiKey screen (QR challenge with one-tap Demo Quick Sign-In bypass against `national-id` or OTP; 5-minute TTL, 5 tries). Both mothers and linked fathers (`mother_national_id` or `father_national_id`) can view shared children, bilingual certificates, digital National ID & Marriage Certificate cards, and family links from the CamDX sandbox:

- the certificate and QR,
- Family Package status (asked from NSAF through the exchange),
- **Who viewed this record**: the registry's own log plus each agency's, collected through the exchange.

### 4.9 Anyone verifying
Paste, scan or upload the QR on `/verify`. The registry checks the signature **and** that the certificate has not
been revoked. The answer is *invalid*, or *valid* with name, birth date and commune.

## 5. Other flows

**Parent & family linking.** When a mother's National ID is verified in the hospital form, `/api/hospital/parent-links` checks the CamDX sandbox for active `MARRIAGE` records and household members so father details (`father_national_id`, `father_name`, `father_name_kh`) can be linked automatically, granting the father access to the child's Parents Portal view as well.

**Statistics.** `/dashboard` shows births, registered within 30 days, late and pending per commune. Counts below
3 are hidden, and a second figure with them so subtraction cannot recover it.

**Reset.** The console asks every system, with a gateway-signed instruction, to wipe and reseed its own data,
then clears the audit log through a dedicated demo function. Users stay signed in.

## 6. Security in layers

| If this fails… | …this still protects the data |
|---|---|
| A button is hidden badly in the UI | every API checks session, role and scope on the server |
| A caller asks for too much | the gateway denies by policy and logs it |
| A provider returns too much | the gateway filters the response |
| A caller sends too much | the gateway refuses body fields not on the list |
| Someone captures a request | the nonce and 60-second window stop reuse |
| Someone edits a request | the signature no longer matches |
| One service is compromised | it has one database, one key, one row set of rights, one network |
| Someone edits the audit database | the hash chain shows where |
| Logs leak | no payloads, and ID-like numbers are redacted |

Full design and limits: [security.md](security.md).

### The audit entry

```
seq, time, message id, caller, service, purpose, user, result, status,
reason, SHA-256(request), SHA-256(response), fields removed, previous hash, own hash
```
`own hash = SHA-256(all of the above)`. Verification walks the chain and reports the first entry that was changed,
removed or re-linked.

## 7. What is stored where (national ID focus)

| System | National ID stored? | Why |
|---|---|---|
| Hospital | full | its own medical record |
| Registry | full | legal civil record |
| National ID | full | it is the identity register |
| IDPoor | full, only for listed households | its lookup key |
| NSAF | last 4 digits, eligible cases only | display |
| Gateway | no | metadata and hashes only |

## 8. Mock data

Families with Khmer names in Latin script. ID numbers use the CamDX sandbox format. Families 1–5 are copies of the five sandbox demo mothers (same name, date of birth, ID number, card status, spouse and IDPoor status), so the demo looks the same with or without the sandbox. Every other family has an ID from `DOC-1001` up, a range the sandbox does not use.

| Case | Who | Shows |
|---|---|---|
| Live demo mother, IDPoor, married | TEP Socheata (`DOC-0184`) | the main flow with a benefit |
| Ready to use, no birth yet | PICH Socheata (`DOC-0194`, not married), KEO Sophea (`DOC-0002`, not IDPoor), Sar Kunthea, Meas Rachana | extra live births |
| ID card EXPIRED / LOST | SENG Raksmey (`DOC-0182`), MAO Socheata (`DOC-0001`) | details match, but the card cannot prove identity |
| IDPoor households | 4 in total | ready / paid |
| No name yet | Mao Sreyleak | parent adds the name |
| No marriage certificate | Chhim Davy (baby Chhim Panha) | Needs documents |
| Twins | Ngin Sokha and Ngin Sokhom | two separate records |
| ID check fails | Seng Vanny (baby Long Vicheka) | manual check |
| Late registration | Seng Kalyan | dashboard |

## 9. How it was checked

| Check | What it covers |
|---|---|
| `npm test` (98 tests) | policy allow/deny and the step-by-step rule, filtering, bad/old/replayed signatures, audit tampering and deletion, event envelopes, QR forgery, 403 across communes, CSRF, small-count suppression, admin code loading, the sandbox adapter (pagination, retry, fallback, token never in logs or the web bundle), e-KYC, coverage and expiry |
| `npm run e2e` (145 checks with the sandbox, 133 without) | the full step-by-step flow, correcting and reissuing a certificate, IDPoor adding the baby, twins and duplicates, and edge cases against the running containers, cross-database and cross-network access refused, no IDs in any log or in the audit log |
| Browser run of the demo script, twice | every portal clicked through in Microsoft Edge, no console errors, no sideways scrolling |
| Clean start from empty volumes | `init.sql`, key generation and seeding |
| Real DataEF codes (14,463 villages) | `npm test` checks every code is unique, 8 digits and inside its commune, district and province; the stack seeds and passes all e2e checks on them |

**Not verified:** camera scanning on a real device · a real phone over Wi-Fi · the Khmer wording by a native
speaker · load or penetration testing · the OpenAPI files against a validator.

## 10. Changing things

| To… | Edit |
|---|---|
| Grant or remove access | `deploy/policies.yaml`, then `docker compose restart` |
| Add mock families | `shared/src/seed.ts`, rebuild, Reset demo |
| Use real admin codes | add the CSV, `docker compose down -v && docker compose up --build` |
| Add an agency | new folder in `services/`, a member and rules in the policy, a key in `setup-keys.ts`, a database in `init.sql`, a compose entry |
| Change a screen | `web/src/pages/`, then `docker compose up --build web` |

After changing code run `npm test`, then `docker compose up --build`, then `npm run e2e`.

## 11. Who should read what (for the two-day split)

| Role | Start here |
|---|---|
| Web portals | `web/src/lib/ui.tsx`, `web/src/pages/` |
| Gateway and security | `deploy/policies.yaml`, `gateway/src/core.ts`, `shared/src/` |
| Agency services and data | `services/`, `shared/src/seed.ts`, `data/` |
| Pitch and testing | [demo-script.md](demo-script.md), [pitch-notes.md](pitch-notes.md), `npm run e2e` |

Everyone on the team should be able to explain section 4.3 and the table in section 6.
