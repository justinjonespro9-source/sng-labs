# Corporate Compliance & Renewals V1 — Release Report

**Date:** 2026-12-18 · **Branch:** `feature/corporate-compliance-v1` · **Status:** Owner GO received; Production cutover governed by the preflight below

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

## Production cutover

Recorded in the Production evidence section of this report after the governed cutover.
