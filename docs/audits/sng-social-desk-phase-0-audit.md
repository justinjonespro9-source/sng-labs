# SNG LABS Command Center — Social Desk Phase 0 Audit

**Status:** Read-only documentation  
**Date:** 2026-12-01  
**Branch inspected:** `release/command-center-phase-1` @ `439894b`  
**Scope:** Prepare Command Center as the portfolio social media management and content operations platform. External publishing (initially Buffer evaluation) for conventional networks; Discord via direct webhooks.  
**Constraints honored:** No code changes, package installs, DB writes, deploys, env changes, or live social connections.

---

## Executive summary

Command Center already operates as a **human-in-the-loop content OS**: Brand Brain → opportunities → AI Lab / drafts → approval → schedule or **manual** publication recording → campaigns/CRM. There is **no live OAuth publishing**, no Buffer/Publer client, no Discord webhook poster, and no media asset library beyond text `visualBrief`.

The existing `SocialAccount` + authorization/capability foundation is the right place to extend inventory for the **28 priority destinations** (25 conventional + 3 Discord). Autopublish must remain gated: **approval alone does not publish** today, and that invariant must be preserved when a provider adapter is introduced.

**Recommended next assignment:** Social Account Registry + inventory seed for the priority portfolio (schema/UI only; no live publisher), then a Buffer proof-of-concept behind a provider-independent publishing port.

---

## 1. Existing functionality matrix

| Capability | Status | Primary surfaces | Notes |
|---|---|---|---|
| Content creation (manual) | **Production-ready** | `/command-center/opportunities/[id]/content`, queue create flows, `lib/command-center/actions.ts` | Operator-authored drafts tied to `BrandAngle` |
| AI generation | **Production-ready** (env-gated) | `/command-center/ai-lab`, `lib/ai-lab/*` | Requires `OPENAI_API_KEY` / `AI_MODEL`; consumes Brand Brain |
| Draft management | **Production-ready** | `/command-center/queue`, `/queue/[id]/edit` | Edit invalidates approval on substantive change |
| Platform-specific content | **Partial** | Draft → optional `socialAccountId`; platform rules JSON on account | No first-class per-platform variant body; one body per draft |
| Approval workflow | **Production-ready** | Queue review actions, `Approval` model | Decisions: APPROVED / REVISION_REQUESTED / REJECTED |
| Scheduling | **Partial (local record only)** | `scheduleDraft` / `unscheduleDraft` | Sets `READY` + `Publication` `PLANNED`; **no worker publishes** |
| Content calendar | **Placeholder** | `/command-center/calendar` | Redirects to Today; not a calendar |
| Publication records | **Production-ready (manual)** | `/queue/[id]/publish`, `lib/growth/publication-store.ts` | Prepare handoff → confirm URL → `PUBLISHED` |
| Social account management | **Inventory ready; live connect stub** | Brands UI, Settings → integrations, `SocialAccount*` models | Manual verify path; OAuth routes 501/503 |
| Media assets | **Missing** | `visualBrief` text only | Publish UI: no stored assets |
| AI + Brand Brain coupling | **Production-ready** | `lib/ai-lab/context.ts`, `prompt.ts` | Brain required for generation |
| Campaigns / activations | **Production-ready** | `/command-center/campaigns/*` | Brands M2M; opportunities linkable |
| CRM / relationships | **Production-ready (logging)** | `/command-center/relationships/*` | Activities are operator notes; no send |
| Game-day content hooks | **Partial** | `/command-center/live-desk`, `lib/game-day/*` | Stadium Slop / Team-M8tes rules strongest; RankEyeQ / Handicap Hero need context |
| Analytics / engagement | **Scaffold** | `/command-center/analytics`, `/engagement` | “Foundation ready” stubs |
| Live API publish | **Not implemented** | `PublicationMethod.API` unused | Adapters disabled; vault disabled |
| Buffer / Publer | **Absent** | — | No client code or env names |
| Discord webhooks | **Contract only** | `DiscordProviderAdapter` | `WEBHOOK_DESTINATION` type; no poster |

---

## 2. Confirmed production vs local / incomplete

### Production-shaped (usable in Preview/Production with auth + DB)

