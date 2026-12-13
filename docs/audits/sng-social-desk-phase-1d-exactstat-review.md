# SNG Social Desk — Phase 1D ExactStat Intelligence Population

**Date:** 2026-12-02 (America/Chicago)  
**Database:** `sng_growth_os_dev` @ `localhost` only  
**Brand:** ExactStat (`exactstat` / `cmuoy5pc20000ku8jbygx2ayx`)  
**Status:** STOPPED for owner review — no approvals, no Brand Brain apply, no AI, no Buffer

---

## ExactStat proposal summary

### Brand Brain V2 (review only — not applied)

Expanded ExactStat Phase 1C proposal package to **20 PENDING review rows** covering:

| Field | Proposed direction |
|---|---|
| Product description | Public simulation of exact-outcome markets with Demo $; commercial/loyalty apps provisional |
| Purpose | Demonstrate markets; educate with verified results; explore commercial + consumer + potential loyalty |
| Core promise | **Predict the exact number.** |
| Positioning | **Exact-outcome sports markets. Beyond Binary.** |
| Audiences | Operators / gaming tech / teams / fan-engagement execs + stat-focused fans |
| Messaging pillars | Exact Number; Beyond Binary; Simulated Markets; Verified Results & Fingerprints; Commercial & Loyalty Potential (proposed) |
| Content modes | Product Education; Simulation Results; Exact-Number Discussion; Commercial Outreach; Do Not Post |
| Communication patterns | Exact prompt + always label simulation; cite verified records; no real-money/winnings claims |
| Objectives | Demo understanding; qualified commercial conversations; fan awareness; explore F2P/loyalty without overclaim |
| Approved terminology | Demo $, simulated pool, calculated demo return, finalized result, The Pocket |
| Factual requirements | Simulation vs real-money; CURRENT Product Reality destinations/CTAs only |
| AI operating instructions | Demo language only after CURRENT Product Reality; retain winnings/integration bans |
| CTA rules | Only CURRENT Product Reality CTAs; no join/play unless participation verified |
| Content cadence | 5–7/week when verified context exists |
| Safeguards retained | Real-money, customer winnings, guaranteed returns, unverified integrations, fabricated results |

Brand Brain **V1 fields on `Brand` were not mutated.**

### Product Reality DRAFT r1

- **Status:** `DRAFT` (not CURRENT)
- **Readiness:** `PUBLIC_DEMO`
- **ID:** `cmx6zhilm0017kub85o8fd2tj`
- **Public participation:** `false`
- **Verified capabilities:** 7 (public surfaces observed)
- **Unverified / unknowns:** 4 (recorded separately)
- **Destinations:** homepage, `/markets`, `/results`, `/how-it-works`
- **Proposed CTAs:** 5 explore/discuss CTAs (authoritative only after CURRENT approval)

### Growth Brief DRAFT r1 (reconciled)

- **Status:** `DRAFT` (not CURRENT) — same revision id `cmuoy5pcn0002ku8jhe9fks45`
- **Stage:** `VALIDATION` (nearest enum to “public demonstration / commercial validation”; mismatch documented in notes)
- **Effective → review:** 2026-12-02 → 2027-03-02 CT (90-day horizon)
- Obsolete prototype-only / no-public-destination language removed from active DRAFT
- Evidence stores secondary objective, channels, cadence, success indicators, readiness dependencies
- Success indicators labeled as **proposed goals**, not established performance

---

## Verification results and evidence

| Surface | HTTP | Evidence used |
|---|---|---|
| https://exact-stat.com | 200 | “Beyond Binary”; Demo $ / no real-money disclosure; market-type explainer; network described as vision |
| https://exact-stat.com/markets | 200 | Player markets, combined game outcomes, season/championship listings; simulated pools |
| https://exact-stat.com/results | 200 | Finalized player + game markets; hypothetical Demo $1 returns from frozen books; not paid payouts |
| https://exact-stat.com/how-it-works | 200 | Exact vs range selection; Demo Pool; calculated returns; fee; refunds when no hit |
| Market detail (Mahomes passing yards) | 200 | Exact/Range UI; Demo Pool notes; 15% fee language; `historicalFingerprints: true` in payload |
| /account, /positions | 200 | Routes exist; participation workflow **not** end-to-end verified |

**Isolated DB check:** population script and live `:3001` process both used `postgresql://…@localhost:5432/sng_growth_os_dev`. Google OAuth (`AUTH_URL=http://localhost:3001`) preserved. No Production Neon writes. No deploy. No AI. No Buffer.

---

## Remaining unknowns

1. Whether public visitors can complete a full demo participation flow (Account / My Positions present; join/play not verified).
2. Whether “historical statistical fingerprints” should be promoted from unverified → verified for marketing claim language.
3. Whether to brand simulated pool mechanics as “pari-mutuel” (mechanics visible; term not used on public site).
4. Season-long / championship markets: listed, but season-long finals category currently empty of finalized results.
5. Owner decisions on each Brand Brain V2 row (all still `PENDING`).
6. Whether GrowthStage `VALIDATION` is the owner-accepted stand-in for public demo / commercial validation.

---

## Draft population results

| Artifact | Result |
|---|---|
| Brand Brain V2 review rows | **20** seeded/updated · all `PENDING` · `appliedToBrand: false` |
| Product Reality | **DRAFT r1** created · `PUBLIC_DEMO` · 0 CURRENT |
| Growth Brief | **DRAFT r1** updated in place · `VALIDATION` · 0 CURRENT |
| Brand Brain fields on `Brand` | **Unchanged** |
| Schema / migrations | **None** |

