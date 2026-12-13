# Uncommitted file inventory — Command Center release prep

**Date:** 2026-12-12 · Separates intended release sources from artifacts that must stay out of Git.

## Include in release commit

### Product / UI
- `app/command-center/**` (AI Lab, Brand Brain apply/review, Product Reality, Growth Brief, Social Desk, usage metering surfaces)
- `app/api/command-center/**` (including brand-brain apply/review, product-reality, growth-brief, social-desk, ai-lab)
- Related page/route wiring under `app/` as already modified for Command Center

### Domain libraries
- `lib/ai-lab/**`
- `lib/brand-brain-*.ts` / apply / review / proposals / baseline
- `lib/product-reality/**`
- `lib/growth-brief/**` (if present)
- `lib/social-desk/**`
- `lib/command-center/**` (incl. `intelligence-transfer.ts`)
- Permissions / usage metering / approval helpers touched for this release

### Schema & migrations
- `prisma/schema.prisma`
- `prisma/migrations/20261202010000_social_desk_account_registry/**`
- `prisma/migrations/20261202160000_brand_intelligence_phase_1c/**`
- `prisma/migrations/20261203010000_brand_brain_apply/**`

### Tests
- Unit/integration tests for Brand Brain apply, intelligence transfer, Social Desk, Product Reality, AI Lab gates

### Scripts (ops — no secrets)
- `scripts/assert-local-command-center-db.ts`
- `scripts/export-command-center-intelligence.ts`
- `scripts/import-command-center-intelligence.ts`
- Seed / reconcile / finalize helpers required for Social Desk + ExactStat ops history

### Docs
- `docs/audits/release/**`
- Phase 1B–1D / ExactStat / Social Desk audit docs already in tree
- `package.json` script entries (`dev:command-center`, `cc:*`)

### Git hygiene
- `.gitignore` entry for `.release-artifacts/`

## Exclude from Git (do not stage)

| Class | Paths / pattern |
|---|---|
| Credentials | `.env`, `.env.*`, `*.pem`, credential JSON |
| DB dumps / BI exports | `.release-artifacts/**` (backups, exports, meta) |
| Generated / local | `.next/`, `node_modules/`, coverage, `*.tsbuildinfo` |
| Disposable DBs | Local Postgres DBs `sng_cc_transfer_dryrun`, restore targets — not files |
| Unrelated WIP | Any non–Command Center experimental branches/files not listed above |

## Temporary / diagnostic (optional; prefer omit unless needed for ops)

- One-off `scripts/inspect-*.ts`, `scripts/probe-neon*.ts` used during readiness investigation
- Local notes outside `docs/audits/`

## Preserve checklist (data — in backup/export, not Git)

- [x] Seven priority Brand Brains
- [x] ExactStat Brand Brain V2
- [x] 21 APPLIED review records
- [x] ExactStat CURRENT Product Reality
- [x] ExactStat CURRENT Growth Brief
- [x] 35-slot social account registry
- [x] Relevant approval / audit history (exported)
