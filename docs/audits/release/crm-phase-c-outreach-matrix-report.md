# Phase C — Organization Outreach Matrix & Commercial Intelligence

**Status:** Implemented locally and validated on isolated Neon. **Production release: NO-GO** until owner review and explicit cutover approval.

**Date:** 2026-12-15  
**Scope:** Local development + isolated Neon rehearsal only. No Production merge, migration, seed, deploy, or data changes.

---

## 1. Existing architecture review

Phase C reuses the Phase A/B CRM and sports foundation graphs:

| Layer | Models / modules | Role |
|---|---|---|
| Sports graph | Sport / League / Market / Team / Venue | Denominators and filters |
| CRM graph | Organization / Contact / ContactEmployment / Relationship / RelationshipActivity | Source of truth |
| Bridges | Organization↔Team, Organization↔League, RelationshipCampaign | Membership and league resolution |
| Product evidence | ContactProductInterest + `listCrmBrandOptions` | Brand-scoped interest (9 brands) |
| Campaigns | Campaign, CampaignActivation, Campaign↔Organization | Targeting / membership ≠ attribution |
| Ops follow-ups | Relationship.nextAction / nextFollowUpAt, GrowthAction | Owner-approved work |
| Content | Opportunity (content) | **Not** used as commercial deals |

No parallel CRM was introduced.

---

## 2. Implemented functionality

- Route [`/command-center/outreach-matrix`](../../../app/command-center/outreach-matrix/page.tsx) under Operate navigation.
- Code commercial lane registry (6 lanes) — no Prisma entity.
- Derived org engagement (`currentEngagement` + `peakEngagement`) with multi-path path counts.
- Summary metrics over the **full filtered population** (not the page).
- All-time vs campaign-specific reporting scopes.
- Filters: lane, type, league, sport, market, lifecycle, campaign, brand, department, product interest, outreach status, follow-up, presets, search, sort, pagination (50).
- Matrix rows with coverage, products, engagement, owner next actions vs inferred gaps.
- Product interest summary (`campaignAttributed: false` always).
- Quick actions deep-linking existing org / contact / relationship workspaces.
- URL filter state for round-trips from org detail (`from` query preserved in links).

---

## 3. Reused functionality

- [`lib/command-center/crm-brands.ts`](../../../lib/command-center/crm-brands.ts) — all 9 brands regardless of publish/AI status.
- [`lib/crm/stages.ts`](../../../lib/crm/stages.ts), [`lib/crm/departments.ts`](../../../lib/crm/departments.ts), org unanswered heuristics.
- Contact directory filter/href/pagination pattern.
- Existing org + contact workspaces for execution.
- Environment badge (LOCAL / PREVIEW / PRODUCTION) unchanged.
- Publishing / AI / Social Desk gates unchanged.

---

## 4. Additive schema changes and migrations

**None.** No Phase C migration. No duplicate status fields on Organization.

Accepted temporary limitation: peak engagement uses current stage snapshots + dated activities because there is no `RelationshipStageHistory` table. This is disclosed in the UI and loader output.

An additive index would only be justified after measured load issues; not required at ~200 orgs.

---

## 5. Commercial lane classification approach

**Code registry** in [`lib/crm/commercial-lanes.ts`](../../../lib/crm/commercial-lanes.ts):

1. Fan Engagement & Loyalty  
2. Sports Gaming & Prediction Markets  
3. Entertainment & Media  
4. Advertising & Verified Attention  
5. Social & Consumer Partnerships  
6. Corporate Development  

Each lane maps preferred `OrganizationType[]` + canonical brand keys. Filtering is a discovery preset; no auto-created campaigns or outreach. One org/contact may appear in multiple lanes.

---

## 6. Routes and navigation changes

- Added Operate item **Outreach Matrix** → `/command-center/outreach-matrix`.
- Key `outreach-matrix` excluded from scaffold sections in [`lib/command-center/navigation.ts`](../../../lib/command-center/navigation.ts).

---

## 7–13. Screenshots and examples

Evidence directory: [`docs/audits/release/evidence/crm-phase-c-2026-12-15/`](evidence/crm-phase-c-2026-12-15/)

