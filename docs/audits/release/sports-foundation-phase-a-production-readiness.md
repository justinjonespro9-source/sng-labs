# Phase A — Production Readiness Investigation

**Date:** 2026-12-15  
**Mode:** Investigation & planning only — no Production migrate/seed/deploy/merge/env changes

---

## 1. Confirmed live Command Center database identity

| Layer | Identity (sanitized) |
|---|---|
| Public domain | `https://www.snglabs.com` (also `snglabs.com`, `sng-labs.vercel.app`) |
| Vercel project | `sng-labs` · org `justinjonespro9-sources-projects` |
| Latest Production deployment | `sng-labs-b55ygawj5-…` · Ready · **created 2026-11-11** (~34d ago) |
| Production git SHA | `df53607` — *Mark Team-M8tes as Live in the public portfolio.* (`origin/main`) |
| Production Neon project | `sng-command-center` (`bitter-mountain-…`) |
| Production Neon branch | `main` (`br-square-shape-…`) |
| Production DB endpoint | `ep-snowy-star-awqzs6ol` (direct) / `ep-snowy-star-awqzs6ol-pooler` (pooled) |
| Production database name | `neondb` |
| Production migrations finished | **16** (through `20261001120000_growth_os_v1`) |

**Local Command Center (Phase A validation host):**

| Layer | Identity |
|---|---|
| Startup | `npm run dev:command-center` → asserts localhost + `sng_growth_os_dev` |
| Database | `127.0.0.1` / `localhost` · **`sng_growth_os_dev`** |
| Not Neon | No endpoint id |

**Preview local env files (`.env.preview.check`, `.env.local`):** resolve to the **same Production host** `ep-snowy-star-…-pooler` (mislabelled / contaminated local files — not a separate Preview branch).

**Rehearsal:**

| Layer | Identity |
|---|---|
| Branch | `phase-a-sports-foundation-2026-12-15` (`br-divine-heart-…`) |
| Parent | Production `main` |
| Created | **2026-12-15 15:17 CT** (21:17 UTC) |
| Endpoint | `ep-red-boat-awdjiz5k` · `neondb` |

**Verdict:** Live Production app and the rehearsal parent **do** share the intended Production Neon `main` / `ep-snowy-star-…`. The local Phase A DB is a **different** database.

---

## 2. Location of the owner's active fan engagement campaign

| Database | Campaign present? | Evidence |
|---|---|---|
| **Local `sng_growth_os_dev`** | **YES — ACTIVE** | Created `2026-12-15 11:19 CT`; updated `11:29 CT`; owner user `Justin Jones` (`admin@snglabs.com`); program `Fan Game-Day Experience`; brands `sng-labs`, `stadium-slop`, `exactstat`, `eyez-on-the-prize`; metric `meetings_scheduled` / Meetings Scheduled **target 2**; period start 2026-12-15 → end 2027-01-01 (UI Dec 15–31 CT window) |
| Production `ep-snowy-star-…` | **NO** | 12 campaigns; latest updates Sep 2026; `GrowthMetricDefinition` count **0**; no fuzzy match for “Pro Sports” / “Fan Engagement” |
| Rehearsal `ep-red-boat-…` | **NO** | Faithful clone of Production at fork + foundation seed; still 12 original campaigns; no fan-engagement campaign |
| Preview-labelled local env | **NO** | Same Production endpoint as above |

Campaign row exists **only** on the isolated local Postgres database used by local Command Center.

---

## 3. Root cause of the discrepancy

**Root cause: environment mismatch — not a failed Production write and not a bad rehearsal fork.**

1. On Dec 15 ~11:19 CT the owner created/activated the campaign through Command Center UI while connected to **local** `sng_growth_os_dev` (owner record `Justin Jones` / `admin@snglabs.com` exists there and owns the campaign).
2. Live Production (`www.snglabs.com`) has been on deploy `df53607` since **Nov 11** and continues to use Production Neon `ep-snowy-star-…`.
3. A read-only query of Production **now** still shows **no** such campaign and **zero** metric definitions — so the Dec 15 UI save did not land on Production.
4. Rehearsal was branched from Production `main` at **15:17 CT** (after the local campaign existed). Because Production never had the campaign, the clone correctly lacked it. This is **not** a timing miss on Production data.

