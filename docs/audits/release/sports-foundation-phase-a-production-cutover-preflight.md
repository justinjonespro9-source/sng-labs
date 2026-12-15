# Phase A Production Cutover — Preflight

**Date:** 2026-12-15  
**Current Production deploy:** `df53607` (Nov 11, 2026) · `www.snglabs.com`  
**Proposed release branch:** `release/command-center-phase-1`  
**Proposed release SHA:** `06ec3ed`  
**Proposed release contents:** commits `7828a25` → `5614d2d` **plus** Phase A sports-foundation `06ec3ed`

## Scope inclusion matrix

| Area | In proposed release? | Production readiness | Gates preserved |
|---|---|---|---|
| Growth programs | Yes (existing + CC wiring) | Ready | Status enums unchanged |
| Campaigns / activations | Yes | Ready | Manual workflows |
| Scorecards / numeric targets | Yes (`growth_os` + CC UI) | Ready on schema; Production currently has 0 metric defs (owner recreates) | Human measurement review |
| CRM / relationship outreach | Yes | Ready | Manual activity log only |
| Social destination registry | Yes (Phase 1B inventory) | Ready | `publishingEnabled` default false; OAuth/publish gated |
| Brand Brain | Yes (V2 review/apply) | Ready | Explicit APPLY |
| Product Reality | Yes | Ready | DRAFT ≠ CURRENT |
| Growth Briefs | Yes | Ready | CURRENT uniqueness |
| AI Lab | Yes (UI + metering) | **Disabled unless** `AI_GENERATION_ENABLED` + `OPENAI_API_KEY` | Fail-closed |
| Master sports foundation | Yes (Phase A) | Ready (rehearsed) | Seed refuses Production without dual allow flags |

## Explicitly excluded / not activated

- Phase B contact enrichment, outreach matrix, BD daily queue
- Automated LinkedIn/email send or scraping
- Live Buffer / social OAuth publishing (routes/env gated; inventory remains manual)
- Local→Production data sync of fan engagement campaign
- Temporary inspect/probe scripts (not part of release commit)

## Abort assessment

No materially unfinished **ungated** production features identified in the proposed package. AI generation and external publishing remain fail-closed without explicit env enablement.

**Working-tree gate:** Phase A sports-foundation files must be committed before merge; temporary `scripts/inspect-*` / `probe-neon*` must remain untracked.
