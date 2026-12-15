# SNG LABS Command Center — Social Desk Phase 1B Completion

**Status:** Operational readiness complete on isolated local DB — stop for owner review  
**Date:** 2026-12-02  
**Production changes:** None  
**Live publishing / Buffer / Discord messages / billable AI calls:** None

Baselines reviewed:

- `docs/audits/sng-social-desk-phase-0-audit.md`
- `docs/audits/sng-social-desk-phase-1-completion.md`
- `docs/audits/sng-social-desk-phase-1a-validation.md`

Companion artifacts:

- Brand Brain V2 template: `docs/audits/brand-brain-v2-review-template.md`
- Screenshots: `docs/audits/assets/phase1b-social-accounts-matrix.png`, `docs/audits/assets/phase1b-social-accounts-management.png`

---

## 1. Implementation summary

Phase 1B refined the existing Social Desk without rebuilding Command Center architecture.

| Area | Change |
|---|---|
| Fixture hygiene | Narrow cleanup script removed `Acceptance Local (test)` graph from `sng_growth_os_dev`; operational views exclude `acceptance-local` |
| Social Accounts | DB-derived summary metrics; platform glyphs; matrix cells link to account details; compact brand-grouped management table; Add Destination behind top CTA; no test brand defaults |
| Canonical semantics | Registry / Brand Brain / Account Health / Queue continue on shared `SocialAccount` + `Brand` records; existence ≠ manual verification ≠ provider connection ≠ publishing permission |
| Brand Brain | Priority brands listed before deferred; all seven priority brands have configured brains including VoteYourCast; V2 review template prepared (no unapproved rewrites) |
| Live Desk | Week defaults from imported slate when present; empty schedule messaging clarifies isolated-DB ingestion gap vs invented events |
| Today / Account Health / Engagement | Clearer empty states; Account Health distinguishes no connections from healthy connected queue; Engagement remains deferred scaffold |
| AI Lab | Documented readiness; env vars remain the live generation blocker; no billable calls initiated |
| Validation | Focused vitest + `tsc --noEmit` + `next build` passed |

---

## 2. Environment safety

| Check | Result |
|---|---|
| Mutating DB target | `localhost:5432` / `sng_growth_os_dev` via `.env.phase1a.local` |
| Production Neon (`ep-snowy-star-…`) | Not used for migrate/seed/cleanup |
| Auth | Google OAuth + `AUTH_ALLOWED_EMAILS` preserved; review server `AUTH_URL=http://localhost:3001` |
| Production deploy | Not performed |
| Preview DNS | `preview.snglabs.com` remains NXDOMAIN / unavailable |
| Neon Preview isolation on this workstation | Still blocked (mislabelled local Preview files point at Production; Vercel env pull returns `[SENSITIVE]`) |

**Review server:** `http://localhost:3001` with `.env.phase1a.local` (requires authorized Google sign-in).

---

## 3. Fixture cleanup results

### Identification

Confirmed exclusive acceptance fixture brand:

| Field | Value |
|---|---|
| key | `acceptance-local` |
| name | `Acceptance Local (test)` |
| Dependencies before cleanup | 1 social account, 1 angle, 1 draft, 1 publication, 1 approval, 1 opportunity, 6 growth measurements, 2 metric definitions, 2 growth briefs, 1 portfolio priority, 1 campaign target, 1 growth action |

Script: `scripts/cleanup-acceptance-local-fixture.ts`  
npm: `npm run social-desk:cleanup-acceptance-local`  
Guards: refuses `ep-snowy-star`; requires `localhost` / `127.0.0.1` / known Preview host `ep-cold-sun`.

### Before → after (isolated DB)

| Entity | Before | After |
|---|---:|---:|
| Brand `acceptance-local` | 1 | 0 |
| Fixture social accounts | 1 | 0 |
| Fixture angles | 1 | 0 |
| Fixture drafts | 1 | 0 |
| Fixture publications | 1 | 0 |
| Fixture approvals | 1 | 0 |
| Fixture opportunities | 1 | 0 |
| Fixture growth measurements | 6 | 0 |
| Operational slotted destinations | 35 | 35 |
| Priority Brand Brain profiles | 7 | 7 |

Legitimate brand / campaign / CRM records were not deleted. Automated test fixtures remain in code/tests, not in the operational review DB.

Defense-in-depth: `lib/command-center/operational-brands.ts` keeps `acceptance-local` out of Social Accounts, Brand Brain list, AI Lab brand picker, Queue, Opportunities, and Account Health even if a fixture is reintroduced.