**Why local Phase A validation “saw” the campaign:** local regression checks intentionally used `sng_growth_os_dev`, where the owner had just created it.

**Why rehearsal lacked it:** rehearsal = Production-derived; Production never received that write.

---

## 4. Recommended corrective action (not executed)

| Action | Recommendation |
|---|---|
| Do **not** copy/sync local → Production to “fix” this | Avoid silent DB sync; owner-created Production data should be created on Production deliberately |
| Do **not** treat missing campaign as a rehearsal defect | Rehearsal behaved correctly |
| Before/after Production Phase A cutover | Recreate the campaign **on Production** via UI (or a controlled, reviewed seed) once Production schema/app support metric targets as used locally |
| Confirm UI host going forward | Prefer Production URL for Production data; use `npm run dev:command-center` only for local; treat `.env.local` / `.env.preview.*` pointing at `ep-snowy-star` as hazardous |
| Optional | After Phase A Production seed, re-enter Meetings Scheduled target on Production (metric definitions may need to be created there — Production currently has **0** `GrowthMetricDefinition` rows) |

---

## 5–6. Foundation production deployment & recovery runbook

### A. Pre-migration checkpoint

1. Confirm Production endpoint still `ep-snowy-star-…` / branch `main` / db `neondb` (Vercel Production env + Neon console).
2. Create Neon **PITR note / branch snapshot** of Production `main` (e.g. `pre-phase-a-YYYYMMDD`) **before** any migrate.
3. Export read-only counts: Campaign, Organization, Contact, Relationship, Team, Market, Brand, User, `_prisma_migrations`.
4. Confirm owner-critical local-only objects (fan engagement campaign) are **documented as local** until recreated on Production.
5. Abort if Production endpoint identity cannot be confirmed.

### B. Neon backup / restore strategy

| Asset | Use |
|---|---|
| Neon branch snapshot from `main` | Instant recreate of pre-migrate state |
| Neon PITR | Point-in-time undo if migrate/seed corrupts after cutover |
| Application rollback | Redeploy previous Vercel Production deployment (`df53607` lineage until replaced) — **does not** undo DB changes |

### C. Four pending migrations (Production has 16; repo has 20)

| Migration | Purpose | Dependency |
|---|---|---|
| `20261202010000_social_desk_account_registry` | Social account inventory / registry columns | Existing `SocialAccount` |
| `20261202160000_brand_intelligence_phase_1c` | Product Reality / Growth Brief / related brand intelligence | Brand graph |
| `20261203010000_brand_brain_apply` | Brand Brain apply decision support | Brand intelligence tables |
| `20261215160000_sports_org_foundation_phase_a` | `OrganizationType.LEAGUE`, lifecycle, org↔team/league bridges, foundation provenance | Prior schema stable |

Apply **in order** via `prisma migrate deploy` only against the confirmed Production URL after checkpoint.

### D. App / schema compatibility

| Window | Rule |
|---|---|
| Before migrate | Keep current Production app (`df53607`). New app code that **requires** Phase A columns must not deploy first. |
| After migrate, before new app | Additive columns/enums are backward-compatible for old app reads in normal cases; avoid deploying breaking app assumptions. |
| After migrate + seed | Deploy app release that understands foundation fields / CRM shells. |

### E. Foundation seed sequence (Production — when authorized)

1. Set explicit allow flags + **non-Production** rehearsal was already proven; for Production require a dedicated allow checklist (host must be `ep-snowy-star`, still refuse unless owner auth).
2. Dry-run seed → review conflicts (expect Clippers already aligned; college rows preserved).
3. Apply seed once → re-apply for idempotency (expect 0 creates).
4. Verify: 185 ACTIVE pro / 5 FUTURE / 190 TEAM orgs / 7 LEAGUE orgs; KFAN + Gophers preserved; Contact/Relationship/Activity deltas = 0 from pre-seed baseline.

### F. Seed failure recovery

| Failure | Action |
|---|---|
| Dry-run conflicts | **Abort apply.** Fix catalog/aliases. Do not force-merge. |
| Apply mid-failure (transaction abort) | Re-run dry-run; if partial unexpected rows with `foundationSource=SNG_SPORTS_FOUNDATION_PHASE_A`, use targeted cleanup of foundation-tagged rows only (tool to be confirmed before Production). |
| Do **not** whole-DB restore for a clean transactional abort | Prefer re-apply after fix |

