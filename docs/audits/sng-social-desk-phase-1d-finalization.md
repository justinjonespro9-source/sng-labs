# SNG Social Desk — Phase 1D Finalization (ExactStat)

**Date:** 2026-12-02 (America/Chicago)  
**Database:** `sng_growth_os_dev` @ `localhost` only  
**Status:** STOPPED for owner review  

No Brand Brain apply executed against ExactStat. No Product Reality approval. No Growth Brief activation. No AI. No Buffer. No Production Neon. No deploy.

---

## Updated ExactStat proposal summary

Brand Brain V2 review package expanded to **21 PENDING/reviewable rows** (ExactStat), including:

| Theme | Proposal highlights |
|---|---|
| Core identity | **Predict the exact number.** / **Exact-outcome sports markets. Beyond Binary.** |
| Three growth tracks | (1) Consumer prediction participation · (2) Commercial market innovation / operator evaluation · (3) Potential F2P, sponsorship, team loyalty (proposed) |
| Participation loop | **Predict → Watch → Reveal → React → Return** (`jobsToBeDone`) |
| Primary objective | Establish measurable consumer interest in exact-number predictions and convert that evidence into commercial opportunities |
| Editorial guidance | Flexible ~55% / ~30% / ~15% track mix — **not** mandatory quotas |
| CTA rules | Social discussion CTAs allowed; product join/play/save/reward CTAs blocked until `publicParticipationAvailable` on CURRENT Product Reality |
| Safeguards | Demo $ / simulation labeling; no real-money, customer winnings, guaranteed returns, unverified integrations |

**ExactStat Brand Brain on `Brand` was not mutated** (`corePromise` remains `Pick the exact number.`; `brandBrainVersion` remains `1`).

Campaign template documented at [`exactstat-prediction-campaign-template.md`](./exactstat-prediction-campaign-template.md).

---

## Updated Growth Brief DRAFT summary

| Field | Value |
|---|---|
| Status | **DRAFT** (not CURRENT) · r1 `cmuoy5pcn0002ku8jhe9fks45` |
| Stage | **VALIDATION** (nearest to public demo / commercial validation) |
| Period | 2026-12-02 → 2027-03-02 CT (90 days) |
| Offer | Consumer: Predict the exact number and return for the result · Commercial: Explore the demonstration and evaluate applications |
| Activation | Social/supported-channel prediction (product participation unverified) · Qualified commercial inquiry / demo request |
| Repeat | Fan joins another identifiable prediction campaign |
| Bottleneck | Limited awareness + measurable consumer demand evidence |
| Primary motion | Recurring prediction campaigns on verified market data |
| Success indicators | Prediction submissions, repeat participation, result engagement, demo visits, qualified commercial conversations (**goals ≠ measured performance**) |

---

## Explicit Brand Brain apply action

### Implementation

| Piece | Location |
|---|---|
| Schema | `BrandBrainReviewDecision.APPLIED` + `appliedAt` / `appliedById` / `appliedBrandVersion` on `BrandBrainFieldReview` |
| Migration | `prisma/migrations/20261203010000_brand_brain_apply` (applied to `sng_growth_os_dev`) |
| Pure engine | `lib/command-center/brand-brain-apply.ts` — preview, stale detection, typed parse/validate, transactional apply |
| Server actions | `applyApprovedBrandBrainAction` in `lib/command-center/brand-brain-review-actions.ts` |
| Permissions | Owner/Admin only (`assertCanApplyBrandBrain`) |
| UI | Before/after preview + typed `APPLY` confirmation on Brand Brain V2 review page |

### State machine

1. **Pending review** — `PENDING` / `KEEP` / `UPDATE` / `REMOVE` / `UNKNOWN` / `REJECTED`  
2. **Approved for write** — `APPROVED_FOR_WRITE` (intent only; **never** mutates Brand)  
3. **Applied** — `APPLIED` after explicit apply; immutable thereafter  

