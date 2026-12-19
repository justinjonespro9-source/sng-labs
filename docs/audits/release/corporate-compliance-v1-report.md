# Corporate Compliance & Renewals V1 — Release Report

**Date:** 2026-12-18 · **Branch:** `feature/corporate-compliance-v1` · **Status:** **ENGINEERING_COMPLETE** — released to Production (`c8b69f5`; CI fix `a3d89bb`); remaining items are owner operational tasks

> This repository is public. Corporate identifiers (state file number, formation date, filing references, fees, NAICS selection, exemption details) and nonpublic IP information are **not** recorded here. They live only in the gitignored private facts file (`.release-artifacts/compliance-private/corporate-facts.json`, shape in `scripts/compliance-corporate-facts.example.json`) and in the Production database behind Owner/Admin authentication. Screenshots and raw logs stay in `.release-artifacts/`.

## Outcome

A private Corporate Compliance & Renewals module under **Operate → Corporate Compliance** (`/command-center/compliance`), with in-app reminders on the dashboard, Today and Home.

## Owner decisions (2026-12-18)

- Owner/Admin-only editing; Editor/Viewer read-only.
- Domain and patent placeholders approved for Production.
- Official government authority links approved (MN Secretary of State, FinCEN, IRS, MN Department of Revenue, USPTO).
- Unverified dates and filing references stay `NEEDS_VERIFICATION`.
- Reminders stay in-app only. No email, SMS or external notifications.

## Architecture

| Area | Decision |
| --- | --- |
| Data model | One additive migration: `ComplianceObligation` (definition) + `ComplianceOccurrence` (each filing period) |
| Auth | `proxy.ts` + Command Center layout gate every `/command-center/*` route; pages re-check the session; all 6 server actions require **Owner or Admin** (`assertCanEditCompliance`) |
| Audit | Every mutation writes a `compliance.*` `AuditEvent` in the same transaction (entityType `ComplianceObligation`) |
| Time | Due dates stored as Central midnight; status and reminders use Central calendar days |
| Today / Home | New `COMPLIANCE_OBLIGATION` source reads occurrences directly — no copied records |
| Brands | Obligations are company-wide (`brandId` null) or linked to a portfolio brand |

### Status and recurrence rules

- Persisted states: `UPCOMING`, `COMPLETED`, `NEEDS_VERIFICATION`, `NOT_APPLICABLE`. `DUE_SOON` (≤30 days) and `OVERDUE` (from the day after the due date, Central) are derived at read time.
- A due date counts as verified only with a verification source; otherwise it stays `NEEDS_VERIFICATION`.
- Completing a recurring occurrence keeps it as history and creates **at most one** successor (`generatedFromId` unique; `(obligationId, dueDate)` unique; an open sibling blocks generation).
- Successor dates are a cadence projection saved as `NEEDS_VERIFICATION` unless the owner enters the confirmed deadline. No jurisdiction-specific deadline logic exists.

## Migration

`20261218120000_corporate_compliance_v1` — strictly additive: `CREATE TYPE` ×3 (`ComplianceCategory`, `ComplianceStatus`, `ComplianceRecurrence`), `CREATE TABLE` ×2, 3 unique + 3 non-unique indexes on the new tables, 3 foreign keys from the new tables (`Brand` → `ON DELETE SET NULL`). No `DROP`, `RENAME`, or change to any existing table or index. Pre-existing unrelated index drift in the Prisma diff (one `Team` index, four `Social*` index names) was deliberately excluded. The `schema.prisma` diff is formatting plus 92 added lines (whitespace-insensitive diff).

Rollback: revert the app; drop the two tables and three enums, or restore the recovery checkpoint.

## Seed (`scripts/seed-corporate-compliance.ts`)

Create-if-missing by key, never updates or deletes. Skips creation when an equivalent owner-entered record exists (same title; for domains, any domain record naming the host; for patents, any patent record on the same brand). Refuses the Production host unless `--production` with `COMPLIANCE_PRODUCTION_GO=owner-go` and `COMPLIANCE_RECOVERY_BRANCH` set. Output is counts and keys only.

