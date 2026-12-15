# SNG LABS Command Center — Social Desk Phase 1A Validation

**Status:** Validation complete on isolated local database — ready for owner UI review  
**Date:** 2026-12-02  
**Branch:** `release/command-center-phase-1`  
**HEAD (pre-Phase-1 work tip on remote):** `439894b` — Phase 1 registry changes remain **local/uncommitted** relative to that tip  
**Production changes:** None  
**Live publishing / Buffer / Discord messages:** None

Baselines reviewed:

- `docs/audits/sng-social-desk-phase-0-audit.md`
- `docs/audits/sng-social-desk-phase-1-completion.md`

---

## Verdict

| Gate | Result |
|---|---|
| Database isolation | **PASS** — migrate/seed ran only on `localhost` / `sng_growth_os_dev` |
| Inventory counts | **PASS** — all owner totals matched |
| Idempotent seed | **PASS** — second/third runs `created=0` |
| Auth still gating Command Center | **PASS** — `/command-center/*` → `/sign-in` |
| `preview.snglabs.com` | **FAIL / unavailable** — NXDOMAIN (do not use) |
| Neon Preview via local env files | **BLOCKED for this machine** — see below |
| Phase 2 Buffer implementation | **Not started** (correct) |
| Owner review environment | **Available locally** at authenticated URL below |

**Phase 2 readiness verdict:** Registry is validated on an isolated DB and is structurally ready for a future Buffer PoC plan, but **do not start Phase 2** until the owner reviews the live registry UI and accepts Phase 1A. Neon Preview still lacks a verified local credential path on this workstation.

---

## 1. Environment verification

### Git

| Item | Value |
|---|---|
| Branch | `release/command-center-phase-1` |
| Remote tip at validation start | `439894b` — *Remove temporary Preview DB host-class diagnostic.* |
| Working tree | Phase 1 Social Desk files present (schema, migration, UI, seed, docs) — not Production-deployed |

### Vercel project

| Item | Value |
|---|---|
| Project | `sng-labs` (`prj_sROtEKSIUwVkZLF0fs9HCwyu6xfB`) |
| Production branch | `main` |
| Latest Preview deployment observed | `sng-labs-djcsfx4zh-…` (Ready, ~13d old) — **does not include Phase 1 registry code** |
| Latest Production deployment observed | `sng-labs-b55ygawj5-…` (Ready, ~20d old) — unchanged by this assignment |

### Database host classification (no credentials exposed)

Safety rule applied: **do not rely on `VERCEL_ENV` alone**; classify Neon hostname tokens.

| Source | `VERCEL_ENV` (if set) | Host class | Notes |
|---|---|---|---|
| `.env.local` | `production` | **PRODUCTION** (`ep-snowy-star-…`) | Contaminated for local default |
| `.env.preview.local` | `preview` | **PRODUCTION** (`ep-snowy-star-…`) | Mislabelled Preview file — **unsafe** |
| `.env.preview.check` | `preview` | **PRODUCTION** (`ep-snowy-star-…`) | Unsafe |
| `.env.production.check` | `production` | **PRODUCTION** | Expected |
| Vercel `env pull --environment=preview` | `preview` | Secrets returned as `[SENSITIVE]` placeholders | Could not classify live Preview Neon URL from CLI pull |
| **Validation target** | `development` (shell) | **LOCAL_ISOLATED** | `localhost:5432` / database `sng_growth_os_dev` |

**Production identity (comparison only):** Neon host token `ep-snowy-star-awqzs6ol` (pooler) — never migrated/seeded in Phase 1A.

**Historical Preview identity (from prior gated work):** Neon host token `ep-cold-sun-…` (SNG-LABS-Preview). Not present in local env files on this machine; Vercel Preview `DATABASE_URL` / `PREVIEW_DATABASE_URL` exist as secrets but were not decryptable via `vercel env pull`.

### Isolation confirmation before mutate

```
DATABASE_URL_host_class LOCAL_ISOLATED
db_name sng_growth_os_dev
is_neon_production False
is_neon_preview False
```

Next.js review server process env also showed `DATABASE_URL` host token `localhost` (not Neon Production).

**If only Production Neon had been available: STOP.** Local Postgres provided a safe path.

---

## 2. Database validation

### Migration

```text
Datasource: PostgreSQL database "sng_growth_os_dev" at localhost:5432
Applied: 20261202010000_social_desk_account_registry
All migrations successfully applied.
```