| File | Content |
|---|---|
| `phase-c-portfolio-overview-desktop.png` | Portfolio overview + metrics + filters (LOCAL badge) |
| `phase-c-mlb-active-teams.png` | MLB active teams: 30 eligible, live foundation denominator 30 |
| `phase-c-exactstat-operator-lane.png` | Sports gaming lane + ExactStat brand filter |
| `phase-c-entertainment-media-kfan.png` | Entertainment/media lane — KFAN (no league required) |
| `phase-c-portfolio-mobile-390.png` | Mobile 390px usability |

**Relationship gaps (live):** KFAN — owner action “Send segment outline” takes precedence; inferred suggestions for single-contact path and overdue follow-up. Vikings ExactStat view — awaiting-response paths + department gaps, owner “Send intro note” first.

**Product interest:** ExactStat introduced/interested shown from `ContactProductInterest` only; brand association alone never counted. Campaign views label brand interest as non-campaign-attributed.

---

## 14. Complete metric definitions

Implemented in [`lib/crm/outreach-matrix-metrics.ts`](../../../lib/crm/outreach-matrix-metrics.ts) and engagement derivation in [`lib/crm/outreach-matrix-engagement.ts`](../../../lib/crm/outreach-matrix-engagement.ts).

| Metric | Definition |
|---|---|
| Population size | Unique organizations after **all** applied filters (structural + engagement/follow-up), all pages |
| With personnel | Orgs with ≥1 Contact |
| Connection requested | Orgs with ≥1 `CONNECTION_REQUESTED` path (reported separately) |
| Established connections | Orgs with ≥1 path at `CONNECTED` or stronger — **excludes** `CONNECTION_REQUESTED` |
| Introduced | Orgs with introduction evidence (stage / activity / product interest INTRODUCED+) |
| Responded | Orgs with ENGAGED+ evidence |
| Response rate | Responded ÷ Introduced (null if introduced = 0) |
| Expressed interest | Orgs with INTERESTED+ CRM indicator |
| Interest rate | Expressed interest ÷ Introduced (null if 0) |
| Meeting conversion | Meeting scheduled ÷ Introduced (null if 0) |
| Open commercial discussions | Actionable INTERESTED / MEETING / DEMO / PILOT — **excludes** PARTNER |
| Secured partnerships | `PARTNER` stage — separate from open discussions |
| Overdue follow-ups | Orgs with ≥1 active non-DNC overdue `nextFollowUpAt` |
| Untouched | No personnel and no stronger engagement |
| Campaign members | Membership via relationship campaignId/links, Campaign.organizations, or activations |
| Attributed campaign activity | `RelationshipActivity.campaignId = selected campaign` only |

**Summary vs page:** metrics always use the complete selected population. UI copy states this explicitly.

**Active-team coverage:** when league + active TEAM filters apply, foundation denominator is live `Organization` count (`type=TEAM`, `franchiseLifecycle=ACTIVE`) — never hardcoded 30. League offices and future expansion are excluded from that denominator.

---

## 15. Campaign attribution rules

1. **Membership ≠ execution.** Adding a contact/relationship to a campaign does not backfill historical activities.
2. **Attributed activity** requires `RelationshipActivity.campaignId`.
3. **Product interest** is brand-scoped only; never presented as campaign-generated.
4. Unattributed historical outreach remains visible in all-time scope; campaign scope shows it as absent attributed activity.
5. Campaign-targeted orgs with zero contacts remain discoverable via membership/targeting associations when present.

---

## 16. Query and performance considerations

- Structural org query + bulk contacts/relationships + `groupBy` activity aggregates (pattern from `relationship-read`).
- Engagement filters applied in memory on the candidate set **before** pagination.
- Acceptable at ~200 orgs; designed for growth to thousands without N+1 nested activity includes.
- Temporary limitation: full candidate set loaded for derived status filters (not SQL-pushed engagement ranks). Revisit if org count grows into high thousands.
- No duplicate reporting tables introduced.

---

## 17. Local test results

- Vitest: **16/16** passed (`outreach-matrix-engagement.test.ts`, `outreach-matrix-filters.test.ts`).
- `npx tsc --noEmit`: clean.
- Script: `npm run crm-phase-c:validate-local` → **ok: true**  
  Evidence: [`evidence/crm-phase-c-2026-12-15/local-validation.txt`](evidence/crm-phase-c-2026-12-15/local-validation.txt)

