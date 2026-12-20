# SNG Social Desk — Phase 2: OpenAI + Buffer pilot

Status: **ENGINEERING COMPLETE on branch `feature/social-desk-buffer-pilot`. NO-GO for Production until the owner authorizes each step in §9.**

Every capability is off by default. Nothing was deployed. Production was not written to, migrated or changed. No billable OpenAI call and no Buffer call against a real account was made.

---

## 1. Current-state audit (before this phase)

| Area | Found |
|---|---|
| AI generation | The OpenAI Responses API was implemented through `fetch` (`lib/ai-lab/openai-provider.ts`) with strict JSON output and `GenerationRun` usage and cost fields. **Generation turned on whenever a key was present**, and `AI_MAX_REQUESTS_PER_HOUR` was read but not enforced. |
| Buffer | Existed only as the `PublishingProviderTarget.BUFFER` enum value and a free-text `publisherExternalId`. There was no client, env var, adapter or call. |
| Publishing | Manual publishing only: an approved draft went to a READY publication, the operator posted by hand, and then confirmed the URL. `Publication.method=API` was never written. |
| Approval | A substantive edit already invalidated approval. There was no content fingerprint, so approval and content could not be compared exactly. |
| Media | None. There was no asset model, upload, or storage package. `visualBrief` was free text. |
| Jobs | The `Job` model exists but is unused. There is no cron or worker. |
| Registry | 9 brands and 35 destinations. Social OAuth adapters and the credential vault are intentionally disabled stubs. |
| Production data (read-only check) | 0 SocialAccount rows. The ExactStat Brand Brain is not configured, and there are no Product Reality or Growth Brief rows. Earlier generation runs used OpenAI. The latest migration is `20261218120000_corporate_compliance_v1`. |

The design reuses the existing pieces: the AI Lab, ContentDraft and Approval, Publication, the SocialAccount registry, the audit events, and `withSerializableRetry` with `FOR UPDATE` locking. Buffer was added as one adapter behind `lib/publishing/`. No per-brand agents were created.

## 2. What was built

**Workflow:** generate, then attach media, review, approve, Owner authorizes, Buffer, reconcile, and engagement metrics.

- **Approval is bound to the exact content.** On approval the system stores a sha256 of the composed text, the destination, and the ordered media (id, hash or URL, alt text). Any later change to the text, destination or media makes that approval stale. The draft returns to NEEDS_REVIEW and any queued or scheduled publication is cancelled.
- **Approval never publishes.** Live submission is a separate **Owner-only** action. The Owner must tick the authorization checkbox and type `PUBLISH`. All three flags must be on, and the hash must match the current approval.
- **Pilot channels are explicit.** Only `exactstat:X` (twitter), `team-m8tes:INSTAGRAM` (instagram) and `stadium-slop:TIKTOK` (tiktok) can be mapped. Mapping is a per-channel Owner action that checks:
  - the brand
  - the platform and Buffer service
  - the handle against the Buffer channel name
  - that the channel is not disconnected or locked

  Mapping does **not** turn on publishing. That needs a further Owner toggle per channel. No other Buffer channel is ever enabled.
- **Mapped accounts are locked in the registry.** The generic registry editor cannot change a mapped account's provider, channel ID, handle, connection, method or existence, and cannot change its publishing flag. The account must be unmapped first, and unmapping is blocked while a post is active.
- **No duplicate posts.**
  - `Publication.submissionKey` is unique per draft and content hash, and claims run in a Serializable transaction.
  - A timeout or network failure becomes `SUBMISSION_UNKNOWN` instead of a retry. Reconcile then adopts the matching Buffer post or, after 15 minutes, releases the claim so it can be retried.
  - Three parallel submissions produced exactly one Buffer create in validation.
- **Active posts lock the draft.** While Buffer holds a post, editing, media changes, archiving, scheduling and manual handoff are all blocked.
- **Publication lifecycle:** Owner cancel deletes the post in Buffer. Reconcile reads the state:
  - sent posts become PUBLISHED, using a validated platform URL
  - errored posts become FAILED
  - deleted posts become DELETED
  - Instagram and TikTok notification posts count only once they are marked as published
  - Metrics sync is stored on the Publication.
- **Media (URL-based):**
  - The Owner confirms the brand has the rights to the file.
  - The server fetches the file with SSRF protection (https only, private addresses refused, redirects re-checked) and sniffs the MIME type.
  - It reads image dimensions and MP4 duration and dimensions, and hashes the file (up to 25 MB).
  - It checks the file against per-platform rules for size, type, aspect, duration and alt text.
  - On authorization, the file goes to Buffer's asset upload. Buffer's reported facts are re-validated.
