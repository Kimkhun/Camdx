# Data folder

## DataEF administrative codes

`dataef_admin_codes.csv` holds Cambodia's official province, district, commune and village codes, downloaded from
**DataEF** (Data for Economic and Finance, <https://data.mef.gov.kh>, Ministry of Economy and Finance) on 9 December 2026:

| DataEF dataset | Id | Rows |
|---|---|---|
| Cambodia Province List 2025 | `pd_66a8603700604c000123e144` | 25 |
| Cambodia District List 2025 | `pd_66a8603800604c000123e145` | 210 |
| Cambodia Commune List 2025 | `pd_66a8603900604c000123e146` | 1,661 |
| Cambodia Villages List 2025 | `pd_66a8603a00604c000123e147` | 14,576 |

To download it again: `npm run dataef` (about a minute; the portal allows 200 rows a page and rate-limits, so the
script fetches one page at a time). Then `docker compose down -v && docker compose up -d` to reseed the mock data.

Columns: `province_code,province_name,district_code,district_name,commune_code,commune_name,village_code,village_name`
(English names), plus the Khmer names in `*_name_kh`. Codes are 2 / 4 / 6 / 8 digits, each starting with its parent's code.

### Rows left out: `dataef_excluded.csv`

A registration system must never guess which village a code means. **113 of the 14,576 villages are left out** and
listed in `dataef_excluded.csv` with the reason:

| Reason | Villages |
|---|---|
| One village code used by 2 to 8 different villages | 71 |
| Code does not start with its commune's code (the row and the code disagree) | 25 |
| Code is not 8 digits (`0506140-`) | 9 |
| Commune `120913` (Pou Saen Chey, Phnom Penh) is missing from the commune list | 8 |

This is a finding to report back to the data owner. Real use would fix these at the source, not in our copy.
The loader also refuses any file that uses one village code twice.

### Which communes the demo uses

By default the first two communes of the first province and the first commune of another:
`010201` Banteay Neang and `010202` Bat Trang (Banteay Meanchey), and `020101` Kantueu Muoy (Battambang).
Set `DEMO_COMMUNES=codeA,codeB,codeC` in `.env` to choose others (A and B in one province, C in another works best).
The hospital's village list covers the provinces of those communes.

The codes and place names are real. **The people, births, hospitals and certificate numbers are not.** Hospitals and
certificates keep the `DEMO-` prefix because those would be real government numbers, and we never invent those.

Without the CSV, the system falls back to a small, obviously fake `DEMO-` set and every service prints a warning.

## Mock families

Defined in `shared/src/seed.ts`. National IDs use the CamDX sandbox format (`DOC-0184`). Families 1–5 copy the five sandbox demo mothers; the others use `DOC-1001` upwards, a range the sandbox does not use.