Population script (local-only guard): `scripts/populate-exactstat-phase-1d-drafts.ts`  
Proposal package source: `lib/command-center/brand-brain-v2-proposals.ts` (`exactstat`)

---

## Owner review URLs

1. Brand Brain V2: http://localhost:3001/command-center/brands/cmuoy5pc20000ku8jbygx2ayx/brain/review  
2. Product Reality DRAFT: http://localhost:3001/command-center/brands/cmuoy5pc20000ku8jbygx2ayx/reality?reality=cmx6zhilm0017kub85o8fd2tj  
3. Growth Brief DRAFT: http://localhost:3001/command-center/brands/cmuoy5pc20000ku8jbygx2ayx/growth?brief=cmuoy5pcn0002ku8jhe9fks45  

UI confirmation (authenticated owner session): all three pages render populated DRAFT/review content; pages state that DRAFT / PENDING are not authoritative.

---

## Exact approval sequence

1. **Brand Brain V2 decisions** — set each row to KEEP / UPDATE / REMOVE / UNKNOWN / REJECTED; use `APPROVED_FOR_WRITE` only to mark intent.  
2. **Explicit Brand Brain apply** — after fields are `APPROVED_FOR_WRITE`, owner must run the dedicated apply action. `APPROVED_FOR_WRITE` alone does **not** mutate `Brand`.  
3. **Product Reality** — owner reviews reconciled DRAFT; approve to `CURRENT` only when verification + capabilities/limitations are accepted. Until CURRENT, generation must not treat destinations/CTAs/participation as fact. Keep `publicParticipationAvailable=false` while Demo $ positions remain paused.  
4. **Growth Brief** — after Product Reality CURRENT (recommended dependency), owner approves Growth Brief DRAFT → `CURRENT`.  
5. **Only then** treat demo messaging, CTAs, and strategy as authoritative for Social Desk / AI Lab.  
6. Buffer / publishing remains unauthorized until a separate approval.

---

## Blockers preventing activation

| Blocker | Impact |
|---|---|
| No CURRENT Product Reality | Destinations, CTAs, participation, and demo language are not authoritative |
| No CURRENT Growth Brief | Strategy stage/offer/motion not authoritative |
| Brand Brain not applied | `APPROVED_FOR_WRITE` alone does not mutate `Brand`; explicit apply still required after owner decisions |
| Demo $ product participation paused | Join/play/save Demo $ CTAs must stay disabled (`publicParticipationAvailable=false`) |
| Loyalty / Fan Challenge / Season-Championship / real-money operator claims | Remain future/unverified; fingerprints limited to supported players/stats only |
| Buffer / AI generation not authorized in this phase | No publishing or billable AI |

---

## Brand Brain baseline stale-detection fix (2026-12-03)

Root cause: review `existingValue` baselines were seeded from human-readable proposal summaries (semicolon lists, `(empty)` / `(none stored)`, abbreviated content-mode names, paraphrased arrays) instead of canonical typed Brand serializations. Stale detection compared those summaries to `serializeBrandBrainField` output.

| Metric | Before | After |
|---|---|---|
| APPROVED_FOR_WRITE | 15 | 14 |
| PENDING | 6 | 7 (`jobsToBeDone` renewed) |
| Applyable approved | 4 | 14 |
| Stale approved | 11 | 0 |
| Brand Brain applied | No | No |

Repair script: `scripts/fix-exactstat-bb-baselines-2026-12-03.ts`  
Comparison helpers: `comparableBrandBrainValue` / `baselineForBrandBrainProposal` in `lib/command-center/brand-brain-apply.ts`

---

## Final Product Reality reconciliation (2026-12-02)

Owner-supplied ExactStat production verification (~9:43–9:46 PM CST) reconciled into local DRAFTs only.

| Item | Result |
|---|---|
| Database | `sng_growth_os_dev@localhost` only |
| Brand Brain V2 proposals | 21 PENDING reviews refreshed from verified identity/capabilities/limitations/destinations |
| Product Reality | DRAFT `cmx6zhilm0017kub85o8fd2tj` · readiness `PUBLIC_DEMO` · participation **false** · 10 capabilities · 10 limitations · 6 destinations |
| Growth Brief | DRAFT `cmuoy5pcn0002ku8jhe9fks45` · `VALIDATION` · social ≠ product measurement notes |
| Brand Brain on `Brand` | Unchanged (`brandBrainVersion` 1 · corePromise still “Pick the exact number.”) |
| Provenance | Reference `ops/sng-labs-command-center/exactstat-product-reality-2026-12-02.md` — **unavailable in this repository**; recorded as owner-supplied verification evidence (`inspectedInThisRepository: false`) |
| Dated market snapshot | 17 open / 140 finalized observed 2026-12-02 — evidence only, not permanent Brand Brain facts |
| Approvals / apply / AI / Buffer / Production | **None** |

Reconciliation script: `scripts/reconcile-exactstat-product-reality-2026-12-02.ts`

---

## Safety attestation

- Production Neon: **not accessed**
- Production deploy: **not performed**
- Billable AI: **not called**
- Buffer / external publish: **not connected**
- Approvals performed this phase: **none**
- Brand Brain apply performed: **none**
