# SNG LABS Command Center — Social Desk Phase 1 Completion

**Status:** Implemented and validated locally (code + unit tests + production build)  
**Date:** 2026-12-02  
**Baseline:** `docs/audits/sng-social-desk-phase-0-audit.md`  
**Scope completed:** Social Account Registry & Inventory only  
**Not done (by design):** Buffer connect, OAuth, Discord webhooks, live publish/schedule, Production migrate/seed

---

## 1. Implementation summary

Phase 1 extends the existing `SocialAccount` / `Brand` models with additive inventory fields and delivers:

- Owner-supplied portfolio inventory definitions (9 brands, 35 destinations)
- Idempotent seed/reconcile that never invents handles/URLs and never overwrites owner-entered metadata
- Command Center **Social Accounts** UI: Portfolio Matrix + Account Management + detail editor
- Deferred brand gating for default AI Lab generation and publishing enablement
- Future publisher mapping fields (`publisherProvider`, `publisherExternalId`, `intendedPublishingMethod`) without simulating connections

Publishing remains disabled by default. Connection stays `NOT_CONNECTED` for seeded rows. Approval workflows and manual publication records are unchanged.

---

## 2. Files changed

| Path | Change |
|---|---|
| `prisma/schema.prisma` | Additive enums/fields on `Brand` + `SocialAccount` |
| `prisma/migrations/20261202010000_social_desk_account_registry/migration.sql` | Migration |
| `lib/social-desk/inventory-definitions.ts` | Inventory baseline + counters |
| `lib/social-desk/inventory-seed.ts` | Idempotent seed/reconcile |
| `lib/social-desk/registry.ts` | Matrix/list helpers |
| `lib/social-desk/inventory-definitions.test.ts` | Count/matrix tests |
| `lib/social-desk/inventory-seed.test.ts` | Seed idempotency/conflict tests |
| `lib/command-center/actions.ts` | Create/update registry actions + safeguards |
| `lib/command-center/navigation.ts` | Social Accounts nav item |
| `lib/ai-lab/context.ts` | Block deferred brands from generation |
| `app/command-center/ai-lab/page.tsx` | Hide deferred brands from default picker |
| `app/command-center/social-accounts/page.tsx` | Matrix + management UI |
| `app/command-center/social-accounts/[id]/page.tsx` | Account detail editor |
| `scripts/seed-social-desk-inventory.ts` | Non-production seed script |
| `package.json` | `social-desk:seed-inventory` script |

---

## 3. Schema and migration changes

### New enums

- `SocialAccountExistenceStatus`: `NEEDS_CREATION | EXISTING | ARCHIVED`
- `SocialDeskPriority`: `PRIORITY | DEFERRED` (on `Brand.socialDeskPriority`)
- `IntendedPublishingMethod`: `MANUAL | EXTERNAL_PROVIDER | DISCORD_WEBHOOK`
- `PublishingProviderTarget`: `NONE | BUFFER | PUBLER | DISCORD_WEBHOOK`
- Extended `ConnectionStatus` with `REAUTHORIZATION_REQUIRED`, `CONNECTION_ERROR`

### New / additive fields

**Brand:** `socialDeskPriority` (default `PRIORITY`)

**SocialAccount:**

- `inventorySlotKey` (unique, e.g. `sng-labs:X`)
- `existenceStatus`
- `ownershipEmailRef` (non-secret reference only)
- `inventoryNotes`
- `lastSuccessfulPublicationAt`
- `intendedPublishingMethod`
- `publisherProvider`
- `publisherExternalId`

Defaults preserve safety: `publishingEnabled=false`, `connectionStatus=NOT_CONNECTED`, `publisherProvider` seeded as `BUFFER` or `DISCORD_WEBHOOK` as **intent only** (not a live link).

Migration file: `prisma/migrations/20261202010000_social_desk_account_registry/migration.sql`

---

## 4. Before-and-after inventory reconciliation

### Expected baseline (owner matrix)

| Metric | Count |
|---|---|
| Brands | 9 |
| Total destinations (E+N) | 35 |
| Priority destinations | 28 |
| Priority existing (E) | 18 |
| Priority needs creation (N) | 10 |
| Priority conventional | 25 |
| Priority Discord | 3 |
| Deferred destinations | 7 |
| Portfolio conventional | 31 |
| Portfolio Discord | 4 |

Verified by unit test `lib/social-desk/inventory-definitions.test.ts`.

### Seed behavior

