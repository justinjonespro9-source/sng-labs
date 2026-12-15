# Phase B Production Cutover — Preflight

**Date:** 2026-12-15  
**Current Production git SHA (origin/main):** `0cede9b` (Phase A merge PR #31)  
**Proposed release branch:** `feature/crm-phase-b-personnel-enrichment`  
**Proposed release tip SHA:** `32178e5` (+ docs refinement commit if present)  
**Commits vs Production:** `a7771bf` (Phase A cutover docs) → `255fe59` (Phase B core) → `84f2da3` (contact edit) → `32178e5` (Contacts directory)

## Scope inclusion matrix

| Approved capability | In proposed release? |
|---|---|
| Contact / personnel enrichment | Yes |
| Employment history | Yes |
| Structured product interests | Yes |
| Relationship stages / activity types | Yes |
| Organization detail workspace | Yes |
| Individual contact workspace + edit | Yes |
| Progressive enrichment | Yes |
| Org personnel quick actions | Yes |
| Master Contacts directory | Yes |
| Duplicate warnings | Yes |
| Do-not-contact controls | Yes |
| Environment badge | Yes |
| Existing CRM / campaign integrations | Yes (extended, not replaced) |

## Explicitly excluded

- Phase C outreach matrix  
- Phase D daily BD queue  
- Automated messaging / LinkedIn scraping  
- Unapproved AI execution  
- Local→Production data copy (Ziggy Wilf, validation fixtures, local fan engagement campaign)

## Identity confirmation

| Item | Value |
|---|---|
| Vercel project | `sng-labs` (account `justinjonespro9-source`) |
| Neon project | `bitter-mountain-51652786` |
| Production branch / DB | `main` / `neondb` |
| Production endpoint | `ep-snowy-star-awqzs6ol` (sanitized) |
| Public aliases | `www.snglabs.com`, `snglabs.com`, `sng-labs.vercel.app` |

## Pre-cutover Production counts (read-only)

See `evidence/crm-phase-b-production-2026-12-15/before-counts.json`.

- Campaigns 12 · Organizations 198 · Contacts **0** · Relationships **0**  
- Active foundation teams **185** · Future expansion **5** · TEAM orgs **190** · LEAGUE orgs **7**  
- KFAN 1 · Gophers teams 2 · Ziggy Wilf in Production **0**  
- `publishingEnabled` social accounts **0**

## Recovery checkpoint

| Item | Value |
|---|---|
| Branch | `pre-phase-b-2026-12-15` |
| Id | `br-billowing-frog-aw7lc31t` |
| Parent | Production `main` |

## Isolated final rehearsal

Prior rehearsal `phase-b-crm-2026-12-15` covered core schema only. Final edit + directory changes rehearsed on:

| Item | Value |
|---|---|
| Branch | `phase-b-final-2026-12-15` (`br-mute-surf-awkrjszc`) |
| Endpoint | `ep-noisy-surf-awlbp6ri` (not Production) |
| Migration | `20261215220000_crm_phase_b_personnel_enrichment` applied |
| Validations | core / contact-edit / contacts-directory — all `ok: true` |

## Build / tests

- `vitest` CRM + runtime-environment: pass  
- `npm run build`: pass; routes include `/command-center/contacts` and `/command-center/contacts/[id]`

## Accepted future optimizations

- Mobile horizontal scrolling on Contacts directory  
- In-memory sort for last communication / next follow-up  

## Abort assessment

Gates clear for authorized migrate → merge → deploy. Temporary `scripts/inspect-*` / `probe-neon*` remain untracked.