- **Safeguards (publish-blocking):**
  - Platform text limits (X counts characters by weight).
  - Unverified URLs.
  - Participation CTAs unless the CURRENT Product Reality says participation is available.
  - Offers or promotions, and partnership or relationship claims.
  - Availability claims unless readiness is PUBLIC or GA.
  - **ExactStat:** real-money language, customer winnings, live wagering, and dollar amounts without a Demo $ label. Market language without a label raises a warning. The standard "not real money" disclaimer is allowed.

  The same rules are passed into the generation prompt and appended as warnings to generated output.
- **AI controls:**
  - Generation runs only when `AI_GENERATION_ENABLED=true`.
  - The hourly request limit is now enforced before a run is created.
  - Regenerating creates a new run linked to the previous one.
  - The prompt includes platform requirements, publishing restrictions and the 8 most recent approved or published posts, to reduce repetition.
  - Error text is redacted, including `sk-…` keys.
- **UI:**
  - `/command-center/queue/[id]/desk` (Social Desk): approval, publishing and destination status; a platform preview with a character counter; caption and destination editing; media; review actions; the publication gate with every blocking reason; Owner authorization; and Buffer status with reconcile, metrics and cancel.
  - `/command-center/social-accounts/buffer`: flag status (never the key), health, organizations and channels, the three pilot mapping cards, and recent posts.

## 3. Owner configuration (Vercel → Project → Settings → Environment Variables)

Enter secrets **only in the Vercel dashboard**, never in chat, code, commits or tickets. All flags must be exactly `true` to take effect, and any other value means off.

| Variable | Value | Notes |
|---|---|---|
| `OPENAI_API_KEY` | your key | Server-only; never shown in the UI. Use a project key with a spend limit set in the OpenAI dashboard. |
| `AI_MODEL` | an OpenAI model name that supports structured output, e.g. a current GPT model | Required for live generation. |
| `AI_GENERATION_ENABLED` | `false` | Change to `true` only for an authorized generation test. |
| `BUFFER_API_KEY` | your Buffer key | Create it **on or after Dec 3, 2026** so it includes the `assets:read` and `assets:write` scopes, which media needs. Use a personal key for engagement metrics. |
| `BUFFER_INTEGRATION_ENABLED` | `false` | `true` allows health checks, channel discovery, mapping and status sync. It does not publish. |
| `BUFFER_PUBLISHING_ENABLED` | `false` | `true` allows Owner-authorized submissions only. |
| Optional | `AI_MAX_REQUESTS_PER_HOUR`, `AI_MAX_OUTPUT_TOKENS`, `AI_REQUEST_TIMEOUT_MS`, `AI_PRICE_INPUT_PER_1M_USD`, `AI_PRICE_OUTPUT_PER_1M_USD` | Limits and cost estimates. |

Set these variables for the environment being tested (Preview or rehearsal first). Redeploy after changing them.

## 4. Files and migrations

**Migration (additive only):** `prisma/migrations/20261220120000_social_desk_buffer_pilot/migration.sql`.
- New enums: `ProviderPostState`, `MediaAssetKind`, `MediaAssetSource`, `MediaStorageProvider`, `MediaAssetStatus`.
- New tables: `MediaAsset` and `ContentDraftMedia`.
- New nullable or defaulted columns:
  - `SocialAccount`: publisher organization, verification time, metadata
  - `Approval`: `contentHash`
  - `Publication`: provider fields, `submissionKey` (unique), content hash, authorization, attempts, sync, metrics

Applied to local and to the isolated Neon rehearsal branch only.

**New:**
- `lib/publishing/`
  - `platform-rules.ts`, `content-hash.ts`, `safeguards.ts`
  - `media-probe.ts`, `media-store.ts`
  - `server-actions.ts`
  - `buffer/{config,client,adapter,pilot,store}.ts`
  - tests
- `lib/ai-lab/rate-limit.ts` (+ test)
- `app/command-center/queue/[id]/desk/page.tsx`, `app/command-center/social-accounts/buffer/page.tsx`
- `scripts/validate-social-desk-buffer.ts`

**Modified:**
- `prisma/schema.prisma`
- `lib/ai-lab/{actions,context,draft,openai-provider,prompt,provider,usage}.ts`, `usage.test.ts`
- `lib/command-center/actions.ts`: approval hash, provider locks, desk save, registry lock for mapped accounts
- `lib/growth/publication-store.ts`: manual handoff blocked while a Buffer post is active
- `lib/social-accounts/redaction.ts`
- `components/command-center/form-notice.tsx`
- Queue and social-accounts pages: links to the new pages

CRM, outreach, sports catalog, Corporate Compliance and manual publishing were not otherwise changed.

## 5. Test results