- Command Center shell, allowlisted Google auth, role-gated mutations (`OWNER` / `EDITOR` via allowlist).
- Brand registry + Brand Brain seed/editor for all portfolio brands (ExactStat / Vote Your Cast via gated init scripts).
- Opportunity → BrandAngle → ContentDraft → Approval → schedule/manual publish record.
- Growth programs, campaigns, activations, CRM relationships/activities.
- AI Lab generation when OpenAI env is configured.
- Game-day recommendation evaluation for selected brands.
- Social account **inventory** fields and manual destination verification for manual publishing.

### Explicitly incomplete / foundation / placeholder

| Item | Evidence |
|---|---|
| Live platform OAuth | `DisabledSocialProviderAdapter`, OAuth routes return **501**; gated by `SOCIAL_OAUTH_ROUTES_ENABLED` |
| Credential vault | Always `DisabledCredentialVault` (`lib/social-accounts/credential-vault.ts`) |
| Capability verify / account discover APIs | **503** until vault/app approved |
| Autopublish / API publication | No publisher job; `PublicationMethod.API` not used in live path |
| Calendar | Redirect to Today |
| Analytics / Engagement | Scaffold pages in `[section]` |
| `SourceEvent` product ingest | Schema + unique key; **no writers found** |
| LinkedIn / YouTube adapters | Platforms exist in enum; **not** in `lib/social-accounts/providers/registry.ts` |
| Media library | No `MediaAsset` model |
| Brand Brain edit copy | Still claims “No AI provider…” — **stale** vs AI Lab |

### Deployment note (context only; not re-verified this assignment)

Prior gated Preview work left PR #31 unmerged and Production branch as `main`. This audit does not re-probe live domains or env values.

---

## 3. Relevant file paths, routes, and database models

### Core models (`prisma/schema.prisma`)

| Model | Role |
|---|---|
| `Brand` | Identity + Brand Brain fields |
| `SocialAccount` | Per-brand destination inventory |
| `SocialPlatformApplication` / `SocialAuthorization` / `SocialAuthorizationAccount` | OAuth app + auth + discovered accounts |
| `SocialCapabilitySnapshot` / `SocialCapabilityResult` | Capability verification |
| `SocialConnectionHealthObservation` | Connection health signals |
| `SourceEvent` → `Opportunity` → `BrandAngle` → `ContentDraft` | Content pipeline |
| `Approval` | Review decisions |
| `Publication` | Planned / ready / published / failed / cancelled |
| `GenerationRun` | AI Lab runs |
| `GrowthProgram` / `Campaign` / `CampaignActivation` | Campaign graph |
| `Organization` / `Contact` / `Relationship` / `RelationshipActivity` | CRM |
| `GrowthEvent` (+ sports relevance) | Game-day / sports-tied events |

### Key enums

- **Platforms:** `X | INSTAGRAM | FACEBOOK | DISCORD | LINKEDIN | TIKTOK | YOUTUBE | THREADS | OTHER`
- **DraftStatus:** `DRAFT → NEEDS_REVIEW → (REVISION_REQUESTED|APPROVED|REJECTED) → READY → PUBLISHED` (+ `ARCHIVED`)
- **PublicationStatus:** `PLANNED | READY | PUBLISHED | FAILED | CANCELLED`
- **PublicationMethod:** `MANUAL | API`
- **ConnectionStatus / PublishingMode / SocialAccountLifecycleStatus:** inventory + enablement

### Migrations (social / content / brand brain)

- `prisma/migrations/20260912193000_command_center_foundation/`
- `…/20260913123000_growth_command_center_core/`
- `…/20260914130000_command_center_phase_2/`
- `…/20260915120000_content_draft_editable_strategy/`
- `…/20260915180000_campaigns_v2_growth_programs/`
- `…/20260915190000_brand_brains_v1/`
- `…/20260916033000_ai_lab_v1/`
- `…/20260917020000_game_day_engine_v1/`
- `…/20260925140000_social_accounts_v1_foundation/`
- `…/20261001120000_growth_os_v1/`

### UI routes

| Route | Purpose |
|---|---|
| `/command-center` | Home |
| `/command-center/today` | Operator desk |
| `/command-center/live-desk` | Content Opportunity Review |
| `/command-center/opportunities/*` | Opportunity feed / edit / content |
| `/command-center/queue/*` | Draft queue, edit, manual publish |
| `/command-center/ai-lab` | Generation |
| `/command-center/brands/*` | Brands, Brand Brain editor, growth |
| `/command-center/campaigns/*` | Campaigns / activations |
| `/command-center/relationships/*` | CRM |
| `/command-center/account-health` | Connection health list |
| `/command-center/settings/integrations` | Social connector inventory (auth disabled) |
| `/command-center/calendar` | Redirect → Today |
| `/command-center/analytics`, `/engagement` | Scaffolds |

