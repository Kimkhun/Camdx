# Demo script — 4 minutes

## Before you walk on stage (2 minutes)

1. `docker compose up -d` (build the images beforehand; running needs no internet).
2. Open **four windows** and sign in to each. With `DEMO_MODE=true` the account and password are already filled in: just click **Sign in**.

| Window | Address | Sign in as | Where |
|---|---|---|---|
| 1 Nurse | `http://localhost:8088/hospital` | `nurse.sophea` | your laptop |
| 2 Registrar | `http://localhost:8088/commune` | `registrar.a` | your laptop |
| 3 Parent | `http://localhost:8088/parent` | do **not** sign in yet | narrow window (phone width) |
| 4 Exchange | `http://localhost:8088/exchange` | `admin.exchange` | **projector** |

3. On the Exchange window click **Reset demo**. Then reload the nurse window so the form opens with TEP Socheata.
4. Sessions last 15 minutes. If a window asks you to sign in again, that is the security rule working: sign in and continue.

## The script

### 0:00 — The problem (Exchange window on screen)
> "98% of Cambodian babies are born in a health facility, but only 87% of children under five have a birth certificate. The hospital already knows about the birth. The family still has to carry documents to the commune and have it all typed again. We think a baby born in a hospital should leave it already registered."

### 0:30 — The nurse records the birth once (window 1)
1. The form is already filled in: mother **TEP Socheata** (`DOC-0184`), baby **TEP Dara** (if not, click the **TEP Socheata** chip).
2. Point at the green line: the ID number, names and date of birth match the Ministry of Interior record. Only a score came back.
3. Tick the consent box. It is never ticked in advance, on purpose. Click **Record birth and send**.
4. Point at the single green receipt: **Civil Registry**. Open **"See the … details sent"**.
> "This is a notice of live birth, not a certificate. It goes to the commune and nowhere else. Benefits wait until the birth is registered."

5. Switch the projector to the Exchange window: the dots show the messages that just flowed.

### 1:15 — The registrar only checks and approves (window 2)
1. **TEP Dara** is at the top of the inbox. Click it.
2. Point at the green checklist and the prefilled fields.
3. Click **Approve and issue certificate** → certificate with QR. Point at the two lines under it: **NSAF told** and **added to the mother's IDPoor household** (asked live).
> "Nothing was retyped. Only now that the birth is registered do IDPoor and NSAF hear about it, step by step. And this registrar only ever sees their own commune."

### 1:45 — The parent's phone (window 3)
1. Click **Sign in with CamDigiKey** to open the mock CamDigiKey QR screen, then pick **LY Socheata (`DOC-0187`)** or **CHAN Vichet (`DOC-0186`)** (Demo Quick Sign-In) or use OTP.
> "This mimics CamDigiKey QR sign-in with a one-tap demo bypass for hackathon testing, and links married parents so both mother and father share access."
2. Show the digital **National ID Card**, bilingual **Birth Certificate** (`TEP Dara / ទេព ដារ៉ា`) and **Marriage Certificate** (`LY Socheata` ↔ `CHAN Vichet`) graphics, plus **Eligible – delivery payment ready**.
3. Scroll to **Who viewed this record**.
> "The family can see every office that touched their baby's record, why, and when."
4. (Optional, 10 s) click **ខ្មែរ**.

### 2:30 — Anyone can verify, nobody learns more (optional, skip if short on time)
1. On the parent screen click **Copy code**. Open `/verify`, click **Paste code** → "Genuine certificate": name, date of birth, commune. Nothing else.
2. Change one character, click **Check certificate** → "Not valid".

### 2:50 — The security moment (window 4, projector)
1. In **Try an unauthorised request** keep "NSAF asks the civil registry for the mother's address". Click **Send it**.
2. Read the screen out loud: **403 — DENIED at the exchange. Field mother_address not allowed for NSAF / purpose FAMILY_PACKAGE_ELIGIBILITY.**
> "NSAF used its real key. The exchange still said no, and wrote it down."
3. Click **Verify log integrity** → ✅ chain intact.
4. Click **Simulate tampering**, then **Verify log integrity** → ❌ broken at that entry.
> "Someone with database access changed history. We can prove it. This is tamper-evident, not blockchain."

### 3:35 — Close
1. Click **Access policy** tab.
> "This is the whole rulebook, one file. Deny by default. Born Registered: one record, each office sees only what it needs, and the baby leaves the hospital registered."

## If you have extra time or get questions

| Question | Show |
|---|---|
| What if an agency is down? | `docker compose stop registry`, send a birth → ✕ Civil Registry with **Retry**. Then `docker compose start registry` and click Retry → ✓. |
| What if the baby has no name? | Parent window, **Mao Sreyleak** → add name → record becomes New in the inbox. |
| Twins? | Registrar inbox: **Ngin Sokha** and **Ngin Sokhom**, two separate records. |
| Mother's ID fails? | Inbox: **Long Vicheka** — "Check ID", approval needs a manual check. |
| No marriage certificate? | Inbox: **Chhim Panha** — Needs documents. |
| Can NSAF see poverty details? | `/nsaf` → only yes/no and a masked ID. |
| Open data? | `/dashboard` → counts only, small numbers hidden. |

## If something breaks
- Click **Reset demo** (takes under 5 seconds; you stay signed in).
- `docker compose restart` then Reset demo.
- Last resort, a completely clean start: `docker compose down -v && docker compose up -d`.