| Check | Result |
|---|---|
| Unit tests (vitest) | 382 passed, 6 skipped |
| Typecheck | clean |
| Lint | 0 errors (3 warnings that already existed) |
| `next build` | passes; both new routes compile |
| DB validation (`scripts/validate-social-desk-buffer.ts`, fake Buffer at the fetch layer) | **all checks pass on local, and on the isolated Neon rehearsal branch** (run twice) |
| Local UI walkthrough | approve, then edit caption: the approval goes stale and the draft returns to NEEDS_REVIEW; the gate lists the owner-boundary blocks; the Buffer page shows all three flags off |

The DB validation covers:
- pilot mapping rules, with flags off by default
- approval invalidation on text, destination and media changes
- media rights, aspect ratio and alt text
- the ExactStat real-money block
- authorized submission and its audit record, and media upload
- the concurrency and duplicate guard
- edit and manual-handoff locks
- reconcile to PUBLISHED, then metrics
- failure then retry; an unknown outcome then adopted or released
- cancel, and the unmap block
- that no other account is enabled and no GenerationRun is created
- fixture cleanup

Running it refuses Production.

## 6. Owner walkthrough (once enabled in a test environment)

1. **Buffer page:**
   - Confirm the health check passes and your organization is listed.
   - On a pilot card, choose the matching Buffer channel, then click **Map**. A mismatched brand, service or handle is refused.
   - Turn on **Pilot publishing** for that channel only.
2. **Create a draft:** AI Lab, then an opportunity with verified facts, then generate. Or write a draft by hand. The draft destination defaults to the brand's mapped account.
3. **Social Desk** (Content Queue → *Social Desk*):
   - Check the preview and character count. Optionally attach a media URL you hold the rights to, with alt text.
   - **Approve this exact content.**
4. **Authorize:**
   - Read the publication gate. Every block must be cleared.
   - Pick a mode: queue, a schedule at least 5 minutes ahead, or now.
   - Tick the authorization box, type `PUBLISH`, and submit.
5. **Follow up:**
   - Use **Reconcile** until the post shows PUBLISHED with its link. Then **Sync metrics**.
   - **Cancel** deletes the post in Buffer while it is still pending.
6. **Notification posts** (Instagram and TikTok): finish them in the Buffer mobile app and mark them published there. Reconcile picks that up.

## 7. Brand readiness

- **ExactStat:** the Brand Brain V2 is configured and Product Reality is CURRENT in the validated environments. It is a public demo, participation is unavailable, and only Demo $ is used. Market statistics are **not** stored in the Command Center. A post's market facts must come from a verified opportunity, an event, or context the operator supplies.
- **Team-M8tes and Stadium Slop:** Brain V1 only, with no Product Reality. Safeguards block participation, availability and offer claims for these brands. Their pilot posts should stay to non-promotional brand content until the Owner verifies a Product Reality.

## 8. Remaining limitations

- Media is URL-only. There is no file upload or storage, and the Media Studio is out of scope.
- WebM and HEIC dimensions are not parsed. These files fail closed on platforms that need dimensions.
- The URL fetch re-checks DNS on every hop. A DNS-rebinding race between the check and the connection remains a small residual risk; it is limited to https and to the server reading data back.
- There is no background worker. Reconcile and metrics are on-demand buttons, and an UNKNOWN submission resolves on the next reconcile.
- The approver may also be the author. The Owner-only authorization step is the separation control for the pilot.
- Buffer metrics need a personal key, and the fields available vary by service.
- Production has none of the prerequisites yet (see §9).

## 9. Production deployment recommendation

**Recommendation: GO to merge and deploy with every flag off, then open the pilot one step at a time, each under separate Owner authorization:**

1. Apply the additive migration to Production (`prisma migrate deploy`) **before** merging. The build does not run migrations, and the new code reads the new columns. The current code ignores those columns, so migrating first is safe.
2. Merge the PR so that Vercel deploys `main`. With all flags `false`, the new pages show "Off" and nothing calls Buffer or OpenAI.
3. Seed the Social Desk inventory in Production (it currently has 0 accounts).
4. Transfer the ExactStat Brand Brain, the CURRENT Product Reality and the Growth Brief through the existing brand-intelligence transfer process.
5. Set the keys in Vercel. Turn on `BUFFER_INTEGRATION_ENABLED` and map the three pilot channels.
6. **First live pilot:** one ExactStat X post, text-only, using verified market information, with Demo $ labeling only. Turn on pilot publishing for `exactstat:X` only, then `BUFFER_PUBLISHING_ENABLED`, then authorize the post. Reconcile and review before enabling Team-M8tes or Stadium Slop.
7. Turn on `AI_GENERATION_ENABLED` only when a billable generation test is separately authorized.

Engineering stops here at the owner credential and authorization boundary.
