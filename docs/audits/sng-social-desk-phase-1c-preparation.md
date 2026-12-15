# SNG LABS Command Center — Social Desk Phase 1C Preparation

**Status:** Preparation / documentation only — awaiting owner approval  
**Date:** 2026-12-02  
**Database used for read context:** isolated local `sng_growth_os_dev`  
**Production / Preview writes:** None  
**Brand Brain DB writes:** None  
**Growth Brief approvals:** None  
**Buffer / Discord publishing / billable AI:** None

Baselines:

- `docs/audits/sng-social-desk-phase-0-audit.md`
- `docs/audits/sng-social-desk-phase-1-completion.md`
- `docs/audits/sng-social-desk-phase-1a-validation.md`
- `docs/audits/sng-social-desk-phase-1b-completion.md`
- `docs/audits/brand-brain-v2-review-template.md`
- Phase 1B exported Brand Brain profiles (priority seven)

Brand packages:

- [`docs/audits/brand-brain-v2/`](brand-brain-v2/)

---

## Verdict

Phase 1C proposes an **evolutionary** update: retain Brand Brain V1 architecture, enrich generation context gaps, add a minimum **Product Reality** layer, revise priority-brand strategy proposals, and prepare Growth Briefs as **DRAFT / proposed** only.

**Stop for owner approval before any schema, database, or application implementation.**

---

## 1. Existing architecture retained

Four intelligence layers (existing + additive):

| Layer | Existing structure | Role |
|---|---|---|
| **1. Brand Brain** | `Brand` strategic fields + `brandBrainVersion` / `brandBrainConfiguredAt` | Permanent product identity and editorial strategy |
| **2. Product Reality** | **Additive (proposed)** — prefer new revisioned companion; do not overload Brand Brain | Verified capabilities, readiness, limitations, destinations, approved CTAs, trusted sources |
| **3. Growth Brief** | `BrandGrowthBrief` (DRAFT / CURRENT lineage, `stage`, offer, motion, audience) | Current business objectives and marketing direction |
| **4. Operational Context** | Opportunities, Events, Campaigns, Activations, Relationships, reviewed measurements | Actual activity and evidence for a generation run |

Reuse (no duplicate strategy systems):

- `resolveGenerationContext` / `buildStrategySnapshot` / `applyStrategyGate`
- `GenerationRun.resolvedContext` provenance
- Brand Brain editor + Growth Brief UI patterns
- Audit events for strategy writes
- Deferred Social Desk exclusion (`socialDeskPriority = DEFERRED`)

Deferred brands **FantasyTrack** and **Eyez on the Prize**: profiles preserved; remain excluded from default AI Lab generation and publishing enablement.

---

## 2. Proposed technical changes (implementation plan — not executed)

### 2.1 Generation context gaps (`objectives`, `preferredContent`, `relevantUrls`)

| Gap | Proposed mapping | Precedence / guardrail |
|---|---|---|
| `objectives` | Include under `brandBrain.staticObjectives` **and** surface CURRENT Growth Brief `primaryMotion` / `offer` / `priorityAudience` as `strategy.growthBrief` (already present) | **CURRENT Growth Brief objectives/motion take precedence** when present and effective; static Brand `objectives` remain background identity/history, labeled as such so the model does not treat outdated static goals as current campaign direction |
| `preferredContent` | Map to `brandBrain.preferredContent` | Soft editorial guidance (“prefer these modes/topics when context fits”); **not** a rigid quota or mandatory checklist |
| `relevantUrls` | Map only through **Product Reality verified destinations** (not raw Brand URL presence) | A stored URL **does not** establish that a product is live; public CTAs require Product Reality `publicParticipationAvailable` / approved CTA + verified destination record |

Prompt/system-rule updates (post-approval):

1. Label strategy provenance: Growth Brief `id`, `revision`, `stage`, `approvedAt`, `effectiveAt`.
2. Prefer Growth Brief offer/motion over static objectives for external CREATE recommendations.
3. Use preferred content as preference weights inside allowed content modes.
4. Restrict public CTAs to Product Reality–approved destinations and CTA strings.
5. Retain existing factual, affiliation, and strategy-gate guardrails unchanged in intent.