### Brand precondition

Local DB initially had **9 Brand rows**, but one was test brand `acceptance-local` and **`vote-your-cast` was missing**.

For inventory completeness on this isolated DB only, canonical `vote-your-cast` was created from existing `brandDefinitions` / Brand Brain helpers (no duplicate product; no Production write).

### Seed results

| Run | brandsUpdated | created | linked | unchanged | conflicts | missingBrands |
|---|---:|---:|---:|---:|---:|---|
| First script pass | 2 (deferred priorities) | 35 | 0 | 0 | 0 | none |
| Intra-script re-run | 0 | 0 | 0 | 35 | 0 | none |
| Full script second execution | 0 | 0 | 0 | 35 | 0 | none |
| Full script second re-run | 0 | 0 | 0 | 35 | 0 | none |

**Idempotency:** PASS.

No owner-entered handles/URLs were invented. Seeded rows remain `connectionStatus=NOT_CONNECTED`, `publishingEnabled=false`.

### Actual slotted inventory counts (SQL)

| Metric | Expected | Actual | Match |
|---|---:|---:|---|
| Inventory brands (canonical 9 keys) | 9 | 9 | Yes |
| Total destinations | 35 | 35 | Yes |
| Priority destinations | 28 | 28 | Yes |
| Deferred destinations | 7 | 7 | Yes |
| Priority existing | 18 | 18 | Yes |
| Priority needs creation | 10 | 10 | Yes |
| Priority conventional | 25 | 25 | Yes |
| Priority Discord | 3 | 3 | Yes |
| Portfolio conventional | 31 | 31 | Yes |
| Portfolio Discord | 4 | 4 | Yes |
| Publishing enabled (slotted) | 0 | 0 | Yes |
| Connected (slotted) | 0 | 0 | Yes |
| Deferred brands (FantasyTrack, Eyez) | 2 | 2 | Yes |

**Note:** One pre-existing unlinked `SocialAccount` remained outside inventory slots (total SocialAccount rows 36 = 35 slotted + 1 legacy). Not overwritten.

---

## 3. Functional UI validation

### Live auth-gated app

Review server: **http://localhost:3001** (isolated `DATABASE_URL`).

| Check | Result |
|---|---|
| `/command-center/social-accounts` | **307 → `/sign-in?callbackUrl=…/social-accounts`** |
| Brands / AI Lab / Queue | Same auth redirect (regression smoke) |
| Portfolio Matrix / filters / editor | Implemented; require Google allowlist login to exercise interactively |
| FantasyTrack / Eyez deferred | Confirmed in DB + matrix snapshot (`DEFERRED`) |
| External publishing disabled | `publishingEnabled=0`, no CONNECTED slotted rows |

Interactive click-through of filters/editors after login is for the owner (auth cannot be completed in this agent session without the owner’s Google account).

### Screenshots (DB-backed registry evidence)

HTML snapshots served from isolated DB data, captured to:

| Asset | Path |
|---|---|
| Portfolio Matrix | [`docs/audits/assets/phase1a-matrix.png`](../assets/phase1a-matrix.png) |
| Account Management | [`docs/audits/assets/phase1a-management.png`](../assets/phase1a-management.png) |
| Account detail (ExactStat · Discord) | [`docs/audits/assets/phase1a-detail.png`](../assets/phase1a-detail.png) |
| Deferred filter | [`docs/audits/assets/phase1a-deferred.png`](../assets/phase1a-deferred.png) |

Source HTML (same data): `docs/audits/assets/phase1a-*.html`.

These snapshots mirror registry state from `sng_growth_os_dev`. They are labeled as Phase 1A snapshots because the live Command Center UI is auth-gated; after Google sign-in, use the owner review URL for the real pages.

---

## 4. Regression validation

| Check | Result |
|---|---|
| `vitest` (social-desk, content-workflow, manual-publication, allowlist, brand-brain) | **47 passed** |
| `npm run typecheck` | **Pass** |
| `npm run build` | **Pass** (includes `/command-center/social-accounts` routes) |
| Auth gate | Intact (307 to sign-in) |
| Brand Brain / AI Lab / Queue / Campaigns / CRM routes | Still present in build; auth redirect smoke OK |
| No external publication attempts | Confirmed (no Buffer/Discord clients invoked) |

