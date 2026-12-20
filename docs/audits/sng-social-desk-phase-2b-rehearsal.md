# SNG Social Desk Phase 2B — Neon rehearsal

**Date:** 2026-12-20  
**Authorization:** Owner GO for deletion of two named rehearsal branches, creation of a recovery branch and a rehearsal branch, and rehearsal of the migration and selective import.  
**Decision:** **GO for the rehearsed procedure. NO-GO for Production cutover** until a separate owner authorization covers Production migration, import, merge, and deploy.

Production was not migrated. PR #43 was not merged. Nothing was deployed. No Buffer or OpenAI credentials were activated. No live publishing occurred.

## Branch cleanup

Before deletion, both authorized branches had idle computes, were neither default nor primary, and were not named in any Vercel environment target. The only active Production compute remains `main` / `ep-snowy-star-awqzs6ol`.

| Deleted branch | Backup | SHA-256 |
|---|---|---|
| `phase-b-final-2026-12-15` | `.release-artifacts/neon-branch-audit/backups/phase-b-final-2026-12-15.dump` | `82d4da1185fac50801212d0da589b466b0924a30c460edb65a9d4bc4e3bc6014` |
| `rehearsal-compliance-v1-2026-12-18` | `.release-artifacts/neon-branch-audit/backups/rehearsal-compliance-v1-2026-12-18.dump` | `36c56674711c4b6932e54cb1c53444406722366f9bf98aa511794d61f83041ad` |

Retained: `main`, every `pre-*` recovery branch, and `preview-growth-os-v1-20261003`.

## New branches

| Branch | Id | Endpoint | Parent | Role |
|---|---|---|---|---|
| `pre-social-desk-2026-12-20` | `br-rapid-violet-aw62tkur` | `ep-purple-term-aw1hos0i` | `main` | Recovery checkpoint. Left unmigrated. Counts match Production. |
| `rehearsal-social-desk-2026-12-20` | `br-twilight-leaf-awi0pjk0` | `ep-bold-boat-aw4vpt2h` | `main` | Isolated rehearsal clone. |

Both clones matched Production before any rehearsal write: 22 migrations, latest `20261218120000_corporate_compliance_v1`, Organization 199, Contact 1, Campaign 12, Team 199, SportsParticipant 1010, ComplianceObligation 16, ComplianceOccurrence 23, SocialAccount 0.

## Rehearsal result

`prisma migrate deploy` on the rehearsal branch applied `20261220120000_social_desk_buffer_pilot`. Production and the recovery branch stayed on the compliance migration, with no `MediaAsset` table.

The first import apply failed because Prisma's default interactive transaction timeout is 5 seconds, which is too short for this import on Neon. The transaction rolled back. Rehearsal counts were unchanged, and Production was unchanged. The transfer transaction timeout was raised to 120 seconds, and the apply was retried.

| Step | Result |
|---|---|
| Dry-run | 105 creates, 1 ExactStat update, 8 other-brand skips, 0 conflicts |
| Apply | ExactStat Brand Brain V2, 21 APPLIED reviews, CURRENT Product Reality (`PUBLIC_DEMO`, participation false), CURRENT Growth Brief, 35 social accounts |
| Second apply | 0 creates, 0 updates, 0 conflicts. Inventory seed created 0 and changed 0 brand priorities |
| Publishing | 0 accounts enabled, 0 Buffer mappings, 0 connected accounts, 0 media rows |
| Other brands | Unchanged. `vote-your-cast` remains `DEFERRED` and unconfigured |
| Preserved counts | CRM, outreach, sports, and compliance counts unchanged, including Organization 199, Team 199, SportsParticipant 1010, ComplianceObligation 16, ComplianceOccurrence 23, ContentDraft 4, GrowthEvent 283 |

Export used: `.release-artifacts/exports/command-center-intelligence-2026-12-20T17-56-39-023Z.json`, SHA-256 `5f5cd8ea6e59cce749044196f40039d73a4296c896a0fcc0605bdbd184a52323`.

## Flags

`AI_GENERATION_ENABLED`, `BUFFER_INTEGRATION_ENABLED`, and `BUFFER_PUBLISHING_ENABLED` are absent from the Vercel Production and Preview environment lists. Unset is treated as off. `BUFFER_API_KEY` is also absent. An OpenAI key exists only on the old `feature/ai-lab-v1` Preview scope, and generation stays off unless `AI_GENERATION_ENABLED` is exactly `true`.

## Production state after rehearsal

Production endpoint `ep-snowy-star-awqzs6ol` is still on `20261218120000_corporate_compliance_v1`, with 0 social accounts, ExactStat Brand Brain unconfigured, and the same CRM, sports, and compliance counts recorded before the rehearsal.

## Cutover

Do not run Production migration, import, merge, or deploy until separately authorized. When that authorization is given, migrate Production first, then dry-run and apply the selective import with the recovery branch name and export SHA, then merge PR #43. Keep all three flags false.