### 2.2 Product Reality — minimum additive representation

**Recommendation:** Add a revisioned `BrandProductReality` (or equivalently named) companion with DRAFT/CURRENT lineage mirroring Growth Briefs — rather than inventing a second Brain or inferring readiness from websites.

| Requirement | Proposed field | Rule |
|---|---|---|
| Product readiness | `readiness` enum (e.g. CONCEPT / DEVELOPMENT / PUBLIC_DEMO / PRE_LAUNCH / PUBLIC / GA) | Owner-set; never inferred from URL |
| Verified current capabilities | `verifiedCapabilities[]` | Only verified product behavior |
| Known limitations | `knownLimitations[]` | Explicit non-capabilities |
| Verified public destinations | `destinations[]` `{ url, label, verifiedAt, purpose }` | Presence ≠ live product |
| Public participation availability | `publicParticipationAvailable` boolean + notes | Gates “join/vote/play” CTAs |
| Approved calls to action | `approvedCtas[]` | Subset eligible for public copy |
| Trusted data sources | `trustedDataSources[]` | What generation may cite as product truth |
| Verification date | `verifiedAt` | Freshness |
| Owner approval / revision | `status`, `revision`, `approvedBy`, `approvedAt`, `supersedesId`, `evidence` | Same lineage pattern as Growth Briefs |

Generation context addition (post-approval): `productReality` object beside `brandBrain` and `strategy`.

**Do not:** convert proposed features or commercial applications into verified capabilities; do not treat `relevantUrls` alone as readiness.

### 2.3 ExactStat Growth Brief reconciliation

Isolated DB currently has ExactStat `BrandGrowthBrief` revision 1: **DRAFT / DEVELOPMENT** (“no public destination verified”).

Phase 1C proposal: **revise that DRAFT** (or supersede with DRAFT r2) to match verified simulation-demo reality — **do not** approve a conflicting CURRENT brief until owner verification. No CURRENT write in this assignment.

### 2.4 AI Lab activation follow-on (see §6)

Documented only: env setup, model validation, token/cost capture, limits, first owner-authorized test. **No external AI requests in 1C prep.**

---

## 3. Brand-by-brand strategic change summary

| Brand | Headline / promise direction | Material V2 themes | Review package |
|---|---|---|---|
| SNG LABS | Building What Comes Next in Sports (retain spectator→participant thesis) | Partnerships, innovation, studio credibility; LinkedIn + X; no routine product narration | [`brand-brain-v2/sng-labs.md`](brand-brain-v2/sng-labs.md) |
| ExactStat | Predict the exact number · Beyond Binary | Reconcile DEVELOPMENT → verified public simulation demo; exact markets; simulation labeling | [`brand-brain-v2/exactstat.md`](brand-brain-v2/exactstat.md) |
| RankEyeQ | Prove you know ball / RankEyeQ keeps score | Retain competition-first; weekly FF; distinguish participant classes | [`brand-brain-v2/rank-eye-q.md`](brand-brain-v2/rank-eye-q.md) |
| Handicap Hero | How deep can you go? | Retain confidence ordering / survival; free-to-play responsibility | [`brand-brain-v2/handicap-hero.md`](brand-brain-v2/handicap-hero.md) |
| Team-M8tes | The game is better with your person | Dating-forward retained; no unsupported checkout claims | [`brand-brain-v2/team-m8tes.md`](brand-brain-v2/team-m8tes.md) |
| Stadium Slop | Fans in the building decide what's good | Consumer vs commercial partner tracks; MLB offseason / MLS pilots | [`brand-brain-v2/stadium-slop.md`](brand-brain-v2/stadium-slop.md) |
| VoteYourCast | The greatest show yet to be made | Entertainment-first casting; keep pre-launch until voting verified | [`brand-brain-v2/vote-your-cast.md`](brand-brain-v2/vote-your-cast.md) |

---

## 4. Readiness verification gaps (owner / repository)

