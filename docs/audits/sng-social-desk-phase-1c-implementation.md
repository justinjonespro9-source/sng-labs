# SNG LABS Command Center — Social Desk Phase 1C Implementation

**Status:** Isolated local technical implementation complete — stop for owner editorial approvals  
**Date:** 2026-12-02  
**Database:** `localhost:5432` / `sng_growth_os_dev`  
**Production / Preview writes:** None  
**Brand Brain field overwrites:** None  
**Growth Brief CURRENT activations:** None  
**Product Reality CURRENT approvals:** None  
**Buffer / Discord / billable AI:** None

Preparation baseline: `docs/audits/sng-social-desk-phase-1c-preparation.md`

---

## 1. Implementation summary

Phase 1C delivered the approved **technical** architecture without applying unapproved editorial Brand Brain V2 text or activating CURRENT Growth Briefs / Product Reality.

| Capability | Result |
|---|---|
| Product Reality (revisioned DRAFT/CURRENT) | Implemented + UI + generation gate |
| AI context: objectives, preferredContent, Product Reality, Growth Brief precedence | Implemented in resolver + prompt rules |
| Brand Brain V2 owner review rows | Seedable review UI; decisions do **not** mutate Brand |
| Growth Brief 90-day / extended strategy fields | Form + evidence JSON; ExactStat DRAFT reconciled |
| AI safeguards (usage fields, limits, enable flag, mock path) | Implemented; no live API calls made |
| Deferred brands | Unchanged exclusion from default generation |

---

## 2. Files changed (high level)

### Schema / migration
- `prisma/schema.prisma`
- `prisma/migrations/20261202160000_brand_intelligence_phase_1c/migration.sql`

### Product Reality
- `lib/product-reality/types.ts`
- `lib/product-reality/store.ts`
- `lib/product-reality/snapshot.ts`
- `lib/product-reality/snapshot.test.ts`
- `lib/product-reality/server-actions.ts`
- `components/command-center/product-reality-form.tsx`
- `app/command-center/brands/[id]/reality/page.tsx`

### Brand Brain V2 review (non-mutating)
- `lib/command-center/brand-brain-v2-proposals.ts`
- `lib/command-center/brand-brain-review-actions.ts`
- `app/command-center/brands/[id]/brain/review/page.tsx`
- `app/command-center/brands/[id]/page.tsx` (links)

### AI Lab / generation
- `lib/ai-lab/context.ts`
- `lib/ai-lab/prompt.ts`
- `lib/ai-lab/provider.ts`
- `lib/ai-lab/openai-provider.ts`
- `lib/ai-lab/usage.ts`
- `lib/ai-lab/usage.test.ts`
- `lib/ai-lab/actions.ts`
- `app/command-center/ai-lab/page.tsx`

### Growth Brief
- `components/command-center/growth-brief-form.tsx`
- `lib/growth/server-actions.ts`
- `app/command-center/brands/[id]/growth/page.tsx`
- `scripts/reconcile-exactstat-growth-brief-draft.ts`

---

## 3. Schema and migration details

Migration: `20261202160000_brand_intelligence_phase_1c`

| Object | Purpose |
|---|---|
| `ProductReadiness` enum | CONCEPT → GA readiness ladder |
| `BrandProductReality` | Revisioned product truth; partial unique one CURRENT per brand |
| `BrandBrainFieldReview` | Field-level V2 decisions without Brand mutation |
| `GenerationUsageSource` + token/cost columns on `GenerationRun` | Usage metering / estimates |
| `BrandBrainReviewDecision` enum | PENDING / KEEP / UPDATE / REMOVE / UNKNOWN / APPROVED_FOR_WRITE / REJECTED |

Applied successfully to isolated `sng_growth_os_dev` only.

---

## 4. Database isolation confirmation

```
DATABASE_URL host: localhost
database: sng_growth_os_dev
Production Neon (ep-snowy-star): refused by pre-checks
```

Post-migrate verification:

| Check | Result |
|---|---|
| Priority Brand Brain v1 core promises intact | Pass |
| CURRENT Product Reality count | **0** |
| ExactStat CURRENT Growth Briefs | **0** |
| ExactStat DRAFT reconciled with Phase 1C notes | Pass (still DRAFT) |

---

## 5. Generation context changes

`resolveGenerationContext` now includes:

