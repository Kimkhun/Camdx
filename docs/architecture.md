# Architecture

## Containers and networks

```mermaid
flowchart TB
  B[Browser] -->|only published port 8088| W[web<br/>React app + /api proxy]
  W --> H & R & N & I & G
  G{{gateway :4000}}
  G --- H[hospital :4001]
  G --- R[registry :4002]
  G --- D[national-id :4003]
  G --- P[idpoor :4004]
  G --- N[nsaf :4005]
  G --- I[immunization :4006]
  H & R & D & P & N & I & G --- DB[(PostgreSQL 16<br/>7 databases, 7 users)]
```

Each agency has its own Docker network, shared only with the gateway, the database and (if it has a portal)
the web proxy. Agencies cannot resolve each other's hostnames.

## Birth: from one form to four offices

```mermaid
sequenceDiagram
  participant Nurse
  participant Hospital
  participant Exchange
  participant NationalID
  participant Registry
  participant NSAF
  participant IDPoor
  participant Health
  Nurse->>Hospital: new birth (once)
  Hospital->>Exchange: verify mother ID [CIVIL_REGISTRATION]
  Exchange->>NationalID: check
  NationalID-->>Hospital: valid, name, date of birth
  par three separate calls
    Hospital->>Exchange: full record [CIVIL_REGISTRATION]
    Exchange->>Registry: goes to the commune inbox
  and
    Hospital->>Exchange: 5 fields [FAMILY_PACKAGE_ELIGIBILITY]
    Exchange->>NSAF: eligibility notice
    NSAF->>Exchange: household check
    Exchange->>IDPoor: check
    IDPoor-->>NSAF: poor / vulnerable / none
  and
    Hospital->>Exchange: 5 fields [VACCINATION_SCHEDULE]
    Exchange->>Health: newborn notice
  end
  Hospital-->>Nurse: delivery ticks per agency
```

## Approval, payment and the parent

```mermaid
sequenceDiagram
  participant Registrar
  participant Registry
  participant Exchange
  participant NSAF
  participant Parent
  Registrar->>Registry: approve
  Registry->>Registry: certificate number + signed QR
  Registry->>Exchange: registration confirmed
  Exchange->>NSAF: flagged → ready for payment
  Parent->>Registry: sign in (mock CamDigiKey)
  Registry->>Exchange: family package status
  Registry->>Exchange: access log from each agency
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
  [*] --> Flagged: eligible
  [*] --> NotEligible
  Flagged --> ReadyForPayment: registry confirms registration
  ReadyForPayment --> Paid: officer confirms
  Flagged --> Stopped: death registered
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
