# AI Declaration: Born Registered

CamDX Hackathon 2026

This file says what we used AI for, what existed before the event, and what we built during it.
It is based on the Git history up to commit `b52a928`. All times are Cambodia time (UTC+7).

| Period | Label | Commits |
|---|---|---|
| Wednesday 9 to Friday 11 December 2026 | **Pre-existing** | 9, from `f22ad44` to `439efd5` |
| Saturday 12 and Sunday 13 December 2026 | **Built during the event** | 10, from `3113675` to `b52a928` |

All 10 event commits were made on Saturday, between 10:51 and 15:39. There were no Sunday commits when this file was written.

## 1. How we used AI

**Tool:** Claude Code, by Anthropic. The commits name the model as Claude Opus 5.5.

**How it is recorded:** a commit made with Claude ends with `Co-Authored-By: Claude Opus 5.5`.
That line appears on **11 of our 19 commits**: 3 pre-existing and 8 from the event.
It shows that AI helped with the commit, not how many of its lines AI wrote.

| Area | What the AI-assisted commits cover | Commits |
|---|---|---|
| First version | Exchange gateway, agency services, web portals, database setup, tests and documentation | `f22ad44` |
| Legal rules | Registration rules, document checklist, legal source pages | `d26c37b`, `06780fc` |
| Sandbox connection | API client, cache, data mapping, offline fallback | `3113675`, `92d9cc2` |
| Event features | Mother ID check, birth notice linking, registrar checks, IDPoor and NSAF steps | `9e2620a`, `e09a35e`, `6a1e2dc`, `761f74e`, `467639d`, `b52a928` |
| Tests and documentation | Automated tests, README and technical documents, updated alongside the features | Most of the commits above |

**Commits with no AI credit line.** Git does not show whether AI was used for these:

| Author | Commits | Work |
|---|---|---|
| longmanngithub | `e88716f`, `0e4ad97`, `022e33f` | Interface redesign, images, home page, scroll behaviour |
| Yongye Uy | `f0cf9b4`, `c6adee4`, `439efd5`, `11b5521` | Khmer translation, automated build and deployment |
| Kimkhun | `ae0c612` | Merge commit |

**AI work that is not in a commit:** after the last commit, Claude Code was used to try a simpler registrar screen.
We discarded that change, so it is not in the project. Claude Code also drafted this declaration from the Git history.

**AI inside the product:** none. The app does not call an AI model. Eligibility, identity and registration checks use
ordinary code and fixed rules.

## 2. Pre-existing work (before Saturday)

**Label: PRE-EXISTING. Made from 9 to 11 December 2026, before the event.**

| Date | Commit | Author | What was made | AI credited |
|---|---|---|---|---|
| Wed 9, 22:41 | `f22ad44` | Kimkhun | First working prototype | Yes |
| Thu 10, 18:12 | `e88716f` | longmanngithub | Redesigned interface in English and Khmer, with mobile layouts | No |
| Thu 10, 18:19 | `0e4ad97` | longmanngithub | Home page portal layout | No |
| Thu 10, 20:14 | `f0cf9b4` | Yongye Uy | Improved Khmer translation | No |
| Thu 10, 21:47 | `c6adee4` | Yongye Uy | Automated Docker build | No |
| Thu 10, 22:58 | `d26c37b` | Kimkhun | Cambodian registration rules and legal sources | Yes |
| Fri 11, 01:38 | `06780fc` | Kimkhun | Fixes from testing, and more birth record fields | Yes |
| Fri 11, 12:48 | `022e33f` | longmanngithub | Pages return to the top when you navigate | No |
| Fri 11, 14:16 | `439efd5` | Yongye Uy | Automated deployment to a server | No |

By the end of Friday, the project already had:

- **Exchange gateway:** signed requests, access rules, field filtering and a tamper-evident audit log.
- **Agency systems (mock):** hospital, civil registry, national ID, IDPoor, NSAF and immunization.
- **Web portals:** hospital, commune, NSAF, health, parent, certificate check and exchange console.
- **Registration flow:** hospital form, registrar approval, QR certificate, and document photo upload by parents.
- **Legal rules:** on-time and late registration, document checklist, paternity options and a legal sources page.
- **Languages and setup:** English and Khmer, Docker setup, automated tests and deployment.

This version used only our own made-up records for people and households. It was not connected to the CamDX sandbox.

## 3. Built during the event (Saturday and Sunday)

**Label: BUILT DURING THE EVENT. 12 and 13 December 2026.**

| Time (Sat 12) | Commit | Author | What was built | AI credited |
|---|---|---|---|---|
| 10:51 | `3113675` | Kimkhun | Connection to the CamDX sandbox API | Yes |
| 10:59 | `9e2620a` | Kimkhun | Mother identity check and sandbox demo mothers | Yes |
| 11:13 | `e09a35e` | Kimkhun | Birth notice linking and Ministry of Interior checks | Yes |
| 11:24 | `11b5521` | Yongye Uy | Server settings handled in the automated deployment | No |
| 13:24 | `92d9cc2` | Kimkhun | Matching offline demo data, and hospital form fixes | Yes |
| 13:39 | `6a1e2dc` | Kimkhun | Benefit eligibility, event messages and data sources panel | Yes |
| 13:41 | `ae0c612` | Kimkhun | Merge commit | No |
| 14:14 | `761f74e` | Kimkhun | Newborn added to the mother's IDPoor household | Yes |
| 14:35 | `467639d` | Kimkhun | IDPoor confirms the registration before adding the baby | Yes |
| 15:39 | `b52a928` | Kimkhun | New step-by-step flow, and immunization removed | Yes |

### New features

1. **CamDX sandbox connection.** The app reads the organizer's fictional records. If the sandbox is unavailable, it uses local data.
2. **Mother identity check.** The nurse enters the mother's details and gets back a match result, not her stored name or date of birth.
3. **Birth notice linking.** The hospital can find an existing sandbox birth notice through the mother's or father's ID.
4. **Ministry of Interior checks.** The registrar sees identity, residence, marriage and birth evidence, with its source and the time it was checked.
5. **Benefit eligibility.** IDPoor and NSAF use household coverage from the sandbox. NSAF keeps the yes or no answer, not the poverty category.
6. **IDPoor household update.** After registration, IDPoor confirms the birth with the civil registry, then adds the baby if the household qualifies.
7. **Event messages.** Birth messages use the sandbox's event format. The gateway checks them and records them in the audit log.
8. **Data sources panel.** The exchange console shows whether the app is using sandbox or local data.
9. **Duplicate birth warning.** The hospital is warned about a possible duplicate, with twins and other multiple births taken into account.

### Changes to pre-existing work

- **New order of steps.** The hospital now sends the birth notice only to the commune. IDPoor and NSAF are told after the birth is registered.
- **Immunization removed.** The service and its portal were taken out because they were out of scope.
- **Tests, documentation, translations and deployment** were updated to match.

### Size of the change

From the last pre-existing commit (`439efd5`) to `b52a928`: 87 files changed, 3,671 lines added and 1,247 lines removed.

## 4. What is real and what is simulated

- The CamDX sandbox data is fictional and provided by the organizer. The app can only read it.
- Registration, certificates, household updates, payments and the exchange gateway are our own simulation.
- The app is not connected to the real CamDX or to any government system.

The full list is in the [README](README.md#implemented-vs-simulated).

## 5. How to check this

```bash
# Every commit with its date, author and AI credit
git log --reverse --date=iso --format='%h | %ad | %an | %s | %(trailers:key=Co-Authored-By,valueonly,separator=%x2C)'

# Pre-existing version
git show --stat 439efd5

# Everything that changed during the event
git diff --stat 439efd5 b52a928
```