- `brandBrain.staticObjectives` / `preferredContent` / `storedUrls` (+ notes that URLs are not live CTAs)
- `objectives.currentGrowthBrief` with precedence language when CURRENT brief exists
- `productReality` snapshot (`verified: false` unless status CURRENT)
- `publicCtaPolicy` from CURRENT Product Reality only

Prompt rules updated so:

- CURRENT Growth Brief motion/offer precedes static objectives for campaign direction
- Factual / affiliation / Product Reality limitations are never overridden by briefs
- Preferred content is soft guidance
- Stored websites alone cannot authorize public CTAs

Strategy gates (`blockingGaps` → NEEDS_MORE_CONTEXT) retained.

---

## 6. Product Reality interface screenshots

| Asset | Description |
|---|---|
| [`docs/audits/assets/phase1c-product-reality.png`](assets/phase1c-product-reality.png) | Product Reality UI: CURRENT vs DRAFT distinction |
| Live route | `/command-center/brands/[id]/reality` (auth required on `localhost:3001`) |

Owner path: Brand Brain → **Product Reality** → create DRAFT → verify → Approve as CURRENT (separate decision).

---

## 7. Growth Brief management screenshots

| Asset | Description |
|---|---|
| [`docs/audits/assets/phase1c-growth-brief.png`](assets/phase1c-growth-brief.png) | Growth strategy DRAFT with 90-day / extended evidence fields |
| Live route | `/command-center/brands/[id]/growth` |

Extended fields stored in `evidence` JSON: `strategyPeriodDays`, `secondaryObjective`, `channelPriorities`, `contentCadence`, `successIndicators`, `readinessDependencies`.

ExactStat existing DRAFT r1 notes/evidence reconciled; **not** approved CURRENT.

---

## 8. Test and build results

| Check | Result |
|---|---|
| Vitest (`lib/product-reality`, `lib/ai-lab`, related) | Pass |
| Broader Social Desk / growth suite | Pass (after usage pricing fix) |
| `tsc --noEmit` | Pass |
| `next build` | Pass |
| Billable AI requests | **None** |
| External publishing | **None** |

---

## 9. Owner review instructions

1. Sign in at `http://localhost:3001` with allowlisted Google account (`.env.phase1a.local`).
2. Open each priority brand from Brand Brain.
3. **V2 review** (`/brain/review`): Load Phase 1C proposals → set KEEP/UPDATE/… decisions.  
   - `APPROVED_FOR_WRITE` records intent only; it does **not** change Brand Brain fields.
4. **Product Reality** (`/reality`): Enter verified facts only as DRAFT; approve CURRENT only after verification.  
   - Keep proposed/future capabilities in the proposed/unverified fields.
5. **Growth strategy** (`/growth`): Edit DRAFT briefs (90-day effective→review). Do not approve CURRENT until Product Reality / Brain decisions are ready.
6. ExactStat: review reconciled DRAFT notes; still requires explicit approval later.
7. FantasyTrack / Eyez on the Prize: leave deferred; no V2 seed required.

---

## 10. Remaining Phase 1D decisions

1. Owner field-level Brand Brain V2 decisions → authorized Brand write step.
2. Product Reality CURRENT approvals per priority brand (ExactStat simulation language critical).
3. Growth Brief CURRENT approvals (ExactStat first).
4. Whether `APPROVED_FOR_WRITE` should unlock a dedicated “apply Brand Brain patch” action.
5. Preview/Production promotion path (still blocked by Preview isolation issues from 1A/1B).
6. Buffer / Discord publishing remains Phase 2+.

---

## 11. AI activation readiness

| Item | Status |
|---|---|
| OpenAI Responses implementation | Ready |
| `OPENAI_API_KEY` / `AI_MODEL` | Still required for live generation |
| `AI_GENERATION_ENABLED=false` | Can hard-disable even if keys present |
| `AI_MAX_OUTPUT_TOKENS` / `AI_REQUEST_TIMEOUT_MS` / `AI_MAX_REQUESTS_PER_HOUR` | Configurable |
| Token fields on `GenerationRun` | Ready |
| `AI_PRICE_INPUT_PER_1M_USD` / `AI_PRICE_OUTPUT_PER_1M_USD` | Optional estimates (not invoices) |
| Mocked generation helper | `generateMockExecutionForTests` (non-billable) |
| First live test | **Not authorized** in this assignment |

---

## Stop

Technical Phase 1C implementation is complete on isolated local only.

**Await owner editorial approvals before Brand Brain writes, Product Reality CURRENT activation, Growth Brief CURRENT activation, billable AI, Buffer, or production deployment.**