Nav: `lib/command-center/navigation.ts`

### Services

| Path | Role |
|---|---|
| `lib/command-center/actions.ts` | Content CRUD, approvals, schedule, Brand Brain, inventory |
| `lib/command-center/content-workflow.ts` | Draft transition rules |
| `lib/command-center/brand-brain.ts` | Seed brains + helpers |
| `lib/command-center/brand-definitions.ts` | Canonical brand keys |
| `lib/growth/publication-store.ts` | Manual handoff + confirm (serializable) |
| `lib/growth/manual-publication.ts` | Destination / URL validation |
| `lib/growth/server-actions.ts` | Server actions for manual publish |
| `lib/ai-lab/*` | Context, prompt, provider, draft creation |
| `lib/social-accounts/*` | Adapters, OAuth helpers, vault, capability gate |
| `lib/game-day/*` | Relevance + recommendations |
| `lib/auth/allowlist.ts`, `auth.ts`, `proxy.ts` | Auth gate for `/command-center` |

### API routes

| Path | Behavior |
|---|---|
| `/api/auth/[...nextauth]` | Auth.js |
| `/api/social-accounts/oauth/[platform]/start` | **501** foundation |
| `/api/social-accounts/oauth/[platform]/callback` | **501** |
| `/api/social-accounts/[id]/capabilities/verify` | **503** |
| `/api/social-accounts/authorizations/[id]/discover` | **503** |

---

## 4. Brand Brain

### Storage

Brand Brain is **first-class columns on `Brand`** (not a separate table): purpose, core promise/proposition, audiences, jobs-to-be-done, voice/traits, communication patterns, content pillars, content modes (JSON), prohibited content, factual requirements, affiliation restrictions, AI operating instructions, primary CTAs, relevant URLs, terminology JSON, visual direction, cadence notes, `brandBrainVersion` / `brandBrainConfiguredAt`.

Configured when both version and configured-at are set (`hasConfiguredBrandBrain`).

### Seeds / definitions

- Definitions: `lib/command-center/brand-definitions.ts`
- Brains: `lib/command-center/brand-brain.ts`
- Seed: `prisma/seed.ts` (core portfolio)
- ExactStat / Vote Your Cast: `lib/growth/exactstat.ts`, `lib/growth/voteyourcast.ts` + init scripts (gated; see `docs/growth-brand-init-approvals.md`)

All nine studio brands have brain definitions, including deferred FantasyTrack and Eyez on the Prize.

### Consumption by social content generation

AI Lab **requires** a configured Brand Brain (`lib/ai-lab/context.ts`) and embeds it as authoritative context (`lib/ai-lab/prompt.ts`). Generation is therefore already Brand Brain–connected for draft creation. Manual drafts can be authored without regenerating via AI.

Graphics are guidance text (`visualDirection` / `visualBrief`), not binary assets.

---

## 5. Social account registry — current state and minimum additions

### What already exists on `SocialAccount`

- Brand + platform mapping  
- Handle, display name, profile URL  
- `externalAccountId` (usable for native or publisher IDs)  
- Lifecycle (`KNOWN | ACTIVE | INACTIVE | DISABLED`)  
- Connection status, publishing mode, publishing/analytics/community enablement  
- Default-per-platform, cadence/platform rules JSON  
- `lastSuccessfulApiInteractionAt`, health fields  
- Auth/capability/health child models for future live connect  

Discord account types already include `WEBHOOK_DESTINATION`.

### Gaps vs portfolio inventory (28 destinations)

Operator-supplied matrix (priority Active brands only for targets):

| Metric | Count |
|---|---|
| Existing destinations (E) | 18 |
| Needed new (N) | 10 |
| Total priority destinations | 28 |
| Conventional publishing | 25 |
| Direct Discord | 3 (ExactStat, RankEyeQ, Handicap Hero) |

Deferred brands (FantasyTrack, Eyez) should remain in registry as **deferred / inactive** so inventory is complete without enabling publish.

### Minimum recommended additions (do not store passwords)

Prefer **additive fields** / small tables over a rewrite:

1. **Inventory status** (or map onto lifecycle + notes): `EXISTING | NEEDS_CREATION | NOT_PLANNED | DEFERRED`  
2. **Publisher binding** (nullable): `publisherProvider` (`BUFFER | PUBLER | DISCORD_WEBHOOK | NONE`), `publisherExternalId` (Buffer channel ID / Publer account ID), `publisherWorkspaceRef`  
3. **Webhook destinations (Discord):** store **credential reference** only (vault key / env ref), never raw webhook URL or password in plaintext app tables once vault exists; until vault exists, keep Discord publish disabled and inventory-only  
4. **Desired platforms not in adapter registry:** LinkedIn, YouTube (enum already supports) — add adapters as contracts when needed  
5. **Last successful publication:** derive from latest `Publication` where `status=PUBLISHED` (query) or denormalize `lastSuccessfulPublicationAt` for desk UX  
6. **Connection health:** reuse `SocialConnectionHealthObservation`; add writers when publisher sync runs  
7. **Seed / CSV import** of the E/N/— matrix into `SocialAccount` rows for Active brands  

Do **not** store social passwords. Prefer Buffer/Publer OAuth or workspace API tokens in a real credential vault; Discord webhook secrets as vault refs.

---

## 6. Publishing integration architecture (provider-independent)

### Fit with existing architecture

Today’s happy path:

```
APPROVED → (schedule → READY/PLANNED) OR (manual handoff → READY + method MANUAL)
         → operator posts externally
         → confirmManualPublication → PUBLISHED + platformUrl
```

Recommended port (new module, e.g. `lib/publishing/`):

```
PublishingPort
  listChannels(provider)
  mapChannel(socialAccountId, externalChannelId)
  createScheduledPost(draftId, accountId, dueAt, media[])
  editScheduledPost(providerPostId, …)
  cancelScheduledPost(providerPostId)
  getPostStatus(providerPostId)
  reconcilePublication(publicationId)
```

Implementations:

| Adapter | Role |
|---|---|
| `BufferPublishingAdapter` | GraphQL: channels, `createPost` / `editPost` / `deletePost`, status poll |
| `PublerPublishingAdapter` | REST: media upload, `/posts/schedule`, job poll |
| `DiscordWebhookAdapter` | Direct webhook POST for announcement text/embeds |
| `ManualPublishingAdapter` | Existing handoff/confirm (keep as default) |

`Publication.method = API` should mean “submitted via PublishingPort,” with `platformPostId` storing **provider** post ID and `platformUrl` filled on reconcile when available.

Keep platform-native OAuth adapters (`lib/social-accounts`) separate: they are for future direct publish/analytics. **Do not** conflate Buffer channel mapping with X OAuth unless product decides to dual-path.

### Requirements checklist

| Requirement | Approach |
|---|---|
| Account discovery / mapping | Provider listChannels → operator maps to `SocialAccount` |
| Create / schedule | Only from `APPROVED` or `READY` with explicit operator action |
| Edit / cancel | Call provider; mirror `PublicationStatus` CANCELLED / PLANNED |
| Status reconciliation | Cron or on-read sync: scheduled → sent/error → PUBLISHED / FAILED |
| Provider IDs / URLs | `platformPostId`, `platformUrl`; optional JSON metadata column later |
| Media hosting | Upload to provider (Buffer assets / Publer media); later add Command Center object storage |
| Errors | `PublicationStatus.FAILED` + `failureReason`; health observation |
| Duplicate prevention | Idempotency key = `draftId` (+ account); refuse second API submit if already PLANNED/READY/PUBLISHED with provider ID |
| Credentials | Server-only env / vault refs; never client; Preview vs Production apps |
| Production safeguards | Feature flag; `publishingEnabled`; Preview Neon only for PoC; allowlist roles OWNER/ADMIN; no approve→publish auto |

### Provider limitations (documented; not invented)

**Buffer (GraphQL API — public docs):**

- Create posts per **single** `channelId` (multi-channel = multiple mutations).  
- Modes include queue (`addToQueue`), `customScheduled` + `dueAt`, `shareNow`, `shareNext`.  
- `schedulingType` `automatic` vs `notification` (some channels cannot auto-publish; e.g. some Instagram personal profiles — check channel before hardcoding automatic).  
- Edit via `editPost`; delete via `deletePost` only while draft / awaiting-approval / scheduled / failed — **not** while publishing or already published.  
- Channel posting schedule readable; **not** updatable via API.  
- Assets supported for image posts; channel-specific metadata for threads, first comments, IG post types, etc.  
- Team/organization auth model applies; API access depends on Buffer plan/product access (confirm commercially before build).

