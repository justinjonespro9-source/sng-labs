# Phase B — CRM & Personnel Enrichment Report

**Date:** 2026-12-15  
**Branch:** `feature/crm-phase-b-personnel-enrichment`  
**Mode:** Local development + isolated Neon rehearsal only  
**Production:** **not** migrated, merged, or deployed

## Summary

Phase B extends the existing CRM (Organization / Contact / Relationship / RelationshipActivity / RelationshipCampaign) into a multi-personnel sports BD system. No parallel CRM. Sports graph and CRM graph remain separate. Phase A foundation counts stayed intact in both local and rehearsal validation.

## Schema changes (additive)

Migration: `prisma/migrations/20261215220000_crm_phase_b_personnel_enrichment`

| Change | Detail |
|---|---|
| `Contact` enrichment | `department`, `seniority`, `phone`, `linkedInUrl`, `informationSource`, `lastVerifiedAt`, `preferences`, `doNotContact`, `employmentStatus` |
| `ContactEmployment` | Historical + current affiliations; org reassignment preserves history |
| `ContactProductInterest` | Per contact × brand interest with evidence/notes/dates |
| `RelationshipStage` | Added Phase B stages; legacy stages preserved |
| `ActivityType` | Added `LINKEDIN`, `INTRODUCTION`, `REFERRAL` |
| New enums | `ContactEmploymentStatus`, `ContactSeniority`, `ProductInterestStatus` |

### Product interest rule

`INTERESTED` requires evidence text. Introduction alone cannot imply expressed interest.

### Relationship stages

Phase B UI prioritizes: Identified → Connection requested → Connected → Introduced → Responded → Interested → Meeting scheduled → Demonstration completed → Referred → Unresponsive → Not interested → Do not contact. Legacy stages remain selectable and labeled “(legacy)”.

## UI / UX

| Surface | What shipped |
|---|---|
| Header env badge | Unmistakable **LOCAL / PREVIEW / PRODUCTION** from `COMMAND_CENTER_RUNTIME_ENV`, else DB host class, else `VERCEL_ENV`. Production Neon host forces PRODUCTION class; mismatch warns. No credentials shown. |
| `/command-center/organizations` | Searchable org list + **Fast LinkedIn relationship entry** + add org with duplicate acknowledgment |
| `/command-center/organizations/[id]` | Personnel, product interest, outreach timeline, unanswered (contact-scoped), follow-ups, campaigns, content opportunities, historical personnel, add contact / LinkedIn relationship |
| Relationships detail | Link to org workspace; Phase B stages; enriched activity types; outbound blocked when contact `doNotContact` |

## Screenshots

- `docs/audits/release/evidence/crm-phase-b-2026-12-15/screenshot-organizations-list-local.png` — org list + **LOCAL** badge
- `docs/audits/release/evidence/crm-phase-b-2026-12-15/screenshot-org-detail-vikings-local.png` — Vikings workspace with multi-personnel, DNC, ExactStat interest, timeline, follow-ups, employment history

## Validation

### Local (`sng_growth_os_dev`)

- Migration applied
- `scripts/validate-crm-phase-b.ts` → all assertions true
- Unit tests: duplicates, runtime env, foundation catalog — pass
- `npm run build` — pass

### Isolated Neon rehearsal

| Item | Value |
|---|---|
| Branch | `phase-b-crm-2026-12-15` (`br-holy-queen-awnc7bj4`) |
| Endpoint | `ep-billowing-union-awo2csvz` (not Production) |
| Parent | Production `main` |
| Migration | Phase B applied |
| Validation | all assertions true |

Key rehearsal before→after: orgs 198→198, campaigns 12→12, foundation teams 190→190; contacts/relationships created only for validation fixtures.

## Regression / safety

- No automated outbound LinkedIn/email
- No scraping
- No silent org/contact merges (warnings + explicit acknowledge)
- Do-not-contact blocks outbound activity logging
- Org is not auto-marked unresponsive from one contact
- Phase C/D (outreach matrix, BD daily queue) not implemented

## Usability findings

1. Fast LinkedIn entry is the right primary workflow for current LinkedIn relationships.
2. Org list with 198 shells needs search (shipped); later Phase C matrix will need stronger filters.
3. Validation fixture names appear in UI until cleaned — expected for local/rehearsal only.
4. `.env.local` still can point at Production; `dev:command-center` asserts local DB, and the header badge uses host class — keep using `npm run dev:command-center`.

## Recommended next step

1. Owner walkthrough on local: enter 3–5 real LinkedIn relationships on Vikings / KFAN; confirm badge stays **LOCAL**.
2. Optionally keep rehearsal branch for a second operator pass, then delete when done.
3. When ready: authorize **Phase B Production migrate + app deploy** as a separate cutover (same pattern as Phase A). Do **not** proceed without that approval.
4. After Production Phase B: begin Phase C organization outreach matrix design (still no automation).
