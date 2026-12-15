# Command Center — Production Release Preparation

**Date:** 2026-12-12 · **Branch:** `release/command-center-phase-1` · **Mode:** preparation only (no push/migrate/deploy)

## Backup

| Item | Value |
|---|---|
| Dump | `.release-artifacts/backups/sng_growth_os_dev-20261212-191315.dump` (gitignored) |
| Format | `pg_dump -Fc` |
| SHA-256 | `91385b72727f528131c066c7ebc6ec97f85ea8c3fdf3d36228c007cc8d0104d3` |
| TOC entries | 782 |
| Integrity | exactstat APPLIED=21 · social slots=35 · CURRENT Reality/Brief present |

### Recovery

```bash
createdb -h 127.0.0.1 -U "$USER" sng_growth_os_dev_restore
pg_restore -h 127.0.0.1 -U "$USER" -d sng_growth_os_dev_restore --no-owner --no-acl \
  .release-artifacts/backups/sng_growth_os_dev-20261212-191315.dump
```

Compare restored counts to adjacent `.meta.json` before use. Replace `sng_growth_os_dev` only with explicit owner approval.

## Intelligence export

| Item | Value |
|---|---|
| Latest export | `.release-artifacts/exports/command-center-intelligence-2026-12-13T02-34-21-186Z.json` |
| SHA-256 | `14a36071350f4a839f4165703eaee882f1d4ea24f8118725e86e2fe9dddcc717` |
| Brands | 9 (7 priority + 2 deferred for registry remap) |
| ExactStat reviews | 21 APPLIED |
| Product Reality / Growth Brief | CURRENT each |
| Social accounts | 35 |
| Relevant audits | 60 |

## Migrations in this release

1. `20261202010000_social_desk_account_registry`
2. `20261202160000_brand_intelligence_phase_1c`
3. `20261203010000_brand_brain_apply`

## Local DB safeguard

```bash
# Fail closed unless DATABASE_URL is localhost/127.0.0.1 + sng_growth_os_dev
npm run dev:command-center
# or
npm run cc:assert-local-db && PORT=3001 npx next dev -p 3001
```

Do not start Next against `.env.local` Neon without an intentional, separate workflow.

## Transfer tooling

```bash
npm run cc:export-intelligence
npm run cc:import-intelligence -- --file <export.json> --dry-run
npm run cc:import-intelligence -- --file <export.json> --force-supersede-current
```

Remote imports require `ALLOW_REMOTE_INTELLIGENCE_IMPORT=true`.

### Isolated validation (disposable DB `sng_cc_transfer_dryrun`)

| Step | Result |
|---|---|
| `prisma migrate deploy` | All migrations including Dec 202612* applied |
| Dry-run import | creates 114 · conflicts 0 |
| Apply import | brands 9 · ExactStat v2 · 21 APPLIED · Reality/Brief CURRENT · social 35 |
| Idempotent re-apply | creates 0 · skips 114 · conflicts 0 |

## Validation results (local)

| Check | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npm run lint` | Pass |
| Command Center vitest (`lib/command-center`, `lib/ai-lab`, `lib/product-reality`, `lib/social-desk`) | 72 passed · 1 skipped |
| `npm run build` | Pass (Next.js 16.3.5) |
| Local DB gate vs Neon `.env.local` | REFUSE (neon) |
| Local DB gate vs `.env.phase1a.local` | OK → `localhost` / `sng_growth_os_dev` |
| Disposable import dry-run / apply / idempotent | 114 creates → verified → 114 skips |

## Production database identity

**Not confirmed.** Vercel Production secret values are placeholders locally (`[SENSITIVE]`-shaped, length 11). CLI `vercel env ls` / pull failed; GitHub GraphQL for PR metadata Forbidden in this environment.

Observed **non-authoritative** signals (conflict — owner must resolve in dashboard):

| Source | Redacted claim |
|---|---|
| PR #31 test plan text | Preview ≈ `ep-cold-sun-…` · Production ≈ `ep-snowy-star-…` |
| `.env.production.check` | Neon · `ep-snowy-star-…-pooler` · `neondb` |
| `.env.preview.*` / `.env.local` | **Same** `ep-snowy-star-…-pooler` / `neondb` as production.check (stale or mislabeled locally) |
| `.env.production.local` / import.local | Placeholder values only — no readable host/db |

**Do not assume** `.env.production.check` identifies Production. Confirm in Vercel → Project `sng-labs` → Settings → Environment Variables → **Production** (read-only):

- `DATABASE_URL` host class = Neon
- endpoint id (`ep-…`)
- database name
- Neon project + branch

Latest Production deployment previously observed (~31d): `sng-labs-b55ygawj5-…` on Git SHA lineage of `main` @ `df53607`.

## Production rehearsal (authorized later)

1. Neon: create isolated branch/clone of **verified** Production DB; take PITR/backup.
2. Apply additive migrations only on the clone.
3. Dry-run then apply selective intelligence import (`--force-supersede-current` only after conflict review).
4. Validate CRM counts (relationships/campaigns/contacts unchanged).
5. Deploy Preview app pointed at the migrated clone.
6. Verify Google OAuth + allowlist owner access.
7. Confirm AI (`OPENAI` / `AI_GENERATION_ENABLED`) and Buffer/social OAuth remain disabled.
8. Only then schedule Production migrate → deploy → import with transactional/conflict-safe import (not whole-DB restore for import failure).

## Restrictions observed this prep

No production writes, migrations, deploys, pushes, merges, OpenAI calls, Buffer, or publishing.