**Publer (REST — public docs):**

- Business/Enterprise API availability.  
- Async: schedule → `job_id` → poll `/job_status/{job_id}`.  
- Media must be uploaded first (direct ≤200MB or from URL).  
- States: scheduled, drafts, immediate publish, auto-schedule, recycle, recurring (bulk has extra constraints).  
- Multi-network in one post payload; bulk up to 500 posts with identical account ID sets.

**Discord webhooks:**

- Simple HTTP POST; no Buffer involvement.  
- Secrets are capability-equivalent to publish rights — vault required before Production.  
- No native “scheduled webhook”; Command Center (or queue worker) owns timing.  
- Rate limits and embed size limits apply; no edit/cancel of Discord messages unless bot token path (out of Phase 0 PoC unless specified).

---

## 7. Content lifecycle evaluation

### Proposed vs current

| Proposed | Current mapping | Gap |
|---|---|---|
| Idea | Opportunity (`NEW`…) / informal | No dedicated “Idea” draft state |
| Draft | `DRAFT` | OK |
| Awaiting Approval | `NEEDS_REVIEW` (+ `REVISION_REQUESTED`) | OK (two states) |
| Approved | `APPROVED` | OK — **does not publish** |
| Scheduled | `READY` + `Publication` `PLANNED` / scheduledFor | Naming mismatch (`READY` ≠ “Scheduled”) |
| Published | `PUBLISHED` | OK |
| Verified | Implicit via confirmed URL / audit | No separate `VERIFIED` status |
| Rejected | `REJECTED` | OK |
| Cancelled | Publication `CANCELLED` (unschedule) | Draft returns to `APPROVED` |
| Failed | Publication `FAILED` | Underused without API path |
| Manual action required | Health `operatorActionRequired` / connection states | Not wired into draft lifecycle |

### Approval ≠ publish (current invariant — retain)

From `content-workflow.ts` and `publication-store.ts`:

- Approve moves to `APPROVED` only.  
- Schedule requires explicit `scheduleDraft` → `READY` + planned publication.  
- Manual publish requires prepare handoff then confirm URL.  
- Substantive edits on `APPROVED`/`READY` force back to `NEEDS_REVIEW`.

**Recommendation:** Keep this invariant. If UX wants “Idea → … → Verified,” prefer **display labels** or additive `Publication.verificationStatus` rather than collapsing approve into publish. Optionally rename UI “READY” to “Scheduled / Ready to publish” without a breaking enum migration in Phase 1.

---

## 8. Product-driven content (read-only integration points)

| Product | Brand key | Existing hooks | Recommendation |
|---|---|---|---|
| ExactStat | `exactstat` | Brand + brain + development brief init | Emit `SourceEvent` on finalized markets (signed webhook / outbox) |
| RankEyeQ | `rank-eye-q` | Game-day `NEEDS_CONTEXT` for slate week | Events: contest created, locked, graded |
| Handicap Hero | `handicap-hero` | Slate `NEEDS_CONTEXT` | Events: contest lifecycle + results |
| Vote Your Cast | `vote-your-cast` | Brand shell; pre-launch brain rules | Events: character approved for publication |
| Team-M8tes | `team-m8tes` | Relevance + activations | Campaign activations already; optional creative campaign events |
| Stadium Slop | `stadium-slop` | Strongest venue/activation rules | Keep rule engine; optional fan engagement campaign events |

### Secure event-driven architecture (avoid DB coupling)

1. Product services emit **immutable domain events** to a queue or HTTPS webhook into Command Center.  
2. Command Center verifies signature + idempotency (`SourceEvent` unique on `sourceProduct + externalEventId`).  
3. Normalize to `SourceEvent.facts` JSON (schemaVersioned).  
4. Async job creates `Opportunity` / recommendations using Brand Brain + campaign activations — **never** query product DBs from Command Center.  
5. Operators still approve content; products never call publish APIs directly.

`GrowthEventExternalIdentity`-style patterns already exist for sports identities; mirror for product event IDs.

---

## 9. CRM and campaign integration

### Present

