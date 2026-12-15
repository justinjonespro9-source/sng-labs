# Phase A — Isolated Neon Rehearsal Report

**Date:** 2026-12-15  
**Catalog:** `sports-foundation-phase-a-v1`  
**Migration:** `20261215160000_sports_org_foundation_phase_a` (+ 3 prior Command Center migrations required on Production lineage)  
**Mode:** Isolated Neon branch only — Production migrate/seed/deploy **not** executed

## 1. Environment safety

| Item | Value (redacted) |
|---|---|
| Neon project | `sng-command-center` (`bitter-mountain-…`) |
| Production branch | `main` (`br-square-shape-…`) |
| Production endpoint | `ep-snowy-star-awqzs6ol` · db `neondb` |
| Rehearsal branch | `phase-a-sports-foundation-2026-12-15` (`br-divine-heart-…`) |
| Rehearsal endpoint | `ep-red-boat-awdjiz5k` · db `neondb` |
| App git baseline | `release/command-center-phase-1` @ `5614d2d…` (+ Phase A uncommitted work) |

Safeguards:

- Seed hard-refuses Production host `ep-snowy-star-awqzs6ol` even when remote seed is allowed.
- Remote seed requires `REHEARSAL_NEON_ENDPOINT_ID` exact match to `DATABASE_URL`.
- Verified refuse: pointing seed at Production → `REFUSE Production Neon host`.
- All rehearsal writes targeted `ep-red-boat-…` only.

## 2. Migration results

Against rehearsal endpoint only:

| Migration | Result | Duration |
|---|---|---|
| `20261202010000_social_desk_account_registry` | Applied |  |
| `20261202160000_brand_intelligence_phase_1c` | Applied |  |
| `20261203010000_brand_brain_apply` | Applied |  |
| `20261215160000_sports_org_foundation_phase_a` | Applied |  |
| **Total migrate deploy** | **4 pending → applied** | **~3.2s** |

Production-derived clone started at **16** finished migrations; repo has **20**.

## 3. Before → after counts (Production-derived clone)

| Entity | Before | After | Notes |
|---|---:|---:|---|
| Sport | 3 | 5 | +basketball/soccer alignment |
| League | 4 | 8 | +MLB/MLS/NHL/NBA/WNBA/NWSL; **NCAAF preserved** (not foundation) |
| Market | 38 | 60 | 22 created · 30 reused; 8 non-catalog markets retained |
| Venue | 42 | 155 | |
| Team (all) | 52 | 199 | includes college/NCAAF rows preserved |
| Team ACTIVE pro (7 leagues) | — | **185** | matches catalog |
| Team FUTURE_EXPANSION | — | **5** | matches catalog |
| minnesota-gophers | 1 | 1 | preserved |
| Organization | 1 (KFAN) | 198 | 190 TEAM + 7 LEAGUE + KFAN |
| Contact | 0 | 0 | no seed-created contacts |
| Relationship | 0 | 0 | unchanged |
| RelationshipActivity | 0 | 0 | unchanged |
| Campaign | 12 | 12 | unchanged |
| CampaignActivation | 1 | 1 | unchanged |
| Opportunity | 3 | 3 | unchanged |
| GrowthProgram | 2 | 2 | unchanged |
| SocialAccount | 0 | 0 | Production had none |
| Brand | 7 | 7 | unchanged |
| BrandProductReality / BB reviews | n/a → 0 | 0 | tables created by migrate; empty |
| User / AuditEvent | 1 / 46 | 1 / 46 | unchanged |

## 4. Seed by league (after)

| League | ACTIVE | FUTURE_EXPANSION |
|---|---:|---:|
| MLB | 30 | 0 |
| MLS | 30 | 0 |
| NFL | 32 | 0 |
| NHL | 32 | 0 |
| NBA | 30 | 0 |
| WNBA | 15 | 3 |
| NWSL | 16 | 2 |

CRM shells: **190 TEAM + 7 LEAGUE = 197** professional orgs (+ KFAN retained).

## 5. Reconciliation / conflicts

| Finding | Resolution |
|---|---|
| Catalog key `la-clippers` vs Production `los-angeles-clippers` (NBA/LAC) | Catalog key aligned to `los-angeles-clippers` before apply |
| Dry-run after fix | **0 conflicts** |
| Apply | **0 conflicts** |
| College teams (Gophers, NCAAF rows) | Preserved; no pro org shells created for them |
| KFAN | Preserved |

## 6. Idempotency

Second apply: **0** creates for teams, organizations, markets.

Apply wall time (dry-run + apply + idempotent re-apply in one script invocation): ~**238s** on rehearsal (dominated by per-row remote round-trips).

