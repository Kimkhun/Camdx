# Pitch notes

## One line
A baby born in a hospital should leave it already registered.

## Three points to land
1. **For families:** no document run, no retyping, and payment is tied to registration.
2. **For government:** one record entered once, routed by commune code, reused by four systems.
3. **For trust:** each office and system gets only what it needs, and the parent can see who looked.

## Likely judge questions

**Is this the real CamDX?**
No. It is a small stand-in that follows X-Road REST conventions (member identifiers, `/r1/…`, `X-Road-Client`, signed and logged calls). Real X-Road uses Security Servers, X.509 certificates, timestamping and mutual TLS. We list the differences in `docs/security.md`.

**Why is it not blockchain?**
We did not need consensus. We need to detect edits to one log: a SHA-256 hash chain does that. Anchoring the latest hash somewhere external (for example CamDL) would be a sensible next step.

**What stops a nurse inventing a birth and claiming money?**
Payment waits for civil registration, approved by a different person in a different organisation. The facility and nurse are recorded.

**What if someone steals an agency's key?**
They get exactly that agency's rows in `policies.yaml` and nothing more, and every call is logged. In production the key lives in an HSM and certificates can be revoked.

**Why does NSAF receive the mother's ID at all?**
IDPoor is keyed on it. NSAF uses it once for the check and stores only the last four digits. A better design is a sector-specific pseudonym; that needs agreement between agencies.

**What about home births?**
About 2% of births (CDHS 2021–22). Next step: the same form for health centres and midwives, and village chiefs for notifications.

**What does a real rollout need?**
Data-sharing agreements between the Ministries of Health, Interior and Planning and NSAF; a legal basis for electronic birth notification; real CamDigiKey; the official vaccine schedule.

## Words to use / avoid
- Say "tamper-evident", not "immutable" or "blockchain".
- Say "mock CamDX-style exchange", not "CamDX".
- Say "mock CamDigiKey sign-in".