### Guarantees

- Only `APPROVED_FOR_WRITE` rows apply  
- Pending / rejected / unknown / already-applied rows unchanged  
- Stale baselines (Brand changed since review capture) blocked  
- Field values validated against mapped Brand column types  
- `brandBrainVersion` increments; audit `brand_brain.apply` stores before/after + review IDs  
- Duplicate apply blocked  
- Confirmation string `APPLY` required  

**Not executed against ExactStat in this phase.**

---

## Social vs product participation

| Kind | Status |
|---|---|
| Social discussion CTAs (“What’s your exact number?”, comments, “How close were you?”) | Allowed as discussion; do not imply saved product picks |
| ExactStat product participation (join/play/save/rewards) | **Unverified** · Product Reality `publicParticipationAvailable = false` |
| Destination / explore CTAs | Still require CURRENT Product Reality verified destinations before authoritative use |

### CTA gate fix

`publicCtaCandidates` previously skipped participation filtering for `PUBLIC_DEMO`, which could treat product join/play CTAs as available when participation was false. Narrowly fixed: with participation disabled, keep social-discussion + explore CTAs; strip product-participation CTAs. AI Lab `publicCtaPolicy.rule` documents the distinction.

---

## Verification gaps (unchanged / preserved)

- Historical fingerprints — not promoted to verified marketing capability  
- Pari-mutuel terminology — not claimed  
- Commercial loyalty / F2P integrations — proposed only  
- ExactStat saved product participation — unverified  
- No CURRENT Product Reality or Growth Brief  

---

## Test / build results

| Check | Result |
|---|---|
| `brand-brain-apply.test.ts` | Pass |
| `brand-brain-apply.integration.test.ts` (local `sng_growth_os_dev`) | Pass — only approved fields apply; pending/rejected preserved; stale blocked; duplicate blocked; version + audit recorded |
| `product-reality/snapshot.test.ts` | Pass — DRAFT not authoritative; social CTAs kept when participation false |
| `npm run typecheck` | Pass |
| `npm run build` | Pass |

---

## Owner review URLs

1. Brand Brain V2 (+ apply preview): http://localhost:3001/command-center/brands/cmuoy5pc20000ku8jbygx2ayx/brain/review  
2. Product Reality DRAFT: http://localhost:3001/command-center/brands/cmuoy5pc20000ku8jbygx2ayx/reality?reality=cmx6zhilm0017kub85o8fd2tj  
3. Growth Brief DRAFT: http://localhost:3001/command-center/brands/cmuoy5pc20000ku8jbygx2ayx/growth?brief=cmuoy5pcn0002ku8jhe9fks45  
4. Campaign template: `docs/audits/exactstat-prediction-campaign-template.md`

Local server should be running on `:3001` with `.env.phase1a.local` (`sng_growth_os_dev`, Google OAuth preserved).

---

## Final owner approval sequence

1. Review Brand Brain V2 rows → set KEEP / UPDATE / REMOVE / UNKNOWN / REJECTED as appropriate.  
2. Mark intended writes as **APPROVED_FOR_WRITE**.  
3. Use **Explicit Brand Brain apply** (before/after preview + type `APPLY`) — optional and separate; not done automatically.  
4. Approve Product Reality DRAFT → **CURRENT** when verification is accepted (`publicParticipationAvailable` stays false until product participation is verified).  
5. Approve Growth Brief DRAFT → **CURRENT** (recommended after Product Reality CURRENT).  
6. Only then treat demo messaging / strategy as authoritative for Social Desk / AI Lab.  
7. Buffer / publishing remains separately unauthorized.

---

## Safety attestation

- Production Neon: not accessed  
- Production deploy: not performed  
- Billable AI: not called  
- Buffer / external publish: not connected  
- ExactStat Brand Brain apply: **not executed**  
- Product Reality / Growth Brief approvals: **not executed**