## 7. Data preservation / campaign regression

| Check | Result |
|---|---|
| No new contacts / relationships / activities | **Pass** |
| Campaigns / activations / opportunities unchanged | **Pass** |
| Brands / growth programs / user unchanged | **Pass** |
| MN + PHI markets present | **Pass** |
| Gophers preserved | **Pass** |
| **SNG LABS — Pro Sports Fan Engagement Outreach** | **Not present on Production-derived data** (local-only previously). Cannot validate ACTIVE / 4 brands / Meetings Scheduled=2 against Production clone. |

## 8. Application / UI verification

| Check | Result |
|---|---|
| `npm run build` with rehearsal `DATABASE_URL` | **Pass** |
| `tsc --noEmit` / foundation vitest | **Pass** |
| Markets query (MN/PHI/Toronto) with expanded teams | **Pass** |
| TEAM org shell selectable for Relationship create | **Pass** (temp BD thread on Vikings org + brand + campaign link) |
| FUTURE_EXPANSION distinguishable (`cleveland-sirens`, PHI WNBA expansion) | **Pass** |
| Temp rehearsal relationship cleaned up | **Pass** (0 remaining) |
| Browser OAuth UI walkthrough | Not completed (owner Google login required); data-layer CRM workflows verified |

### Usability notes

- Markets page will list **60** markets (heavier than Production’s 38).
- Relationships org picker will include **197** new shells — may need search/filter UX in a later phase (not Phase A).
- Lifecycle is on Team/Organization; existing UI may not label FUTURE_EXPANSION until a small display affordance is added.

## 9. Production deployment sequence (when authorized)

1. Confirm Production endpoint still `ep-snowy-star-…` (dashboard).
2. Neon PITR / branch snapshot of Production `main`.
3. `prisma migrate deploy` on Production (4 migrations; schema before app).
4. Deploy app release that understands new columns/enums.
5. `sports-foundation` dry-run against Production with explicit allow flags **or** prefer: run seed only after a fresh Production clone validation.
6. Apply seed; re-run for idempotency; verify counts + KFAN/Gophers + CRM zero-delta for contacts/relationships.
7. Keep AI/Buffer off until separate authorization.

**Do not** activate app code requiring Phase A columns before migrations land.

## 10. Backup / recovery

| Failure | Recovery |
|---|---|
| Seed validation/conflict | Transactional abort (tool); fix catalog/aliases; re-run |
| Bad migrate on clone | Drop rehearsal branch; recreate from Production |
| Bad Production migrate (post-auth) | Neon PITR / branch restore; prefer forward-fix for additive schema |
| Bad seed on Production | Prefer targeted deletes of foundation-tagged rows (`foundationSource=SNG_SPORTS_FOUNDATION_PHASE_A`) over whole-DB restore — **not implemented as a tool yet; plan before Production apply** |

## 11. Duration estimates (Production)

| Step | Rehearsal observed | Production estimate |
|---|---|---|
| Migrate deploy (4) | ~3s | ~5–15s |
| Foundation seed apply + idempotent | ~4 min | ~5–10 min (network/compute) |
| Verification queries | <1 min | <2 min |

## 12. GO / NO-GO

### Conditional GO for Production migrate + seed — after owner acknowledgment of discrepancies

**GO** for:

- Additive migrations on Production
- Foundation seed of 185 ACTIVE + 5 FUTURE teams and 197 CRM shells
- Safety gates and idempotency proven on Production-derived clone

**Must acknowledge before Production:**

1. **Pro Sports Fan Engagement Outreach is not on Production** — local campaign/target checks do not apply to Production data.
2. **Markets will become 60** (not exactly 52) because Production already has extra markets.
3. **Total Team rows will exceed 190** because college/NCAAF rows remain.
4. Catalog Clippers key is now `los-angeles-clippers` (Production-aligned).
5. Recommend a **foundation rollback/cleanup runbook** before Production seed.
6. Rotate the rehearsal DB password if the connection string was exposed in local tool logs; delete/expire the rehearsal branch when finished.

**NO-GO** remains for: Phase B, outreach matrix, BD daily queue, merge/deploy without explicit post-report approval, and any Production action until the above is accepted.

## Artifacts (gitignored)

- `.release-artifacts/sports-foundation-rehearsal/branch-identity.json`
- `.release-artifacts/sports-foundation-rehearsal/before.json`
- `.release-artifacts/sports-foundation-rehearsal/after.json`
- `.release-artifacts/sports-foundation-rehearsal/.env.rehearsal.local` (credentials — do not commit)