| Situation | Result |
|---|---|
| No account for slot | Create inventory row (no handle/URL) |
| One unlinked brand+platform account | Link `inventorySlotKey`; preserve owner metadata |
| Multiple unlinked matches | **Conflict reported**; no auto-link |
| Existing slot row | Sync non-destructive intended-method fields; do not overwrite handles/URLs/notes |
| Second seed run | `created=0` (idempotent) |

### Live DB reconciliation

This agent environment had **no `DATABASE_URL`**, so migrate/seed were **not** applied to any database (including Production — correctly refused).

Owner validation (Preview/dev only):

```bash
npx prisma migrate deploy   # or migrate dev locally
npm run social-desk:seed-inventory
```

Script refuses when `VERCEL_ENV=production`.

---

## 5. Test and build results

| Check | Result |
|---|---|
| `vitest` social-desk + content-workflow + manual-publication | **30 passed** |
| `npm run typecheck` | **Pass** |
| `npm run build` | **Pass** (routes include `/command-center/social-accounts` and `/[id]`) |
| Production migrate/seed | **Not run** (restricted) |
| Screenshots | **Not captured** (Command Center is auth-gated; no interactive login in this assignment) |

Regression coverage retained for draft transitions and manual destination validation.

---

## 6. Local / protected Preview review instructions

1. Point `DATABASE_URL` at an isolated **dev or Preview** Neon database (never Production without approval).
2. Apply migration: `npx prisma migrate deploy` (or `db:migrate` locally).
3. Ensure brands exist (existing `db:seed` / brand init as previously approved).
4. Seed inventory: `npm run social-desk:seed-inventory` (runs twice internally for idempotency check).
5. Start app: `npm run dev` (or deploy Preview only).
6. Sign in as allowlisted user.
7. Open **Distribution → Social Accounts**:
   - Matrix: priority/deferred labels; blank unplanned cells; E/N cells link to detail
   - Account Management: filters + add destination
   - Detail: edit metadata; confirm publishing stays off; confirm cannot force CONNECTED
8. Confirm AI Lab no longer lists FantasyTrack / Eyez by default.
9. Spot-check Brand Brain, queue, manual publish, campaigns, CRM routes still load.

---

## 7. Screenshots

Unavailable in this run (auth-gated UI, no browser login session). After Preview seed, capture:

1. Portfolio Matrix with 9 brand rows  
2. Account Management filtered to Needs creation  
3. Account detail for a Discord destination showing webhook intent without secrets  

---

## 8. Remaining gaps and risks

| Gap / risk | Notes |
|---|---|
| Inventory not yet applied to Preview DB | Requires owner-run migrate + seed |
| ExactStat / VoteYourCast brands may be missing until gated init | Seed reports `MISSING_BRAND` conflicts if absent |
| `publishingEnabled` for Manual is an inventory flag | Still separate from approval; scheduling still uses verified/connected rules |
| No media asset library | Still Phase 0 gap |
| LinkedIn/YouTube native adapters still disabled | Mapping via Buffer intended later |
| Filter form uses GET | Works without JS; no client filter state |
| Owner must create 10 missing social accounts outside the app | Registry only tracks status |

---

## 9. Phase 2 Buffer integration readiness

**Ready**

- Per-destination `publisherProvider=BUFFER` + `publisherExternalId` fields
- Intended method `EXTERNAL_PROVIDER`
- Registry UI to store Buffer channel IDs without claiming connection
- Safeguards refusing CONNECTED / non-manual publishing enablement in Phase 1
- Clear separation from native OAuth adapter foundation

**Still required for Phase 2**

1. Credential vault + Preview-only Buffer API credentials  
2. `PublishingPort` + `BufferPublishingAdapter`  
3. Explicit “Schedule via Buffer” action (approve ≠ publish)  
4. Status reconcile job (scheduled → sent/failed)  
5. Feature flag + audit events  
6. Commercial confirmation of Buffer API access for needed networks  
7. Owner GO for Preview PoC (then separate GO for Production)

**Do not start Phase 2 until this Phase 1 completion is accepted and inventory is seeded in an isolated environment.**

---

## Acceptance checklist

| Criterion | Status |
|---|---|
| Correct inventory counts | Pass (unit) |
| Brand relationships via canonical keys | Pass |
| Existing vs needs creation | Pass |
| Priority vs deferred | Pass |
| Search/filters UI | Implemented |
| Metadata editing | Implemented |
| Publishing disabled by default | Pass |
| No duplicate accounts after repeat seed | Pass (unit + script design) |
| No secret storage in account records | Pass |
| Workflow regression tests | Pass (subset) |
| Responsive matrix/list layout | Implemented (overflow-x matrix) |
| Production build | Pass |
| No external publication attempts | Pass |

---

*End of Phase 1 completion report. Stopped before Phase 2.*