Covered scenarios include: CONNECTION_REQUESTED ≠ CONNECTED; peak vs current with DNC; partner ≠ open commercial; non-sports without league/market; VoteYourCast brand availability; ExactStat lane; campaign membership vs attributed activity; product interest not campaign-attributed; pagination metric integrity; fixture cleanup.

---

## 18. Isolated Neon validation results

| Field | Value |
|---|---|
| Branch | `phase-c-outreach-matrix-2026-12-15` |
| Branch ID | `br-autumn-mode-awmoyoqq` |
| Endpoint | `ep-morning-king-awyrm2pp` (non-Production) |
| Assert | `assert-rehearsal-neon-db.ts` → ok, productionRefused |
| Validation | **ok: true** (same scenario suite) |

Evidence: [`branch-identity.json`](evidence/crm-phase-c-2026-12-15/branch-identity.json), [`rehearsal-validation.txt`](evidence/crm-phase-c-2026-12-15/rehearsal-validation.txt).

Production host `ep-snowy-star-awqzs6ol` was hard-refused by validation scripts.

---

## 19. Existing data preservation checks

- Validation fixtures use `phase-c-validation` keys and are deleted in `finally`.
- No Production writes.
- No brand association overwrites; CRM brand selectors unchanged from PR #33.
- Owner Production records untouched (no migrate/deploy).
- Local org count restored after fixture cleanup (198 → 203 → cleanup).

---

## 20. Desktop and mobile usability findings

- Desktop: readable metric grid, preset pills, multi-column filters, horizontal scroll on matrix table.
- Mobile 390px: metrics stack; filters remain usable; table requires horizontal scroll (acceptable for dense CRM).
- Navigation: Outreach Matrix visible under Operate with LOCAL badge.
- Practical workflow preserved: filter → open org → contacts/relationships → return via filter URL.

---

## 21. Outstanding limitations

| Limitation | Notes |
|---|---|
| No stage-transition history | Peak engagement cannot reconstruct unsupported historical stages |
| Engagement filter in memory | Fine now; may need SQL later at much larger scale |
| Campaign.organizations sparsely used | Membership primarily via relationships; targeting M2M still supported when present |
| Formal deal pipeline | Out of scope — no contract values / forecasting |
| Expandable row UI | Secondary detail shown in columns + gaps panel; further column configurability future |
| VoteYourCast CRM orgs | Brand available in selectors; local inventory may have few MEDIA orgs until owner adds them |

---

## 22. Production release-readiness assessment

### NO-GO for Production

Required before any cutover:

1. Owner review of this report + screenshots.  
2. Explicit Production GO.  
3. Fresh Production counts immediately before cutover (owner is actively entering records).  
4. Recovery checkpoint on Neon.  
5. Application deploy only after approval — **no schema migration expected**.

Phase C does not require a Prisma migration for cutover.

---

## 23. Recommended next implementation step

After owner GO for Phase C Production cutover (separate authorization):

1. Merge Phase C application code.  
2. Deploy Production (no migration).  
3. Smoke `/command-center/outreach-matrix` with LOCAL→PRODUCTION badge and fresh counts.  

**Then (future, not Phase C):** Phase D Daily Business Development Queue — surface overdue/awaiting paths as an execution queue without automated messaging.

---

## Implemented vs proposed future

| Implemented now | Future (out of scope) |
|---|---|
| Outreach Matrix + commercial intelligence | Phase D daily BD queue |
| Derived engagement + gaps | Automated task generation |
| Campaign vs all-time attribution | Phase E AI-assisted BD |
| Code commercial lanes | Formal deal / revenue pipeline |
| Human-controlled deep links | LinkedIn scraping / auto messaging |

---

## Key source files

- [`lib/crm/commercial-lanes.ts`](../../../lib/crm/commercial-lanes.ts)
- [`lib/crm/outreach-matrix-engagement.ts`](../../../lib/crm/outreach-matrix-engagement.ts)
- [`lib/crm/outreach-matrix-metrics.ts`](../../../lib/crm/outreach-matrix-metrics.ts)
- [`lib/crm/outreach-matrix-filters.ts`](../../../lib/crm/outreach-matrix-filters.ts)
- [`lib/crm/outreach-matrix.ts`](../../../lib/crm/outreach-matrix.ts)
- [`app/command-center/outreach-matrix/page.tsx`](../../../app/command-center/outreach-matrix/page.tsx)
- [`scripts/validate-crm-phase-c.ts`](../../../scripts/validate-crm-phase-c.ts)
