# Phase A — Master Sports Foundation Implementation Report

**Date:** 2026-12-15  
**Foundation version:** `sports-foundation-phase-a-v1`  
**Source:** `SNG_SPORTS_FOUNDATION_PHASE_A`  
**Verified at:** `2026-12-15`  
**Scope:** Local isolated `sng_growth_os_dev` only — no production migrate/seed/deploy

## Decisions implemented

| Decision | Result |
|---|---|
| CRM org shells for teams + 7 leagues | Implemented |
| Preserve MN/PHI + Gophers | Preserved |
| No NCAA expansion | College not seeded; `minnesota-gophers` untouched |
| No auto contacts/relationships/campaigns/activities | Confirmed by regression counts |
| Active vs future expansion | `FranchiseLifecycleStatus` on Team + Organization |
| Stable IDs | `Team.key` / `franchiseKey`; `Organization.key` = `org:team:…` / `org:league:…` |

## Migration

`prisma/migrations/20261215160000_sports_org_foundation_phase_a`

Additive:

- `OrganizationType.LEAGUE`
- `FranchiseLifecycleStatus` (`ACTIVE` | `FUTURE_EXPANSION` | `INACTIVE` | `HISTORICAL`)
- `Team`: `franchiseKey`, `lifecycleStatus`, foundation provenance
- `League`: `websiteUrl`, foundation provenance
- `Organization`: `key`, `primaryTeamId`, `leagueId`, `franchiseLifecycle`, foundation provenance
- FKs/indexes for Team/League bridges

## Expected vs verified team counts

| League | Expected active | Catalog active | Future expansion (announced) |
|---|---:|---:|---:|
| MLB | 30 | 30 | 0 |
| MLS | 30 | 30 | 0 |
| NFL | 32 | 32 | 0 |
| NHL | 32 | 32 | 0 |
| NBA | 30 | 30 | 0 |
| WNBA | 15 | 15 | 3 (Cleveland Sirens 2028; Detroit 2029; Philadelphia 2030) |
| NWSL | 16 | 16 | 2 (Atlanta City FC; Columbus Flight — 2028) |
| **Total** | **185** | **185** | **5** |

Authoritative checks used: MLB.com / ESPN team lists; MLS 2026 Competition Guidelines; in-repo NFL foundation; NHL.com teams; NBA membership; WNBA FAQ + expansion announcements; NWSL 2026 Competition Rules + teams page.

## Local apply results (`sng_growth_os_dev`)

| Entity | Create | Reuse | Update | Conflict |
|---|---:|---:|---:|---:|
| Sport | 5 | 2 | 0 | 0 |
| League | 7 | 0 | 0 | 0 |
| Market | 50 | 2 (MN, PHI) | 0 | 0 |
| Venue | 145 | 0 | 0 | 0 |
| Team | 181 | 0 | 9 (existing MN/PHI pro keys) | 0 |
| Organization | 197 (190 TEAM + 7 LEAGUE) | 0 | 0 | 0 |

Post-apply DB:

- Sports 5 · Leagues 7 · Markets 52 · Venues 145
- Active pro teams 185 · Future expansion 5 · Gophers 1
- Org TEAM 190 · Org LEAGUE 7 · KFAN 1
- Contacts 1 · Relationships 1 · Activities 1 (unchanged)

## Idempotency

Second `--apply` produced **0** creates for teams, organizations, and markets.

## Identifier reconciliation

- Reused markets: `minnesota-twin-cities`, `philadelphia`
- Updated existing team keys (9): Vikings, Twins, Timberwolves, Wild, United, Eagles, Phillies, 76ers, Flyers — filled `leagueId`, `franchiseKey`, venue/provenance without deleting
- New MN/PHI coverage: `minnesota-lynx`, `philadelphia-union` (+ other markets nationally)
- KFAN left untouched (no coerced key)
- Gophers not given a pro org shell

## Duplicate / conflict policy

- Conflicts reported (never silent merge) for: name/key org mismatches, abbreviation collisions, type coercion refusal
- Dry-run and apply: **0 conflicts**

## Regression — Pro Sports Fan Engagement Outreach

| Check | Result |
|---|---|
| Campaign present ACTIVE | Yes |
| Brands | `exactstat`, `eyez-on-the-prize`, `sng-labs`, `stadium-slop` |
| Meetings Scheduled target | id preserved · value **2** |
| Contacts / relationships / activities | Unchanged (1/1/1) |
| Gophers team key | Present |

## Commands

```bash
npm run sports-foundation:dry-run
npm run sports-foundation:apply-local   # local sng_growth_os_dev only
```

Remote requires `ALLOW_REMOTE_SPORTS_FOUNDATION_SEED=true` (still not authorized for Production).

## Code delivered

- `lib/sports-foundation/**` — catalog, version, seed, stats, tests
- `scripts/seed-sports-foundation.ts`
- `package.json` scripts
- Migration above

## Explicitly not in Phase A

Contact enrichment, employment history, product interest, referrals, outreach matrix, BD daily queue, LinkedIn/email automation, production migrate/seed/deploy.

## Recommended next step

Owner review of this report + dry-run/apply artifacts under `.release-artifacts/sports-foundation/`.  
Then authorize **isolated Neon clone rehearsal** of migration + `sports-foundation` seed (still no Production). Phase B CRM enrichment remains blocked until separately approved.
