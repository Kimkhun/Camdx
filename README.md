# Born Registered

**A baby born in a hospital should leave it already registered.**

A prototype for CamDX Hackathon 2026: data exchange between government systems to improve a public service.
**Everything is mock data. No real personal data. None of these systems is real or connected to government.**

## The problem

- **98%** of live births in Cambodia are delivered in a health facility.
- **87%** of children under five have a birth certificate (92% are registered).

Source: [Cambodia Demographic and Health Survey 2021–22, Summary Report (SR281)](https://dhsprogram.com/pubs/pdf/SR281/SR281.pdf).

The hospital already knows about the birth. Today the family still collects documents, travels to the commune
within 30 days, and a registrar types everything again. Benefits are a separate process.

## How it works

Step by step. A notice of live birth is not a birth certificate, so nothing goes to the benefit agencies until the
commune has registered the birth.

1. A nurse records the birth **once** and checks the mother's national ID (e-KYC: only a match score comes back).
2. The hospital sends its **notice of live birth** to the commune civil registry, and to no one else.
3. The commune registrar gets a prefilled record, checks it and approves. That issues the **birth certificate**.
4. Only then does the registry tell **IDPoor**: IDPoor confirms the registration with the registry, checks the mother's
   household (live CamDX sandbox coverage) and adds the baby if the household is IDPoor.
5. And **NSAF**: it asks IDPoor yes/no and, if eligible, the Family Package payment is ready.
6. The parents get a signed QR certificate and a list of every office that used the record.

```mermaid
flowchart LR
  N([Nurse]) --> H[Hospital<br/>MoH]
  H -->|1. e-KYC check| ID[National ID<br/>MoI]
  H -->|2. notice of live birth| R[Civil Registry<br/>MoI · commune]
  C([Registrar]) -->|3. approves: certificate| R
  R -->|4. birth registered| P[IDPoor<br/>MoP]
  P -->|confirms registration| R
  R -->|5. birth registered| S[NSAF<br/>Family Package]
  S -->|poor? yes/no| P
  M([Parent]) --> R
  Q([Anyone with a QR]) --> R
```

Every arrow passes through the exchange gateway (signature, policy, field filter, audit), drawn directly for readability.

## Security and privacy design

- **Deny by default.** [`deploy/policies.yaml`](deploy/policies.yaml) lists caller → service → purpose → fields that may be sent and received. Readable in 30 seconds.
- **Signed requests.** Every system has its own Ed25519 key. Requests older than 60 s or replayed are refused.
- **Two filters.** The provider returns only allowed fields; the gateway filters again.
- **Data stays with its owner.** One database and database user per system, one Docker network per agency.
- **Tamper-evident audit log.** A SHA-256 hash chain; metadata and hashes only, never payloads. It is not a blockchain.
- **Roles scoped to a place**, checked on the server; 15-minute `HttpOnly` sessions with CSRF protection.
- **Transparency.** Parents see who used their child's record, why and when.

| Role | Can see | Cannot see |
|---|---|---|
| Nurse (own hospital) | births they submitted, delivery status | other hospitals, benefits, registry decisions |
| Registrar (own commune) | full record for their commune | other communes, poverty status, payments |
| NSAF officer | reference, birth date, commune, eligible, payment | names, address, full ID, medical data, poverty category |
| Parent (own children) | certificate, package status, access log | anyone else |
| Exchange admin | who/what/when/why/result | payloads |
| Public verifier | valid?, name, birth date, commune | everything else |

Details and honest limits: [docs/security.md](docs/security.md).

## How it maps to real CamDX

CamDX is built on X-Road. We copy its shape: members identified as `KH-DEMO/GOV/<ministry>/<system>`,
`POST /r1/{serviceId}` with an `X-Road-Client` header, signed and logged messages, access rights per client and
service, and an exchange that carries data without storing it.

We simplified a lot: one central gateway instead of a Security Server at each member, raw Ed25519 keys instead
of certificates and mutual TLS, no timestamping authority or central configuration. Purpose codes and field-level
lists are our own additions. See [docs/security.md](docs/security.md#3-what-we-took-from-x-road-and-what-we-simplified).

## How to run

Needs Docker Desktop. (Node 24+ only for the tests.)

```bash
cp .env.example .env          # then change the passwords
docker compose up --build     # first build needs internet; later runs do not
```

Open <http://localhost:8088>. **Build once before the venue** so you do not depend on its network.

With `DEMO_MODE=true` (as in `.env.example`) the sign-in pages open with the account and password already filled in, and the forms open with demo records. Just click **Sign in**.

| Portal | Path | Account (password = `DEMO_PASSWORD`) |
|---|---|---|
| Nurse | `/hospital` | `nurse.sophea` (hospital 1), `nurse.vanna` (health centre 2) |
| Registrar | `/commune` | `registrar.a`, `registrar.b`, `registrar.c` |
| NSAF | `/nsaf` | `officer.nsaf` |
| Exchange console | `/exchange` | `admin.exchange` |
| Parent (mock CamDigiKey QR + demo bypass) | `/parent` | `DOC-0187` (LY Socheata / លី សុជាតា), `DOC-0186` (CHAN Vichet / ចាន់ វិចិត្រ), `DOC-0184` (TEP Socheata / ទេព សុជាតា), or OTP |
| Public verifier | `/verify` | none |
| Statistics | `/dashboard` | none |

**Reset demo** button on the exchange console reseeds everything in under a second on a laptop.

**Real admin codes:** the official province, district, commune and village codes (2025 lists) come from DataEF, the
Ministry of Economy and Finance's open-data portal, and are in `data/dataef_admin_codes.csv`. `npm run dataef`
downloads them again. 113 ambiguous villages in the source (duplicate or malformed codes) are left out and listed
with reasons in `data/dataef_excluded.csv` ([details](data/README.md)). The people and births are still mock.

**Parent view on a real phone:** set `WEB_BIND=0.0.0.0` in `.env`, restart, open `http://<laptop-ip>:8088/parent`.
Use only on a network you trust (there is no HTTPS). The camera scanner needs localhost or HTTPS.

**Troubleshooting a build that fails with `EAI_AGAIN`** (the network's DNS is timing out): build the images with
the registry address given explicitly, then start normally.

```bash
IP=$(docker run --rm --dns 8.8.8.8 node:24-alpine node -e "require('dns').resolve4('registry.npmjs.org',(e,a)=>console.log(a[0]))")
docker build --add-host registry.npmjs.org:$IP -t born-registered-app .
docker build --add-host registry.npmjs.org:$IP -t born-registered-web ./web
docker compose up -d
```

## Deploy to EC2

GitHub Actions publishes the backend and frontend images to GitHub Container Registry on pushes to `main`. The EC2 deploy pulls the exact image digests over HTTPS, then starts Compose with those images. Local development still uses `docker compose up --build`.

The workflow uses the existing `LIGHTSAIL_HOST`, `LIGHTSAIL_SSH_KEY`, `LIGHTSAIL_KNOWN_HOSTS`, and `LIGHTSAIL_ENV` repository secrets. Keep the complete runtime environment in `LIGHTSAIL_ENV`. The server adds the current image references to its own `.env` after a successful deployment. GitHub supplies the registry credentials to the workflow automatically.

For the first registry deployment, wait for any current deploy to finish. On EC2, run `git pull --ff-only origin main` in `~/Camdx` and confirm that the SSH launcher at `~/.local/bin/camdx-deploy` runs `bash "$HOME/Camdx/deploy/lightsail-deploy.sh"`. Then start a fresh **Build and deploy Camdx** run on `main`. A successful run ends with `Deployed <commit SHA>`.

## Tests

```bash
npm install
npm test          # policy, filter, signatures, audit chain, QR, role checks, admin codes
npm run typecheck
npm run e2e       # against the running stack: the whole demo plus isolation checks (resets demo data)
```

## Demo

[docs/demo-script.md](docs/demo-script.md) — 4 minutes, click by click. Pitch answers: [docs/pitch-notes.md](docs/pitch-notes.md).

## Implemented vs simulated

| Part | Status |
|---|---|
| People, ID cards, households, residences, marriages, lost-card reports (MOI) | **Read from the CamDX sandbox** |
| Birth notices and facilities (MOH), areas (MOP) | **Read from the CamDX sandbox** |
| IDPoor coverage (MOP), Family Package coverage (MOSVY) | **Read from the CamDX sandbox** |
| Hospital notice of live birth (the write flow) | Simulated by us |
| Commune registration, approval, certificates | Simulated by us |
| Adding a baby to an IDPoor household | Simulated by us (the sandbox is read-only), checked against live sandbox coverage |
| NSAF eligibility decision and payments | Simulated by us, eligibility from live sandbox coverage |
| Exchange gateway (signatures, policy, audit) | Simulated by us |
| Immunization | Out of scope |

With `DATA_SOURCE=local`, or if the sandbox is down, the same five demo mothers come from our own seed.

## Repository

```
gateway/    mini exchange: signature, policy, field filter, routing, audit log
services/   hospital, registry, national-id, idpoor, nsaf (each with openapi.yaml)
shared/     signing, policy, audit chain, sessions, database, admin codes, mock data
web/        one React app with a portal per role
deploy/     docker-compose, policies.yaml, init.sql, key setup, end-to-end check
data/       admin codes (DataEF)
docs/       system report, architecture, security, demo script, pitch notes
```

Start with the [system report](docs/system-report.md) to understand how everything fits together.

## Limitations

- Reads: the organizer's CamDX sandbox (MOI, MOH, MOP, MOSVY), read-only and fictional. Everything we write is our own mock (see below).
- No connection to the real CamDX, CamDigiKey, IDPoor or NSAF.
- No TLS, file-based keys, single gateway instance (see [security.md](docs/security.md#8-known-limitations-say-these-before-a-judge-does)).
- Eligibility rules are illustrative. Immunization and death registration are out of scope.
- A real rollout needs data-sharing agreements between Health, Interior, Planning and NSAF, and a legal basis for electronic birth notification.

## Team

| Role | Who |
|---|---|
| Web portals | Kimkhun |
| Gateway and security | _fill in_ |
| Agency services and mock data | _fill in_ |
| Pitch and testing | _fill in_ |

## Next steps

Pilot in one province · health-centre and midwife app for births outside hospitals · real X-Road Security Servers · CamDigiKey · anchoring the audit hash externally (for example on CamDL).