Deferred brands remain excluded from default AI Lab generation (`socialDeskPriority === DEFERRED`).

---

## 5. Owner review URL

### Do not use

- `https://preview.snglabs.com` — **NXDOMAIN** (authoritative + curl cannot resolve)
- Existing Vercel Preview deployment URLs — **stale**; they do not include Phase 1 registry commits
- Any Neon Production database

### Use

**Primary:** [http://localhost:3001/command-center/social-accounts](http://localhost:3001/command-center/social-accounts)

1. Confirm the Phase 1A Next process is still running (started with isolated `DATABASE_URL=…localhost…/sng_growth_os_dev`).
2. Sign in with an allowlisted Google account.
3. Review Matrix, Account Management (`?view=list`), and an account detail page.
4. Optional LAN: `http://192.168.1.66:3001/command-center/social-accounts` (same machine network).

Restart recipe if the server stopped:

```bash
cd /Users/justinjones/Projects/sng-labs
export DATABASE_URL='postgresql://justinjones@localhost:5432/sng_growth_os_dev'
export VERCEL_ENV=development
# Important: shell DATABASE_URL must override .env.local Production URL
npm run dev -- --port 3001
```

---

## 6. Remaining blockers

1. **Local `.env.preview*.` files currently point at Production Neon** despite Preview naming — treat as hazardous; fix before any future “Preview” local scripts.
2. **Vercel Preview `DATABASE_URL` not pullable as plaintext** on this CLI (`[SENSITIVE]` placeholders) — cannot migrate/seed true Neon Preview from this workstation without owner-provided Preview-only URL or dashboard access.
3. **`preview.snglabs.com` still not configured (NXDOMAIN)** — blocked from G2 domain attach follow-through.
4. **Phase 1 code not on a fresh Vercel Preview deployment** — owner review is local-only until a Preview deploy of this branch is authorized.
5. **Authenticated interactive UI QA** still needs owner Google login.

---

## 7. Phase 2 Buffer readiness (plan only — not implemented)

### Recommended approach

1. Keep Command Center as system of record; map each conventional `SocialAccount` via:
   - `publisherProvider = BUFFER`
   - `publisherExternalId = <Buffer channel id>`
2. Add a provider-independent `PublishingPort` with a `BufferPublishingAdapter` (GraphQL).
3. Explicit operator action: **Schedule via Buffer** / **Publish via Buffer** — never on Approval alone.
4. Reconcile Buffer post status → `Publication` (`PLANNED` → `PUBLISHED` / `FAILED`).
5. Retain Manual fallback (`PublicationMethod.MANUAL`).
6. Discord stays on `DISCORD_WEBHOOK` path (separate adapter; not Buffer).

### Suggested environment variable **names** (no values; do not create yet)

| Name | Purpose |
|---|---|
| `BUFFER_ACCESS_TOKEN` or vault ref | Server-side Buffer API credential |
| `BUFFER_ORGANIZATION_ID` | Org/workspace scoping if required by API |
| `PUBLISHING_PROVIDER_ENABLED` | Feature flag (Preview first) |
| `BUFFER_PUBLISHING_ENABLED` | Provider-specific flag |
| Existing | `DATABASE_URL` (Preview Neon only for PoC), `AUTH_*` |

Prefer credential vault references over raw DB storage. Never store Buffer tokens on `SocialAccount` rows.

### Auth / safety controls for Phase 2

- Preview Neon only for first PoC (`ep-cold-sun` class — verify host, not `VERCEL_ENV`)
- `publishingEnabled` + brand not `DEFERRED` + existence `EXISTING`
- Refuse approve→publish autopilot
- Idempotency on `draftId` / provider post id
- Audit events for schedule/cancel/reconcile
- No Production enablement without separate GO

---

## Deliverables checklist

| Deliverable | Status |
|---|---|
| Database isolation verification | Done |
| Migration results | Done (local isolated) |
| Actual seeded inventory counts | Done (all match) |
| Idempotency results | Done |
| UI validation results | Done (auth-gated live + snapshots) |
| Regression test results | Done |
| Owner review URL | `http://localhost:3001/command-center/social-accounts` |
| Remaining blockers | Documented |
| Phase 2 readiness verdict | Ready to *plan* after owner UI acceptance; **do not implement yet** |

---

*End of Phase 1A validation. Stopped for owner review. No Production database changes, Production deployment, Buffer connections, or Discord messages were performed.*
