# SNG Social Desk Phase 2 — Production readiness

**Date:** 2026-12-20  
**PR:** [#43](https://github.com/justinjonespro9-source/sng-labs/pull/43)  
**Decision:** **NO-GO for Production cutover.** Engineering rehearsal passed. Cutover still needs separate owner authorization, and a fresh Neon recovery branch could not be created because the project is at its branch limit.

No Production migration, merge, deployment, paid OpenAI call, or live Buffer publish was performed. `AI_GENERATION_ENABLED`, `BUFFER_INTEGRATION_ENABLED`, and `BUFFER_PUBLISHING_ENABLED` were not turned on.

---

## 1. What changed for readiness

**Ambiguous Buffer submissions.** Reconciliation no longer treats the first 25 Buffer posts as the full channel history. It pages until the listing ends. A match is adopted only when exactly one post matches. A truncated page, a missing cursor, a failed listing, or more than one match leaves the publication `SUBMISSION_UNKNOWN` and blocked from retry. Release for retry happens only after a complete listing finds no match and the 15-minute wait has elapsed.

**Approved media fingerprint.** Approval hashes the file SHA-256, not the URL. Registration refuses a file that cannot be fully downloaded and hashed (25 MB cap). Immediately before Buffer upload, and again after Buffer stores the file, the source URL is re-downloaded and must still match the approved fingerprint, type, size, and dimensions. If Buffer returns a stored copy URL, that copy must hash to the same fingerprint. A changed URL fails before `createPost`, so the publication is failed and retryable rather than left unknown.

**Production import.** `scripts/import-social-desk-production.ts` is dry-run by default. It imports ExactStat Brand Brain, reviews, CURRENT Product Reality, CURRENT Growth Brief, and the social registry. It skips Brand Brain updates for every other brand, does not change existing brand priority, never enables publishing, and never maps Buffer. Production apply requires `--production`, `SOCIAL_DESK_PRODUCTION_GO=owner-go`, `SOCIAL_DESK_RECOVERY_BRANCH`, and `SOCIAL_DESK_EXPORT_SHA256`. The script refuses `VERCEL_ENV=production`. The older inventory seed still refuses `VERCEL_ENV=production`.

## 2. Current Production identity

| Check | Result |
|---|---|
| Database host | Neon endpoint `ep-snowy-star-awqzs6ol`, database `neondb`, branch `main` |
| Latest applied migration | `20261218120000_corporate_compliance_v1` (22 migrations) |
| Social Desk migration | Not applied. `MediaAsset` is absent. |
| Vercel Production deployment | `main` at `f8155ef` (merge of PR #42), deployed 2026-12-19 |
| PR #43 before this readiness commit | Head `51755f2`, Verify success, Vercel preview success, mergeable |
| ExactStat on Production | Brand Brain not configured, 0 Product Reality rows, 0 Growth Briefs, 0 social accounts |
| `vote-your-cast` priority | `DEFERRED` (preserved by the import) |

Production counts were identical before and after the rehearsal.

## 3. Recovery and rehearsal

A new Neon branch could not be created: `branches limit exceeded`. A restore of the existing compliance rehearsal branch from `main` failed with the same limit error. That branch was rechecked afterward and was unchanged. It still has the earlier Social Desk migration from Phase 2 validation, so it is not a fresh Production copy.

Recovery backup, gitignored:

| Item | Value |
|---|---|
| Custom dump | `.release-artifacts/social-desk-production-readiness/production-2026-12-20.dump` |
| SHA-256 | `d4e92eba5343dda4a28679d7047aa52d7f6989b84cf07ebaf1d2d9a112fc8928` |
| Plain dump used for local restore | `.release-artifacts/social-desk-production-readiness/production-2026-12-20.sql` |

The custom dump cannot be restored onto local Postgres because Neon emits `pg_attver`. The plain dump was restored locally after removing those Neon-only lines. Restored counts matched Production exactly.

On that copy:

1. `prisma migrate deploy` applied `20261220120000_social_desk_buffer_pilot`.
2. Dry-run import: 105 creates, 1 ExactStat update, 8 other-brand skips, 0 conflicts.
3. Apply: ExactStat Brand Brain V2, 21 APPLIED reviews, CURRENT Product Reality (`PUBLIC_DEMO`, participation false), CURRENT Growth Brief, 35 social accounts, publishing enabled 0, Buffer mapped 0.
4. Second apply: 0 creates, 0 updates, 0 conflicts. Inventory seed created 0 and updated 0 brand priorities.
5. CRM, outreach, sports, and Corporate Compliance counts were unchanged, including Organization 199, Team 199, SportsParticipant 1010, ComplianceObligation 16, ComplianceOccurrence 23, ContentDraft 4, GrowthEvent 283.

Intelligence export used for the rehearsal, gitignored:

- `.release-artifacts/exports/command-center-intelligence-2026-12-20T17-56-39-023Z.json`
- SHA-256 `5f5cd8ea6e59cce749044196f40039d73a4296c896a0fcc0605bdbd184a52323`

## 4. Tests

| Check | Result |
|---|---|
| Unit tests | 388 passed, 6 skipped |
| Typecheck | clean |
| Lint | 0 errors, 3 existing warnings |
| Build | compiled successfully |
| Buffer validation on local DB, fake Buffer | all checks passed, including paged adoption, truncated listing, failed listing, and changed media fingerprint |

## 5. Cutover commands

Do not run these until the owner separately authorizes Production migration, import, merge, and deploy. Keep all three flags false throughout.

Confirm Production identity first. The host fragment must be `ep-snowy-star-awqzs6ol`.

```bash
# 1. Fresh Neon recovery branch, after a branch slot is available.
#    Do not reset or delete an existing recovery branch to make room without owner approval.
npx neonctl branches create --name pre-social-desk-2026-12-20 --parent main

# 2. Apply the additive migration to Production only.
#    Use the Production unpooled URL from the owner environment. Do not print it.
npx prisma migrate deploy

# 3. Dry-run, then apply, the selective import.
export SOCIAL_DESK_ENV_FILE=.env.production.check
export SOCIAL_DESK_EXPORT_SHA256=5f5cd8ea6e59cce749044196f40039d73a4296c896a0fcc0605bdbd184a52323
export SOCIAL_DESK_RECOVERY_BRANCH=pre-social-desk-2026-12-20
npx tsx scripts/import-social-desk-production.ts \
  --file .release-artifacts/exports/command-center-intelligence-2026-12-20T17-56-39-023Z.json \
  --production

SOCIAL_DESK_PRODUCTION_GO=owner-go npx tsx scripts/import-social-desk-production.ts \
  --file .release-artifacts/exports/command-center-intelligence-2026-12-20T17-56-39-023Z.json \
  --production --apply

# 4. Merge PR #43 only after the migration is applied. Vercel deploys main.
# 5. Leave AI_GENERATION_ENABLED, BUFFER_INTEGRATION_ENABLED, and BUFFER_PUBLISHING_ENABLED false.
```

The import script refuses Production unless `--production` is set, and refuses apply unless the owner GO, recovery branch name, and export SHA are present.

## 6. Why this is NO-GO

- Owner authorization for Production migration, import, merge, and deploy has not been given.
- A fresh Neon recovery branch was not created. The dump is a backup, not a Neon recovery branch.
- The successful rehearsal ran on a local restore of that dump, because the Neon branch limit blocked a fresh isolated Neon copy.
- Buffer and OpenAI credentials are not configured in this readiness pass, and must stay unused until separately authorized.
- The first live pilot remains a later, separately authorized ExactStat X post.

After a Neon recovery branch exists, the migration and import have been rehearsed, and the owner authorizes each Production step, the cutover order above is the recommended path. Flags stay false.