| Brand | Must verify before treating as CURRENT Product Reality |
|---|---|
| ExactStat | Public simulation demo scope; https://exact-stat.com; what “simulated pools/payouts” may say; no real-money/customer-winnings claims |
| RankEyeQ | https://rankeyeq.com live surfaces; which boards/results APIs or operator exports are trusted |
| Handicap Hero | https://www.handicap-hero.com contest states; bot card provenance |
| Team-M8tes | https://www.team-m8tes.com; no payment/subscription/checkout advertising unless verified |
| Stadium Slop | https://www.stadiumslop.com; on-site verification rules; pilot pipeline facts |
| VoteYourCast | https://voteyourcast.com; public voting **not** live until verified; image/rights posture |
| SNG LABS | https://www.snglabs.com; partnership claims remain stage-accurate |
| All | Social Desk primary/secondary network priorities vs registered inventory slots |

Anything unverified stays `UNKNOWN` / `REQUIRES_OWNER_OR_REPO_VERIFICATION` in brand packages.

---

## 5. Owner decisions required

1. Approve or amend each brand’s KEEP / UPDATE / REMOVE / UNKNOWN table.
2. Confirm ExactStat simulation demo capabilities and allowable simulation language.
3. Confirm VoteYourCast remains pre-launch for public voting.
4. Approve Product Reality model approach (revisioned companion vs lighter JSON on Brand).
5. Approve generation-context mapping for objectives / preferredContent / verified destinations.
6. Approve DRAFT Growth Brief proposals (still not CURRENT).
7. Authorize a later AI activation assignment (env + spend) — separate from 1C prep.
8. Explicitly authorize any future Buffer / Discord phase (not 1C).

---

## 6. AI activation readiness (next assignment — not this one)

| Item | Prep note |
|---|---|
| Existing API | OpenAI Responses API `POST /v1/responses` + strict JSON schema (`lib/ai-lab/openai-provider.ts`) |
| Secure local setup | Server-only `OPENAI_API_KEY` + `AI_MODEL` in gitignored local env; never Production copy-paste into chat |
| Model compatibility | Owner-selected Responses-capable model; validate structured-output compliance with one authorized dry run later |
| Token usage capture | **Gap:** not persisted today — propose storing usage on `GenerationRun` when API returns usage |
| Cost tracking | Estimate from model price card × tokens; display on AI Lab run detail |
| Limits | Propose max output tokens + AbortSignal timeout (45s already); optional daily run cap |
| Error handling | Existing FAILED run + public message; keep |
| First test | Owner-authorized only; prefer INTERNAL_STRATEGY or DO_NOT_POST-safe brand; no publishing |

**No external AI requests authorized in Phase 1C preparation.**

---

## 7. Remaining publishing integration dependencies

- Zero verified publisher connections / publishing disabled (Phase 1B inventory).
- Buffer OAuth, capability discovery, Discord webhooks: Phase 2+.
- Manual publication path remains the only post-approval distribution record method.
- Product SourceEvent integrations (ExactStat / RankEyeQ / Handicap Hero / VoteYourCast) still unauthorized.

---

## 8. Proposed Growth Brief index (all DRAFT / proposed)

| Brand | Primary motion (proposed) | Package section |
|---|---|---|
| SNG LABS | Commercial relationships + studio recognition | `sng-labs.md` |
| ExactStat | Product demonstrations + commercial interest | `exactstat.md` (reconcile existing DRAFT) |
| RankEyeQ | Weekly contest participation + ranking credibility | `rank-eye-q.md` |
| Handicap Hero | Contest participation + confidence-ranking competition | `handicap-hero.md` |
| Team-M8tes | Consumer awareness + user acquisition | `team-m8tes.md` |
| Stadium Slop | Team/venue pilots (MLB offseason + MLS) | `stadium-slop.md` |
| VoteYourCast | Launch awareness + editorial prep (+ post-launch participation when verified) | `vote-your-cast.md` |

---

## Stop

**No Brand Brain database writes, Growth Brief approvals, schema changes, production changes, external publishing, or billable AI calls were performed.**

Await owner approval before implementing Phase 1C changes.
