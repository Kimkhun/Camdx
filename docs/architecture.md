# Architecture

## Containers and networks

```mermaid
flowchart TB
  B[Browser] -->|only published port 8088| W[web<br/>React app + /api proxy]
  W --> H & R & N & G
  G{{gateway :4000}}
  G --- H[hospital :4001]
  G --- R[registry :4002]
  G --- D[national-id :4003]
  G --- P[idpoor :4004]
  G --- N[nsaf :4005]
  H & R & D & P & N & G --- DB[(PostgreSQL 16<br/>6 databases, 6 users)]
  H & R & D & P & N -. read-only, backend only .-> SB[(CamDX sandbox API<br/>organizer, fictional)]
```

Each agency has its own Docker network, shared only with the gateway, the database and (if it has a portal)
the web proxy. Agencies cannot resolve each other's hostnames.

## Birth, step 1: the notice of live birth goes to the commune only

A notice is not a certificate, so the hospital tells no benefit agency.

```mermaid
sequenceDiagram
  participant Nurse
  participant Hospital
  participant Exchange
  participant NationalID
  participant Registry
  Nurse->>Hospital: new birth (once)
  Hospital->>Exchange: e-KYC check [CIVIL_REGISTRATION]
  Exchange->>NationalID: compare what the mother said
  NationalID-->>Hospital: score + fields that differ (never the stored values)
  Hospital->>Exchange: notice of live birth + BIRTH_REPORTED envelope [CIVIL_REGISTRATION]
  Exchange->>Registry: goes to the commune inbox
  Hospital-->>Nurse: delivered to the commune registry
```

## Step 2: the commune registers, then (and only then) the benefit agencies hear

```mermaid
sequenceDiagram
  participant Registrar
  participant Registry
  participant Exchange
  participant IDPoor
  participant NSAF
  participant Parent
  Registrar->>Registry: approve
  Registry->>Registry: certificate number + signed QR
  Registry->>Exchange: birth registered + STATUS_CHANGED envelope [HOUSEHOLD_UPDATE]
  Exchange->>IDPoor: add the baby?
  IDPoor->>Exchange: is this birth registered? [HOUSEHOLD_UPDATE]
  Exchange->>Registry: registration-status
  IDPoor->>IDPoor: household IDPoor? (live sandbox coverage) → add the baby
  Registry->>Exchange: birth registered + STATUS_CHANGED envelope [FAMILY_PACKAGE_ELIGIBILITY]
  Exchange->>NSAF: new case
  NSAF->>Exchange: household check
  Exchange->>IDPoor: check
  IDPoor-->>NSAF: poor / pending / none
  Parent->>Registry: sign in (mock CamDigiKey)
  Registry->>Exchange: family package + IDPoor status, access log from each agency
  Registry-->>Parent: certificate, status, who viewed
```

## Record states

```mermaid
stateDiagram-v2
  [*] --> WaitingForName: no name
  [*] --> NeedsDocuments: no marriage certificate on file
  [*] --> New
  WaitingForName --> New: parent adds name
  WaitingForName --> NeedsDocuments: parent adds name, document missing
  New --> NeedsDocuments: registrar asks
  New --> Registered: approve
  NeedsDocuments --> Registered: documents confirmed
  Registered --> Revoked: registrar revokes
```

```mermaid
stateDiagram-v2
  direction LR
  [*] --> ReadyForPayment: registered birth, eligible
  [*] --> NotEligible: registered birth, not eligible
  ReadyForPayment --> Paid: officer confirms with the registry
  ReadyForPayment --> Stopped: death registered
  Paid --> Stopped: death registered
```

## Decisions and why

| Decision | Why |
|---|---|
| Request/response, no message broker | Matches X-Road; delivery status is immediate and retry is explicit |
| Node 24 runs TypeScript directly | No build step for services, one small image |
| Four backend dependencies (Fastify, zod, pg, yaml) | Less to audit and to break |
| Access log pulled from each agency | Each office keeps its own records; nothing central collects them |
| Polling every 1–2 s instead of server push | Simple and reliable on stage |
| Idempotency by form submission ID | Double clicks are harmless, and twins are never merged |
