# Phase A Production Cutover — Final Report

**Date:** 2026-12-15  
**Final status:** **GO**

## Deployment references

| Item | Value |
|---|---|
| Previous Production deploy SHA | `df53607` (Nov 11, 2026) · `dpl_AU8XKpYMdLuMLWYYDfRpLCfrBaUM` |
| New Production git SHA (merged `main`) | `0cede9b` |
| Phase A foundation commit | `06ec3ed` |
| Evidence tip commit | `d1fea63` |
| PR | [#31](https://github.com/justinjonespro9-source/sng-labs/pull/31) (merged) |
| New Production deployment | `dpl_4bnhzwqEyg1pbYQvvM8zYXcqULsJ` · `sng-labs-eulk1emtl-…` |
| Production aliases | `www.snglabs.com`, `snglabs.com`, `sng-labs.vercel.app` |
| Vercel project | `sng-labs` / `prj_sROtEKSIUwVkZLF0fs9HCwyu6xfB` |
| Neon project / branch / DB | `bitter-mountain-51652786` · `main` · `neondb` |
| Production endpoint | `ep-snowy-star-awqzs6ol` (sanitized id only) |

## Migrations

Applied in order via `prisma migrate deploy` against Production unpooled endpoint:

1. `20261202010000_social_desk_account_registry`
2. `20261202160000_brand_intelligence_phase_1c`
3. `20261203010000_brand_brain_apply`
4. `20261215160000_sports_org_foundation_phase_a`

**Result:** success · all 20 repo migrations now finished on Production.

## Seed

| Check | Result |
|---|---|
| Catalog version | `sports-foundation-phase-a-v1` |
| Production dual-key authorization | required + used |
| Dry-run conflicts | **0** |
| Apply conflicts | **0** |
| Idempotent re-apply creates (teams/orgs/markets) | **0** |
| Regression preserved (contacts/relationships/activities/Gophers) | **true** |

## Record counts

| Metric | Before | After |
|---|---:|---:|
| Campaigns | 12 | 12 |
| Organizations | 1 | 198 |
| Contacts | 0 | 0 |
| Relationships | 0 | 0 |
| Relationship activities | 0 | 0 |
| Teams | 52 | 199 |
| Markets | 38 | 60 |
| Brands | 7 | 7 |
| Users | 1 | 1 |
| Activations | 1 | 1 |
| Opportunities | 3 | 3 |
| Metric definitions | 0 | 0 |
| Social accounts | 0 | 0 |
| Active foundation teams | — | **185** |
| Future expansion foundation teams | — | **5** |
| TEAM org shells (`org:team:*`) | — | **190** |
| LEAGUE org shells (`org:league:*`) | — | **7** |

### League-by-league foundation teams

| League | ACTIVE | FUTURE_EXPANSION |
|---|---:|---:|
| MLB | 30 | 0 |
| MLS | 30 | 0 |
| NFL | 32 | 0 |
| NHL | 32 | 0 |
| NBA | 30 | 0 |
| WNBA | 15 | 3 |
| NWSL | 16 | 2 |
| **Total** | **185** | **5** |

### Existing data preservation

- KFAN MEDIA organization retained.
- Gophers teams retained (2).
- Existing 12 campaigns + 1 activation + 3 opportunities unchanged.
- No contacts/relationships/activities created.
- Fan engagement campaign intentionally absent (not a regression).

## Recovery & security

| Item | Status |
|---|---|
| Recovery checkpoint branch | `pre-phase-a-2026-12-15` (`br-green-darkness-awum0auf`) from Production `main` |
| Rehearsal branch deleted | `phase-a-sports-foundation-2026-12-15` / `br-divine-heart-awit6884` |
| Local rehearsal credential file removed | `.release-artifacts/.../.env.rehearsal.local` |
| Temporary migrate env scrubbed | yes |
| Sensitive artifacts gitignored | `.release-artifacts/`, `.env*` |
| Production credential rotation | **not performed** (per owner approval) |
| Sanitized evidence | `docs/audits/release/evidence/` |

## Live application verification

| Check | Result |
|---|---|
| `www.snglabs.com` HTTP 200 | pass |
| Sign-in UI loads (Google allowlist) | pass |
| Command Center routes auth-gated (307 → `/sign-in`) for markets, campaigns, relationships, social-accounts, scorecards, AI Lab | pass |
| Production CRM samples (NFL league org, Minnesota Vikings team org, KFAN) | pass (DB read-only) |
| `publishingEnabled` social accounts | **0** |
| AI / Buffer env keys in Production check env | absent / fail-closed |
| Publications | 0 |
| Authenticated owner UI walkthrough (create campaign / activate / scorecard write) | **deferred to owner Google sign-in** — no artificial Production writes performed |

## Outstanding issues

1. Owner must complete authenticated interactive smoke after Google sign-in (markets/CRM browse, campaign recreate).
2. Production still has **0** `GrowthMetricDefinition` rows — create “Meetings Scheduled” (or equivalent) before assigning numeric targets.
3. Local `.env.local` historically pointed at Production Neon — treat local Command Center carefully to avoid environment mix-ups.
4. Temporary untracked inspect/probe scripts remain local-only (not in release).

## Phase B

Contact enrichment, outreach matrix, BD daily queue, automated LinkedIn/email — **out of scope / not released**.

---

## Owner: recreate Pro Sports Fan Engagement Outreach on Production

Use **https://www.snglabs.com** (not local).

1. Sign in with your approved Google account (`admin@snglabs.com`).
2. Open **Command Center → Campaigns**.
3. Click **Create Campaign**.
4. Attach growth program **Fan Game-Day Experience** (or the Production equivalent program name if labeled differently).
5. Name: **Pro Sports Fan Engagement Outreach** (or your preferred Production title).
6. Associate brands: **SNG LABS**, **Stadium Slop**, **ExactStat**, **Eyez on the Prize**.
7. Set planning window roughly **2026-12-15 → 2026-12-31** (or Jan 1 end if matching local).
8. Open **Scorecards** (or campaign targets UI): create metric definition **Meetings Scheduled** / key `meetings_scheduled` if missing, activate it, then assign numeric target **2** on the campaign.
9. Transition campaign **PLANNING → ACTIVE** when ready.
10. Create activations only as needed — do not expect the local-only campaign row to appear automatically.

Absence of this campaign before you recreate it is expected and approved.