- Campaigns/activations multi-brand; opportunities linkable to campaigns/activations.  
- Relationships carry `relevantBrands`; activities log EMAIL/DM/…  
- Execution types include `ORGANIC_SOCIAL`, creator/media outreach, partnership.  
- AI Lab can take brand + campaign + activation + opportunity + relationship context.

### Social campaign association (recommended)

- Treat a social push as a `CampaignActivation` (or Campaign with `ORGANIC_SOCIAL`) linked to brands + optional Relationship targets.  
- Link `ContentDraft` / `Publication` back via opportunity ↔ campaign joins already present.  
- For partnerships: Relationship stage + activity notes; do not auto-DM from Command Center in early phases.  
- Scorecards / growth measurements can attribute social publications once API reconcile fills `publishedAt` / URLs.

---

## 10. Deployment and security

### Auth / authorization

- Google OAuth + Auth.js; `/command-center/*` gated by `requireCommandCenterUser()`.  
- Allowlist: `AUTH_ALLOWED_EMAILS` (first → `OWNER`, others → `EDITOR`).  
- Most mutations: OWNER/ADMIN/EDITOR; portfolio allocate stricter.  
- Social integration admin helpers for OAuth routes.

### Environment variable **names** (no values)

Documented / referenced: `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `AUTH_ALLOWED_EMAILS`, `OPENAI_API_KEY`, `AI_MODEL`, `SOCIAL_OAUTH_ROUTES_ENABLED`, `GROWTH_OS_INTEGRATION_DATABASE_URL`, `VERCEL_ENV`, `NODE_ENV`.

**Absent today:** `BUFFER_*`, `PUBLER_*`, `DISCORD_*` webhook/token names.

### Neon / migrations

- Prisma migrations listed in §3; Preview vs Production DB isolation was a prior gated concern — any new social inventory migration must be applied deliberately per environment.  
- Do not run seed/init against Production without approval.

### Tests (representative)

- `lib/command-center/content-workflow.test.ts`, `brand-brain.test.ts`, `today.test.ts`  
- `lib/growth/operations.test.ts`, `integration.test.ts` (manual publication)  
- `lib/ai-lab/*.test.ts`  
- `lib/social-accounts/*.test.ts` (foundation contracts)  
- `lib/game-day/*.test.ts`  
- `lib/auth/allowlist.test.ts`

### Publishing-related risks

| Risk | Mitigation |
|---|---|
| Accidental Production publish | Feature flags; Preview-first PoC; `publishingEnabled` false by default |
| Approve-to-publish footgun | Keep explicit schedule/publish actions |
| Webhook URL leakage | Vault + redaction (`lib/social-accounts/redaction.ts` pattern) |
| Duplicate posts | Idempotency on draftId + refuse re-submit |
| Provider outage | FAILED + manual fallback path (retain MANUAL method) |
| Cross-brand destination mixup | Existing `manualDestinationGaps` brand checks; extend to API path |
| OAuth route enable without vault | Keep `SOCIAL_OAUTH_ROUTES_ENABLED` off until vault approved |

---

## Deliverables summary

### 1–3. Functionality matrix, prod vs local, paths

See §§1–3.

### 4. Architectural gaps

1. No provider publishing port or Buffer/Publer/Discord poster.  
2. No media asset store.  
3. Calendar / analytics / engagement scaffolds.  
4. Inventory status for E/N/deferred destinations not modeled explicitly.  
5. LinkedIn/YouTube adapter contracts missing.  
6. `SourceEvent` ingest pipeline unimplemented.  
7. Lifecycle naming (`READY` vs Scheduled; no Verified).  
8. Live credential vault disabled.  
9. No reconcile worker for scheduled API posts.

### 5. Recommended provider-independent architecture

`PublishingPort` + Buffer / Publer / Discord / Manual adapters; map channels to `SocialAccount`; use `Publication.method=API` + reconcile; keep native social OAuth foundation separate; preserve approve ≠ publish.

### 6. Buffer proof-of-concept requirements

1. Buffer workspace with subset of **non-Production** or clearly flagged test channels (start with 1–2 Active brand X accounts).  
2. Server-side Buffer API credentials in Preview env only (names TBD; never commit).  
3. Implement `BufferPublishingAdapter` behind `PublishingPort`.  
4. UI: map Buffer `channelId` → `SocialAccount`; explicit “Schedule via Buffer” on APPROVED draft.  
5. Persist provider post id; poll status to PUBLISHED/FAILED.  
6. Support cancel/edit only when Buffer allows (scheduled/failed — not published).  
7. Respect `schedulingType` per channel (automatic vs notification).  
8. Media: text-only first; image asset upload second.  
9. Feature flag + audit events; no Production enablement without separate GO.  
10. Automated tests with recorded GraphQL fixtures (no live calls in CI).

### 7. Recommended implementation phases

| Phase | Scope |
|---|---|
| **0** | This audit (done) |
| **1** | Social Account Registry: inventory status, publisher binding fields, seed 28 priority destinations, Discord inventory rows, desk UI for E/N/deferred — **no live publish** |
| **2** | PublishingPort + Manual adapter wrap of existing handoff; lifecycle UX labels; calendar MVP (scheduled publications list) |
| **3** | Buffer PoC on Preview; reconcile job; duplicate guards |
| **4** | Discord webhook adapter (vault-backed) for 3 Discord destinations |
| **5** | Media asset MVP (upload → provider) |
| **6** | SourceEvent ingest from 1–2 products (ExactStat finalized markets and/or RankEyeQ grading) |
| **7** | Publer evaluation / dual-provider if Buffer gaps block platforms |
| **8** | Production publishing GO (flags, runbooks, monitoring) |

### 8. Risks, blockers, dependencies

- Buffer/Publer commercial API access and supported channel types for TikTok/YouTube/IG.  
- Credential vault design approval before any webhook or OAuth secrets in DB.  
- Account creation work (10× N destinations) is **operator/social ops**, not engineering alone.  
- Preview domain / OAuth AUTH_URL work (prior G2+) if login testing needed for new UI.  
- PR #31 / Production merge policy unchanged — do not conflate with Social Desk phases.  
- Avoid coupling to product Postgres; wait on event contracts.

### 9. Features to retain (do not rebuild)

- Brand Brain model + AI Lab consumption  
- Opportunity → BrandAngle → ContentDraft pipeline  
- Approval workflow + substantive-edit invalidation  
- Manual publication handoff/confirm with audit + URL validation  
- Campaign / activation / CRM graph  
- Game-day relevance engine (extend, don’t replace)  
- Social accounts foundation schema (authorization/capability/health)  
- Auth allowlist + Command Center proxy gate  
- `publishingEnabled` / lifecycle defaults that keep autopilot off  

### 10. Recommended next Cursor assignment

**Title:** Social Desk Phase 1 — Account Registry & Inventory (no live publishing)

**In scope:**

- Additive Prisma fields for inventory status + publisher binding (and migration).  
- Seed/upsert script for priority portfolio destinations from the E/N/— matrix (Active brands; mark FantasyTrack/Eyez deferred).  
- Command Center UI: per-brand destination registry (status, handle/URL, publishing enabled, Discord vs conventional).  
- Docs: operator runbook for creating the 10 missing accounts.  
- Tests for inventory helpers and seed idempotency.

**Out of scope:** Buffer/Publer clients, Discord webhook posting, OAuth enablement, Production publish, media library, SourceEvent ingest, PR merge.

**Exit criteria:** All 28 priority destinations represented in Preview DB inventory with correct brand/platform/status; zero live publisher credentials required.

---

## Appendix A — Priority destination checklist (operator)

Use as seed source of truth (Active brands):

| Brand | X | IG | TikTok | YT | Discord | FB | LinkedIn |
|---|---|---|---|---|---|---|---|
| SNG LABS | E | — | — | — | — | — | E |
| Team-M8tes | E | E | E | E | — | N | — |
| Stadium Slop | E | E | E | E | — | N | — |
| ExactStat | E | E | N | — | E | — | — |
| RankEyeQ | E | N | N | — | E | — | — |
| Handicap Hero | E | N | E | — | E | — | — |
| Vote Your Cast | N | N | N | — | — | N | — |

Deferred (registry only): FantasyTrack (E across several), Eyez (mostly N).

## Appendix B — Adapter registry coverage

| Platform enum | Adapter registered | Live auth |
|---|---|---|
| X | Yes | Disabled |
| Instagram | Yes (Meta) | Disabled |
| Facebook | Yes (Meta) | Disabled |
| Discord | Yes | Disabled |
| TikTok | Yes | Disabled |
| LinkedIn | No | — |
| YouTube | No | — |
| Threads / OTHER | No | — |

---

*End of Phase 0 audit. No implementation was performed.*
