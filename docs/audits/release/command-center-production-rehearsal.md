# Phase E — Production rehearsal procedure

**Status:** Plan only. No Production writes, migrations, or deploys until owner authorization.

## Preconditions

1. Owner confirms Production Neon identity (project, branch, database name) via Vercel Production env — not Preview / `.env.production.check`.
2. Local release package validated (typecheck, lint, tests, build) and committed on `release/command-center-phase-1`.
3. Intelligence export SHA verified against `.release-artifacts/exports/…meta.json`.
4. Neon PITR / branch snapshot available for the verified Production DB.
5. AI generation and Buffer remain disabled in Preview and Production env.

## Order of operations

### 1. Isolated Neon clone

- In Neon console: create a **branch** (or clone) from the verified Production branch.
- Record: Neon project id, source branch, new branch name, endpoint host class (redact credentials).
- Point a disposable `DATABASE_URL` (Preview or local tunnel) at the clone only.

### 2. Additive migrations on clone

```bash
# Against clone URL only — never Production
npx prisma migrate deploy
```

Expected: apply only pending additive migrations including:

- `20261202010000_social_desk_account_registry`
- `20261202160000_brand_intelligence_phase_1c`
- `20261203010000_brand_brain_apply`

Do not activate Production application code before Production schema includes these migrations.

### 3. Selective intelligence import

```bash
npm run cc:import-intelligence -- --file <approved-export.json> --dry-run
# Review creates / updates / skips / conflicts
npm run cc:import-intelligence -- --file <approved-export.json> --force-supersede-current
# Only after conflict report is empty or owner-accepted
```

Remote target requires `ALLOW_REMOTE_INTELLIGENCE_IMPORT=true`.

Import must:

- Match brands by stable `key` / registry `inventorySlotKey`
- Remap surrogate IDs
- Preserve ExactStat APPLIED reviews and feasible approval/audit history
- Not truncate; not full restore
- Transaction + rollback on validation failure
- Remain idempotent on re-run

### 4. Validate preserved production records

On the clone, confirm CRM/operational counts unchanged for relationships, campaigns, contacts, and unrelated history. Confirm ExactStat CURRENT Reality/Brief uniqueness, 21 APPLIED, 35 social slots, Brand Brain v2.

### 5. Preview deploy against migrated clone

- Deploy Preview build of release branch.
- Wire Preview `DATABASE_URL` to the **clone** endpoint only.
- Smoke: Command Center loads, Brand Brain / Reality / Brief / Social Desk pages render.

### 6. Google OAuth + owner-only access

- Sign in with allowlisted owner Google account — success.
- Non-allowlisted account — denied.
- Session persists across Command Center routes.

### 7. AI + publishing remain disabled

- Confirm env gates: no live OpenAI generation; Buffer / social OAuth publish paths inactive.
- Attempting generate/publish should no-op or hard-fail closed without external side effects.

### 8. Backward-compatible Production cutover order

When owner authorizes Production:

1. Backup / PITR checkpoint on Production Neon.
2. `prisma migrate deploy` on Production (schema first).
3. Deploy application release that expects the new schema.
4. Dry-run then apply selective import.
5. Validate ExactStat + registry + CRM counts.
6. Keep AI/Buffer off until separate authorization.

Never deploy app code that requires new columns/tables before migrations land.

### 9. Rollback / recovery

| Failure | Preferred recovery |
|---|---|
| Import validation failure | Transactional rollback (tool aborts; no commit) |
| Partial import conflict after review | Targeted re-export/re-import or manual row fix — not whole-DB restore |
| Bad migration on clone | Drop clone branch; recreate from Production snapshot |
| Bad Production migration (post-auth) | Neon PITR / branch restore as last resort; prefer forward-fix |
| Bad app deploy | Redeploy previous Git SHA; schema remains additive-compatible |

Do **not** use whole-database restore as the normal rollback for an import failure.

## Exit criteria for rehearsal

- [ ] Clone migrated cleanly
- [ ] Dry-run conflict report accepted
- [ ] Import idempotent on second run
- [ ] CRM counts preserved
- [ ] Preview OAuth + owner gate OK
- [ ] AI / Buffer still disabled
- [ ] Owner signs off for Production migrate → deploy → import