| Key | Record | Seeded state |
| --- | --- | --- |
| `sng-labs-llc:mn-annual-renewal` | Minnesota LLC annual renewal | 2026 completed (owner-confirmed); 2027 upcoming, due Dec 31, 2027 |
| `sng-labs-llc:naics-confirmation` | Confirm NAICS selection | Needs verification (owner to confirm) |
| `sng-labs-llc:federal-boi-report` | Federal BOI report (FinCEN) | Not applicable (owner-confirmed domestic-company exemption) |
| `sng-labs-llc:federal-income-tax-return` | Federal income tax return | Tax years 2026, 2027 — needs verification, no date |
| `sng-labs-llc:minnesota-income-tax-return` | Minnesota income tax return | Tax years 2026, 2027 — needs verification, no date |
| `sng-labs-llc:estimated-tax-payments` | Estimated tax payments (if applicable) | Tax years 2026, 2027 — needs verification, no date |
| `sng-labs-llc:contractor-information-returns` | Contractor information returns (1099-NEC, if applicable) | Tax years 2026, 2027 — needs verification, no date |
| `sng-labs-llc:mn-sales-and-use-tax` | Minnesota sales and use tax (if applicable) | Tax years 2026, 2027 — needs verification, no date |
| `sng-labs-llc:payroll-tax-obligations` | Payroll tax obligations (if applicable) | Tax years 2026, 2027 — needs verification, no date |
| `domain:snglabs.com` | Corporate domain (company-wide) | Owner-confirmed domain; expiration needs verification |
| `domain:exact-stat.com` | ExactStat domain | Owner-confirmed domain; expiration needs verification |
| `domain:<host>` | Domains already listed on Brand records | Needs verification, no registrar or expiration |
| `patent:<brandKey>` | Patent application placeholders (FantasyTrack, Eyez on the Prize) | Needs verification, no application number or deadline |

No trademark records were seeded. No patent numbers, deadlines, domain expirations or trademark statuses were invented.

## Patent / trademark / domain workflow

On the dashboard coverage section, Owner/Admin see **Add patent application**, **Add trademark** and **Add domain** links, which open the add form prefilled with the category, the USPTO or registrar guidance and a `NEEDS_VERIFICATION` start. Each patent/trademark detail page shows a four-step verification workflow: record the application in the edit form, verify each deadline against USPTO Patent Center with the source, record completions, and keep nonpublic application details only in the app — never in repository documents.

## Validation (pre-Production)

| Check | Result |
| --- | --- |
| Unit tests `lib/compliance/rules.test.ts` | 16/16 pass |
| DB validation `scripts/validate-compliance-v1.ts` (39 checks) — local | 39/39 PASS |
| DB validation — fresh rehearsal branch `rehearsal-compliance-v1-2026-12-18` (created from Production 2026-12-19 01:20 UTC) | Migration applied cleanly; seed 16 obligations / 23 occurrences, second run 0 created / 16 skipped; 39/39 PASS |
| Owner-edit preservation | Edited record survives reseed unchanged (`seed_preserves_owner_edits`) |
| Data preservation (rehearsal, all 91 tables) | Only `ComplianceObligation` (+16), `ComplianceOccurrence` (+23), `AuditEvent` (+16 seed audit events) and `_prisma_migrations` (+1) changed |
| Authorization | 6/6 server actions call the Owner/Admin guard; Editor/Viewer rejected in unit tests |

## Production cutover — GO (2026-12-19 UTC)