### G. Rollback order (distinguish three layers)

1. **Application rollback:** Redeploy previous Vercel Production deployment. Use when UI/regressed but DB additive state is acceptable.
2. **Database recovery (migrate/seed disaster):** Restore Neon branch/PITR to pre-migrate checkpoint. Use when schema/data integrity is wrong.
3. **Seed-only reverse (preferred if migrate OK):** Delete/disable rows tagged with foundation provenance / known org keys `org:team:*` / `org:league:*` created by the seed — **without** deleting KFAN, college teams, or pre-existing campaigns. Requires a reviewed cleanup script before Production use.

**Never** delete existing Production records to force “52 markets / 185 teams only.”

### H. Protect owner-created & post-migrate data

- Pre-seed snapshot of Campaign / Contact / Relationship IDs.
- After seed, diff those tables — must be unchanged.
- If users create new CRM rows after migrate but before seed, seed must not overwrite notes/names (current seeder policy).
- Recreate fan engagement campaign on Production as a **new** owner action after cutover (or explicitly approved import).

### I. Post-deployment smoke tests

- Sign-in (Google allowlist) on Production URL.
- Markets list loads; MN/PHI present.
- New TEAM/LEAGUE orgs visible for Relationship create.
- Existing campaigns (12) still listed; activations intact.
- Create temp Relationship on a seeded org → delete.
- Confirm FUTURE_EXPANSION orgs distinguishable in data (UI label optional).
- AI generation / Buffer still disabled.

### J. Explicit abort conditions

- Cannot confirm Production endpoint ≠ rehearsal/`ep-red-boat`.
- Dry-run reports unresolved conflicts.
- Pre/post Contact/Relationship/Campaign counts diverge unexpectedly during seed.
- Migration deploy errors mid-way without clean finish.
- Owner withholds approval after this investigation.

---

## 7. Credential exposure assessment

| Question | Finding |
|---|---|
| Where did the rehearsal URI appear? | Local agent/terminal output during Neon `connection-string` fetch; written to gitignored `.release-artifacts/sports-foundation-rehearsal/.env.rehearsal.local` |
| Tracked in git? | **No.** `.release-artifacts/` and `.env*` are gitignored; `git ls-files` shows only `.env.example` |
| In docs? | Endpoint ids only (`ep-red-boat-…`) — **no password** in committed docs |
| Shared remote artifacts? | Not pushed (branch ahead locally; artifacts untracked) |

### Recommended remediation (await approval — do not execute Production rotation)

1. **Delete or reset the rehearsal Neon branch** `phase-a-sports-foundation-2026-12-15` (invalidates exposed rehearsal credentials).
2. Remove local `.release-artifacts/sports-foundation-rehearsal/.env.rehearsal.local`.
3. **Do not rotate Production credentials** solely due to this incident (Production URI was not the exposed string).
4. If the same password pattern is reused across branches, prefer Neon role password reset for the rehearsal role only, or branch deletion.
5. Keep using fail-closed rehearsal gates; avoid `tee` of connection strings to shared logs.

---

## 8. Final GO / NO-GO

### Investigation conclusion

Live Production and the rehearsal parent **are the same intended Production database**. The fan engagement campaign discrepancy is explained by **local-only creation**, not by rehearsal targeting the wrong parent.

### Recommendation

| Decision | Status |
|---|---|
| Phase A Production migrate + foundation seed | **Conditional GO** — technical rehearsal remains valid; owner must accept that the fan engagement campaign must be **recreated on Production** (it is not there today) |
| Treat missing campaign as blocker of foundation seed correctness | **No** — not a foundation defect |
| Production migrate/seed/merge/deploy **right now** without explicit post-report auth | **NO-GO** |
| Phase B / outreach matrix / BD queue | **NO-GO** |
| Copy local DB → Production to restore campaign | **NO-GO** (unless separately approved later) |
| Delete rehearsal branch / scrub local env file | **Recommended**, pending owner approval |

### Exact next owner authorization required

1. Acknowledge campaign is local-only; plan to recreate on Production after (or just before) cutover.  
2. Approve rehearsal branch deletion / credential scrub.  
3. Separately authorize Production migrate → deploy → seed using the runbook above.