---

## 4. Social Account Registry screenshots

| Asset | Description |
|---|---|
| [`docs/audits/assets/phase1b-social-accounts-matrix.png`](assets/phase1b-social-accounts-matrix.png) | Summary metrics + Portfolio Matrix with glyphs (DB-derived snapshot) |
| [`docs/audits/assets/phase1b-social-accounts-management.png`](assets/phase1b-social-accounts-management.png) | Compact brand-grouped management table + Add destination CTA |

Note: Live authenticated UI screenshots require owner Google session on `localhost:3001`. Assets above were rendered from the same DB-derived registry counts/matrix used by the page so inventory verification does not depend on an interactive login in this agent session.

---

## 5. Database-derived inventory reconciliation

Observed slotted inventory on `sng_growth_os_dev` after cleanup:

| Metric | Expected | Observed |
|---|---:|---:|
| Total destinations | 35 | 35 |
| Priority destinations | 28 | 28 |
| Existing priority accounts | 18 | 18 |
| Priority accounts requiring creation | 10 | 10 |
| Deferred destinations | 7 | 7 |
| Deferred accounts requiring creation | 3 | 3 |
| Verified publisher connections | — | 0 |
| Verified Discord connections | — | 0 |
| Publishing enabled | — | 0 |

Misleading “28/28 readiness” wording was replaced with labeled **registered destination** counts and an explicit note that registration ≠ connection ≠ publishing readiness.

---

## 6. AI generation readiness assessment

| Question | Finding |
|---|---|
| Fully implemented? | **Yes** — resolve context → OpenAI Responses API → structured schema → strategy gate → `GenerationRun` persistence → optional draft handoff |
| API / SDK | `POST https://api.openai.com/v1/responses` via `fetch` in `lib/ai-lab/openai-provider.ts` (no separate OpenAI SDK package required) |
| Model config | Server env `AI_MODEL` (any Responses-capable model string); provider label `openai` |
| Structured output | Strict JSON schema `marketing_execution` / `generatedExecutionSchema` |
| Brand Brain context | Consumed as authoritative brand strategy in prompt (`lib/ai-lab/prompt.ts` + `context.ts`) |
| Campaign / opportunity context | Optional IDs resolved into execution + strategy snapshot; Create Draft requires existing Opportunity |
| Factual guardrails | System rules forbid inventing facts; strategy `blockingGaps` forces `NEEDS_MORE_CONTEXT` for non-internal channels |
| Draft persistence | `createDraftFromGenerationRun` → `ContentDraft` + audit; does not publish |
| Error handling | Failed runs stored with `status=FAILED` + public error message; config throws `AiProviderConfigurationError` |
| Token / cost visibility | **Not implemented** in UI/run records beyond provider/model fields |
| Mock / fixture testing | Unit tests inject mock `MarketingExecutionProvider` without network (`lib/ai-lab/provider.test.ts`, draft/schema/strategy tests) |

**Missing env vars are the only live generation blocker** for an otherwise complete service path, assuming a valid OpenAI key/model and configured Brand Brain for the selected brand.

---

## 7. Secure AI configuration instructions (owner)

Do **not** copy Production secrets into local files casually. Prefer a local-only override that is gitignored.

1. Create or edit **`.env.phase1a.local`** (or a dedicated `.env.ai.local` sourced only for local review). Keep it out of git.
2. Add **server-only** values (never `NEXT_PUBLIC_`):

```bash
OPENAI_API_KEY="sk-..."   # owner-created project key with spend limits
AI_MODEL="gpt-4.1"        # or another Responses-capable model the owner selects
```

3. Restart the local review server so Next.js picks up env (`PORT=3001` + sourced local env file).
4. Confirm AI Lab banner “Generation is currently unavailable” disappears.
5. **Do not** generate until the owner explicitly authorizes a billable test run.
6. Prefer a low spend limit / separate OpenAI project for Command Center local review.
7. Never paste keys into chat, commits, screenshots, or Preview/Production without separate approval.

---

## 8. Brand Brain V2 readiness assessment

| Check | Result |
|---|---|
| Priority brands with Brand Brain configured | **7/7** — `sng-labs`, `team-m8tes`, `stadium-slop`, `exactstat`, `rank-eye-q`, `handicap-hero`, `vote-your-cast` |
| Deferred brands | FantasyTrack, Eyez on the Prize remain configured but excluded from default AI Lab generation |
| UI ordering | Priority section first, deferred second |
| Unapproved AI rewrite of profiles | **Not performed** |
| V2 template | `docs/audits/brand-brain-v2-review-template.md` |