| Item | Evidence |
| --- | --- |
| Database identity | Neon project `bitter-mountain-51652786`, branch `main` (`br-square-shape-aw1w2ofh`), endpoint `ep-snowy-star-awqzs6ol` |
| Recovery checkpoint | `pre-compliance-v1-2026-12-18` (`br-dark-shadow-awvplrck`), created from Production 2026-12-19 01:17 UTC, before any change. To free the slot, the superseded rehearsal `phase-b-crm-2026-12-15` was deleted; the old rehearsal `phase-c-outreach-matrix-2026-12-15` was replaced by `rehearsal-compliance-v1-2026-12-18` |
| Before counts | 91 tables, 9 brands, 21 applied migrations, no compliance tables |
| Migration | `prisma migrate deploy` applied only `20261218120000_corporate_compliance_v1` (applied before merge; the current app ignores the new tables) |
| Seed run 1 | 16 obligations, 23 occurrences created, 0 skipped |
| Seed run 2 | 0 created, 16 skipped |
| After counts (all 91 prior tables) | Unchanged except `AuditEvent` 49 → 65 (exactly the 16 seed audit events) and `_prisma_migrations` 21 → 22; brand keys identical; unchanged again after deploy |
| PR | [#39](https://github.com/justinjonespro9-source/sng-labs/pull/39), merged as `c8b69f5` |
| Deployment | GitHub Production deployment `8679259800` for `c8b69f5` → `success`; `www.snglabs.com` and the deployment URL both serve Vercel deployment `dpl_5zT3QN8X1VuFBVFwFVJzH71JkN1d` |
| CI | Vercel build pass. `verify` failed only on the pre-existing `lib/growth/operations.test.ts` alias error (also failing on `main` for #36–#38); fixed in #41 |

### Production verification (`scripts/verify-compliance-v1-production.ts`, read-only)

| Check | Result |
| --- | --- |
| Minnesota renewal 2026 completed (Dec 18, 2026) | PASS |
| Minnesota renewal 2027 upcoming, due Dec 31, 2027, single occurrence | PASS |
| Federal BOI `NOT_APPLICABLE` | PASS |
| NAICS selection `NEEDS_VERIFICATION`, no verification source | PASS |
| Tax verification tasks: 6 obligations × tax years 2026/2027 = 12, no dates | PASS |
| exact-stat.com (ExactStat) and snglabs.com (company-wide) tracked once each, no expiration | PASS |
| Patent placeholders (FantasyTrack, Eyez on the Prize) unverified, no reference or deadline | PASS |
| No trademarks seeded | PASS |
| Dashboard read model: 0 overdue, 0 due ≤90, 1 completed this year, 20 need verification | PASS |
| Today read model surfaces the 2027 renewal in its due window (none in the current 14-day window, as expected) | PASS |
| Unauthenticated GET `/command-center/compliance`, `/compliance/[id]`, `/command-center`, `/today` | 307 → sign-in |
| Unauthenticated POST (server action) to compliance routes | 307 → sign-in; no rows changed |

## Engineering closeout (2026-12-18)

**Status: `ENGINEERING_COMPLETE`.** No further development, testing cycles or PRs are planned for V1 unless a material defect is found.

| Item | Result |
| --- | --- |
| Post-deploy acceptance (read-only) | All 13 `scripts/verify-compliance-v1-production.ts` checks pass; all 93 tables unchanged since deploy |
| CI repair | [#41](https://github.com/justinjonespro9-source/sng-labs/pull/41): `lib/growth/relationships.ts` now imports `../crm/stages` (Vitest has no `@/` alias). One line; no behavior, test or schema change. Vitest 61 files / 350 tests pass (previously 1 suite failed to load) |
| `main` CI | `verify` green on `a3d89bb`, the first green `main` run since #36 |
| Production deployment | GitHub deployment `8679488002` for `a3d89bb` → `success`; `www.snglabs.com` serves Vercel deployment `dpl_97zAAFjHbTiKSJePDgMWsj5JtCnf` |
| Database | No schema change, migration or write: 93 tables and 22 applied migrations (latest `20261218120000_corporate_compliance_v1`) before and after; every table count identical |
| Role enforcement | Owner/Admin guard on all 6 server actions, covered by unit tests and local validation. Production has only the Owner account; no test users were created |

### Continuity

The register lets an authorized Owner/Admin successor find upcoming obligations (dashboard buckets, 12-month calendar, Today, Home) and see each record's responsible party, official authority link, notes, period history and audit trail. **Document references** record *where* supporting records are kept (for example, a document-store path), never the documents themselves. Credentials, registrar logins and legal documents stay outside the application and this repository.

### Owner operational tasks

These are owner tasks, not engineering failures:

- Signed-in walkthrough (below); the first real update doubles as the Owner authorized-update check.
- Populate the records: domain expirations and registrar links (and domains for brands without one), patent application details verified against USPTO, accountant confirmation for the 6 tax obligations, NAICS confirmation, and document-location references for all records.
- Verifying Editor/Viewer in Production is optional and requires inviting an account, which is a separately approved Production change.

## Owner walkthrough

1. Sign in at `www.snglabs.com` and open **Operate → Corporate Compliance**. Expect 0 overdue, 1 completed this year and 20 items needing verification.
2. Open **Minnesota LLC annual renewal**: 2026 shows Completed, 2027 shows Upcoming for Dec 31, 2027. Home lists it once it is within 90 days; Today lists it in its window.
3. **Confirm NAICS selection**: after checking the filed record, use *Record completion* with the reference (one-time; no successor).
4. **Tax tasks** (income, estimated, 1099-NEC, MN sales and use, payroll): once your accountant confirms applicability, use *Verify due date* with the deadline and source, or *Mark not applicable*.
5. **Domains**: enter each registrar expiration with the registrar as the source. Use **Add domain** for any domain not listed.
6. **Patents**: use **Add patent application** for each remaining application. Record application details in the app only, then verify each deadline against USPTO Patent Center.
7. Editors and Viewers can view but not change compliance records.
