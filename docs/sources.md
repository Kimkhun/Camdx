# Sources for the birth-registration rules

Every rule the app applies comes from one of the documents below. The app shows them at `/sources`, and each rule in
the UI has a small **Legal basis ⓘ** link to the right entry.

> The English PDFs are **unofficial translations** published by crvslaws.org. The **Khmer text is authoritative**.
> This is a hackathon prototype: it is not legal advice and is not affiliated with any of the agencies named.

Index of Cambodian civil-registration laws: <https://www.crvslaws.org/cambodia/laws>

| Id in code | Document | Link |
|---|---|---|
| `law2023` | Law on Civil Registration, Vital Statistics and Identification (Royal Code NS/RKM/0723/009, 1 July 2023) | [PDF (EN, unofficial)](https://assets.crvslaws.org/laws/Cambodia/Cambodia_2023_Law-on-Civil-Registration-Vital-Statistics-and-Identification_EN.pdf) |
| `prakas3068` | MoI Prakas No. 3068 BR.K on Electronic Civil Registration (25 March 2026) | [PDF (EN, unofficial)](https://assets.crvslaws.org/laws/Cambodia/Cambodia_2026_Prakas-on-Electronic-Civil-Registration_EN.pdf) |
| `annexes3068` | Annexes to Prakas 3068 (official forms) | [PDF (EN, unofficial)](https://assets.crvslaws.org/laws/Cambodia/Cambodia_2026_Annexes-on-Electronic-Civil-Registration-Prakas_EN.pdf) |
| `prakas4772` | Inter-Ministerial Prakas No. 4772 (MoI and MoH, 13 April 2026) on notification of live birth and death to civil registrars | [PDF (EN, unofficial)](https://assets.crvslaws.org/laws/Cambodia/Cambodia_2026_Inter-Ministerial-Prakas-on-Notification-of-Live-Birth-and-Death-to-Civil-Registrars-EN.pdf) |
| `moi2024` | MoI guidance on civil registration under the 2023 law (July 2024, Khmer only) | [PDF (KM)](https://policypulse.org/wp-content/uploads/2024/10/1.-សេចក្តីណែនាំ_ស្តីពីការចុះបញ្ជីអត្រានុកូលដ្ឋាន_ស្របតាមច្បាប់ស្តី.pdf) |
| `dataef` | DataEF administrative codes (province, district, commune, village) | <https://data.mef.gov.kh/>, see [DATA_SOURCES.md](../DATA_SOURCES.md) |

## Which rule comes from where

Code: `shared/src/legal.ts` (server rules) and `web/src/lib/legal.ts` (the same references for the UI).

| Rule in the app | Source |
|---|---|
| On time = within 30 days of birth | Law Art. 19 |
| Grace period = more than 30 days up to 1 year; a reason is needed and the registrar may not refuse because of the reason | Law Art. 38; Prakas 3068 Praka 3 and 21.2 |
| Delayed = after the grace period; a reason and one adult witness with an identity document | Law Art. 39; Prakas 3068 Praka 21.3 |
| Minimum information: name, sex, date and place of birth | Law Art. 25(2) |
| No refusal for lack of the father's or mother's information; register with the information available | Law Art. 25(4), 25(5); Prakas 3068 Praka 27 (last paragraph); MoI guidance 2024 §II.1 |
| The registrar *may* register ex officio (ដោយទន្ទានុសិទ្ធិ) from a competent institution's notification | Law Art. 25(6); MoI guidance 2024 §II.1 |
| Birth proof: health facility notice, village chief letter, foreign birth evidence, or (grace and delayed only) child health card | Prakas 3068 Praka 21 |
| Identity documents (mother, father) | Prakas 3068 Praka 22(a) |
| Paternity: marriage certificate, voluntary acknowledgement document, acknowledgement before the registrar with the mother's consent, or court decision | Prakas 3068 Praka 23 |
| Residence documents | Prakas 3068 Praka 24 |
| Nationality documents | Prakas 3068 Praka 25(a), 28 |
| Any **one** accepted document per category is enough | Wording of Praka 21–25 ("or") |
| Hospital notice fields (facility type/code, place-of-birth type, child name, sex, weight, birth type, date and time, attendant, mother name/phone/residence, father name/phone) | Prakas 4772 Praka 4, Annex 1 |
| Tracking number on each notice | Prakas 4772 Praka 6(2)(d), Annex 1 |

## Things the prototype adds or simplifies (not from the sources)

- Mother's national ID number, "Parents married? yes/no" and the hospital-side acknowledgement checkbox are **not**
  Praka 4 notice fields. The form labels them "Not on the notice — asked by this prototype".
- Facility codes and tracking numbers use a `DEMO-` prefix; their real format is not modelled.
- Foreign parents (Praka 22(b), 25(b)) and the informant rules (Praka 26) are not modelled.
- A Khmer ID card checked with the (mock) national ID service counts for both mother identity and nationality.

## Open questions: `TODO(legal-check)`

Search the code for `TODO(legal-check)`. Each needs a check against the Khmer text or with the General Department of
Identification:

1. **How "one year" is counted** for the grace period. The app uses 365 days (`shared/src/legal.ts`, `registrationType`).
2. **Marriage record identifying the father.** The app treats the mother's marriage record as identifying the husband,
   so the father-identity row is ✅ (`checklist`).
3. **MoI guidance 2024 document number and exact day**: not read from the PDF (`web/src/lib/legal.ts`).
4. **Father's name without a paternity document.** When the registrar picks "Not recorded", the app removes the
   father's name from the registration. Confirm that this is what the law expects.
5. **Hospital-captured acknowledgement.** The app does not treat the facility checkbox as a "voluntary acknowledgement
   document"; it shows 📷 *needs review* and the registrar records the acknowledgement with the mother's consent.