### Outdated positioning flags for Phase 1C (owner review)

| Brand | Flag |
|---|---|
| ExactStat | Onboarding Growth Brief still **DEVELOPMENT**-stage (“no public destination verified”, prototype comprehension). Reconcile against current public simulation demonstration before approving V2 claims. |
| VoteYourCast | Brain includes **PRE-LAUNCH** operating instructions / public-voting prohibitions — confirm current readiness. |
| Product → opportunity integrations | ExactStat / RankEyeQ / Handicap Hero / VoteYourCast still future SourceEvent emitters (not authorized this phase). |

---

## 9. End-to-end content workflow validation results

Traced path:

`Content Opportunity → AI Lab → Generated Execution → Draft → Review → Approval → Scheduled or Manual Publication Record`

| Step | Validation method | Result |
|---|---|---|
| Brand Brain reaches generation | Code review of `resolveGenerationContext` + prompt assembly | Pass |
| Opportunity context preserved | Opportunity ID stored on `GenerationRun`; Create Draft refuses fabricated opportunities | Pass |
| Generated output → draft | `createDraftFromGenerationRun` + draft unit tests | Pass (no live billable generation) |
| Draft edit / review / approve | Existing Queue actions; approval ≠ publish | Pass by design |
| Schedule | Creates READY/scheduled state for verified destinations; no external provider call in Phase 1B | Pass by design |
| Manual publication record | Distinct `Publication` row; requires manual handoff confirmation | Pass by design |
| Fixture activity | Acceptance Local removed; operational filters exclude fixture brand key | Pass |
| Quick-generation UX | Advanced AI Lab remains; recommend optional “Quick generate from Opportunity” deep-link presets (brand + opportunity + channel) without replacing advanced setup — **documented only, not redesigned** | Recommendation only |

---

## 10. Opportunity Discovery findings

| Observation | Cause |
|---|---|
| Content Opportunity Review showed NFL Week 1 with current calendar date | Week defaulted to `1` when no imported events exist; calendar date filter is independent |
| Missing sports events in local DB | **Isolated DB has `nflEvents = 0`** — ingestion/data gap, not invented fixtures |
| Fix applied | Prefer week containing today from imported slate, else latest imported week, else 1; empty-state explains missing import |

### Future product opportunity integration points (not implemented)

| Product | Intended future signal |
|---|---|
| ExactStat | Finalized markets / simulation outcomes → SourceEvent → opportunity recommendation |
| RankEyeQ | Graded predictions / consensus deltas |
| Handicap Hero | Contest survival / confidence-order milestones |
| VoteYourCast | Cast milestones / vote windows (post-launch only) |

No automated product data integrations authorized in Phase 1B.

---

## 11. Today, Engagement, Account Health

| Surface | Phase 1B action |
|---|---|
| Today | Preserved timeline; clearer empty state with links to Queue / Live Desk / Social Accounts |
| Account Health | Summary of slotted / provider-connected / manually verified; empty state distinguishes **no connections** vs **connected with no open issues** |
| Engagement | Scaffold copy clarified: automation deferred; no auto-replies/polling |

Future roadmap (documented only): Today dashboard redesign, engagement automation, Buffer-backed health, token/cost metering in AI Lab.

---

## 12. Remaining blockers

1. Owner Google sign-in required for interactive UI review on `localhost:3001`.
2. `OPENAI_API_KEY` + `AI_MODEL` unset for live generation (intentional until owner authorizes spend).
3. Zero verified publisher connections / publishing disabled (correct until Buffer phase).
4. NFL schedule not imported into isolated DB (Live Desk empty until reviewed import).
5. Preview DNS / Preview Neon credential path still unresolved on this workstation.
6. ExactStat / VoteYourCast Brand Brain readiness language needs owner Phase 1C approval before rewrite.

---

## 13. Phase 1C and Buffer integration readiness

| Gate | Status |
|---|---|
| Registry inventory accurate on isolated DB | Ready |
| Fixture pollution removed from operational views | Ready |
| Canonical account semantics preserved | Ready |
| Brand Brain V2 owner worksheet | Ready (write not started) |
| AI Lab service path | Ready pending owner env + spend authorization |
| Content workflow (non-publishing) | Ready |
| Buffer OAuth / publish / Discord live post | **Not started — blocked until owner accepts Phase 1B and authorizes Phase 2** |
| Production | **Do not deploy** |

**Stop for owner review before Phase 1C or Phase 2.**
