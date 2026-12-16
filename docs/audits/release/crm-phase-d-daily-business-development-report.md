# Phase D — Daily Business Development Queue & Execution Workspace

**Status:** Implemented, validated, and **released to Production** (PR #36 / `91139f1` / `dpl_5a32DXFcUuTtac4ivaoprY4PZfAt`). See [`crm-phase-d-production-cutover-report.md`](crm-phase-d-production-cutover-report.md).  
**Schema migration:** **None** (no additive Prisma migration required or applied).

Phase C answers where commercial coverage stands. Phase D answers what to do next — as a derived daily execution workspace over existing CRM commitments, not a parallel task system.

---

## 1. Existing architecture audit

| Surface | Role relative to Phase D |
|---|---|
| `/command-center/today` | General 14-day calendar (drafts, publications, relationship follow-ups, sports, activations). **Preserved.** BD is a dedicated CRM execution workspace with an entry link from Today. |
| `Relationship.nextAction` / `nextFollowUpAt` | Primary owner-approved commitment source |
| `GrowthAction` | Persisted owner-approved tasks; deduped against matching relationship commitments |
| `RelationshipActivity` | Evidence for awaiting-response / waiting-on-us vs them; activity cadence counts |
| `RelationshipCampaign` + `Relationship.campaignId` | Campaign membership context (Phase C attribution rules preserved for activity) |
| `ContactProductInterest` | Interest-without-next-action suggestions (brand-scoped; never campaign-generated) |
| Campaigns / activations | Filter + context links; no auto-attribution of historical outreach |
| Phase C Outreach Matrix | Strategic / organization-oriented; BD does not duplicate the matrix |
| Phase C commercial lanes | Reused via `commercialLanes` / `listCrmBrandOptions` (9 brands, 6 lanes) |
| Scorecards / campaign targets | Not used for BD queue items; operating-goal gap documented below |
| Owner timezone | America/Chicago via existing `lib/growth/time.ts` helpers |

**Decision:** Dedicated `/command-center/business-development` workspace rather than overloading Today. Today remains the general operating calendar; BD is CRM commitment execution.

---

## 2. Reused models and workflows

- Organizations, Contacts, Relationships, RelationshipActivity, ContactProductInterest, RelationshipCampaign, GrowthAction, Campaign, Brand
- Contact workspace: log communication, update next action / follow-up, product interest, LinkedIn / email fields
- `isActiveRelationship` / closed Phase B stages
- Central day-boundary helpers (`startOfCentralDay`, `centralDayKey`, `normalizeCalendarDate`, `CENTRAL_TIME_ZONE`)
- Existing do-not-contact and employment status fields

No new persistence layer for queue items. Completing work updates the authoritative source record through existing forms.

---

## 3. Implemented functionality

- Daily BD overview metrics (overdue, due today, upcoming, unscheduled, awaiting, waiting-on-us, interest gaps, suggestions, completed tasks, outreach logged)
- Queue sections: Focus / Overdue / Today / Upcoming / Unscheduled / Awaiting them / Suggestions / Completed
- Filters: search, commercial lane, brand, campaign, organization type, league, market, upcoming range (7/30), activity period
- Persisted vs suggestion labeling
- DNC conflict surfacing on commitments; no outbound suggestions for DNC or former employees
- Deduplication of matching GrowthAction titles against relationship commitments
- Deterministic derived priority with explainable reasons; owner `GrowthAction.operatorPriority` wins when present
- Links into contact / organization / campaign / relationship workflows
- Activity cadence panel (evidence-based operational counts)
- Operate nav item + Today entry CTA
- Validation script + unit tests

---

## 4. Additive schema changes

**None.** Existing fields support commitments, follow-ups, activities, interests, and GrowthActions.

---

## 5. Routes and navigation

| Item | Value |
|---|---|
| Route | `/command-center/business-development` |
| Nav | Operate → **Business Development** |
| Today entry | “Open Business Development queue →” |
| Scaffold exclusion | `business-development` key added |

---

## 6–13. Screenshots and workflow evidence

Evidence: [`docs/audits/release/evidence/crm-phase-d-2026-12-15/`](evidence/crm-phase-d-2026-12-15/)

| File | Content |
|---|---|
| `phase-d-daily-overview-desktop.png` | Daily dashboard + focus queue (LOCAL) |
| `phase-d-overdue-due-today.png` | Overdue commitment section |
| `phase-d-upcoming-unscheduled.png` | Upcoming / meeting preparation |
| `phase-d-awaiting-suggestion.png` | Informational awaiting-them suggestion (not auto-overdue) |
| `phase-d-voteyourcast-entertainment.png` | Entertainment & Media / MEDIA filter (VoteYourCast path) |
| `phase-d-follow-up-contact-workflow.png` | Contact workspace: history, LinkedIn, log communication, reschedule |
| `phase-d-today-entry.png` | Today preserved with BD entry CTA |
| `phase-d-mobile-390.png` | Mobile 390px layout |

**Workflow A (fan engagement):** Open BD → overdue/today commitments → Open contact → manual outreach outside CC → Log communication / reschedule on source relationship → queue updates from source record.

**Workflow B (ExactStat operator):** Fixture org type PARTNER without league; overdue ExactStat follow-up and demo prep appear under operator-style commitments.

**Workflow C (VoteYourCast):** Entertainment & Media lane + MEDIA type surfaces studio intro + unscheduled research; deferred publishing status is irrelevant.

**Workflow D (alternative personnel):** Unscheduled “Identify entertainment decision-maker” remains a commitment/suggestion path into the organization — no auto-send.

**Workflow E (completion):** Validation marks GrowthAction DONE → appears under Completed; matching title GrowthAction suppressed when relationship commitment exists.

---

## 14. Priority calculation rules

Owner-defined `GrowthAction.operatorPriority` (lower number = higher) overrides derived rank for sort order only — persisted values are never rewritten by the queue.

Derived ranks (higher = more urgent):

1. Overdue explicit commitments (100)
2. Confirmed meeting / prep (90)
3. Waiting on us (80)
4. Interested / engaged due follow-ups (70)
5. Campaign-associated due (60)
6. Introduction / connected outreach (50)
7. General relationship (40)
8. Research / derived suggestions (20)

Each item displays `priorityReason`. Ties break by due date, then title.

---

## 15. Queue deduplication rules

Stable source id: `{KIND}:{id}`.

Precedence:

1. `RELATIONSHIP_COMMITMENT` / `MEETING` for a relationship
2. `GROWTH_ACTION` kept unless same relationship **and** normalized title match
3. `SUGGESTION` suppressed when a commitment already exists for that relationship
4. Unlinked GrowthActions kept

Unsafe merges are refused when titles differ.

---

## 16. Date and timezone handling

- Timezone: **America/Chicago** (`CENTRAL_TIME_ZONE`)
- Overdue: `dueAt < startOfCentralDay(now)`
- Today: Central calendar day of `now` (later-today is **not** overdue)
- Upcoming: after today through +7 or +30 Central days
- Unscheduled: null due date (never “due today”)
- Date-only values normalized via `normalizeCalendarDate` to Central midnight of that calendar day
- DST handled by existing Central wall-time helpers

---

## 17. Campaign attribution rules

Unchanged from Phase C:

- Membership ≠ execution
- Attributed activity requires `RelationshipActivity.campaignId`
- Product interest remains brand-scoped
- BD campaign filter scopes relationship membership / GrowthAction campaign links for queue display only
- No automatic Scorecard measurements

---

## 18. Task completion and rescheduling behavior

| Action | Behavior |
|---|---|
| Mark GrowthAction done | Update GrowthAction status/completedAt via existing growth workflows |
| Complete relationship follow-up | Clear/reschedule `nextAction` / `nextFollowUpAt` and/or log activity on contact/relationship |
| Log communication | Owner-confirmed only; opening LinkedIn/email is not completion |
| Convert suggestion | Owner must create nextAction / GrowthAction explicitly |
| Deduped GrowthAction | Not shown separately; completing relationship commitment is authoritative |

---

## 19. Metric definitions

| Metric | Definition |
|---|---|
| Overdue commitments | Persisted commitments with due before Central today |
| Due today | Persisted commitments due on Central today |
| Upcoming | Persisted with due in selected upcoming window |
| Unscheduled | Persisted next actions without due date |
| Awaiting responses | Informational suggestions: outbound intro evidence, no commitment, waiting on them |
| Waiting on us | Commitments classified waiting_on_us |
| Interest without next action | Interested stage/interest without nextAction (suggestions) |
| Suggestions shown | Capped derived suggestions (limit 25) |
| Tasks completed (period) | GrowthAction DONE with completedAt in period |
| Outreach logged (period) | OUTBOUND RelationshipActivity in period |
| Activity panel | Period-global operational counts (not limited by queue search filters); **not** Scorecard KPIs |

---

## 20. Local test results

- Vitest: `lib/crm/bd-queue-rules.test.ts` — **8/8 passed**
- `npx tsc --noEmit`: clean
- `npm run crm-phase-d:validate-local` → **ok: true**

Evidence: [`evidence/crm-phase-d-2026-12-15/local-validation.txt`](evidence/crm-phase-d-2026-12-15/local-validation.txt)

Covered: overdue / today / upcoming / unscheduled / awaiting / dedupe / suggestion vs commitment / non-sports MEDIA / DNC conflict / completion updates queue / 9 brands / 6 lanes / later-today not overdue.

---

## 21. Isolated Neon validation results

| Field | Value |
|---|---|
| Branch | `phase-c-outreach-matrix-2026-12-15` (reused; Phase D needs no migration) |
| Endpoint | `ep-morning-king-awyrm2pp` (non-Production) |
| Assert | `assert-rehearsal-neon-db.ts` → ok, productionRefused |
| Validation | **ok: true** |

Evidence: [`branch-identity.json`](evidence/crm-phase-d-2026-12-15/branch-identity.json), [`rehearsal-validation.txt`](evidence/crm-phase-d-2026-12-15/rehearsal-validation.txt).

Production host `ep-snowy-star-awqzs6ol` hard-refused. No Production writes. Fixtures cleaned in `finally`.

---

## 22. Performance findings

- Relationship query capped at 2000 with last activity `take: 1` (not full timelines)
- GrowthActions capped at 500 open; completed period take 100
- Suggestions capped at 25
- Summary totals computed from full candidate sets (not page-limited)
- Acceptable for current ~200 org / light CRM load
- Temporary limitation: filter + derivation in application memory after bulk fetch; revisit if CRM scales to high thousands of open relationships

---

## 23. Desktop and mobile usability

- Desktop: dense filter grid + commitment cards with workflow links
- Mobile 390px: stacked metrics and queue cards remain usable
- Empty states when no commitments in section
- LOCAL / PRIVATE indicators preserved

---

## 24. Existing functionality preservation

- Today workspace unchanged except BD entry CTA
- Outreach Matrix route and Phase C logic untouched
- Organization / contact / relationship workflows reused, not replaced
- Publishing and AI gates unchanged
- Environment indicators and DB safety scripts unchanged
- No Production deploy; no local→Production sync

---

## 25. Remaining limitations

1. **No external calendar integration** (explicit non-goal).
2. **Meetings** surface via `MEETING_SCHEDULED` / meeting activities / dated nextFollowUp — not a separate calendar model.
3. **Daily operating targets** (e.g. “5 intros/day”) are **not** cleanly represented by existing CampaignTarget / Scorecard measurement types without either misuse or a small future additive model. Documented gap — do not auto-create numeric targets in Phase D.
4. **Activity panel** is period-global (not scoped by queue search/lane filters).
5. **Suggestion coverage** intentionally limited; research spam for untouched sports orgs is suppressed via filters + cap.
6. **Convert suggestion → task** is owner-driven via existing contact/relationship forms (no one-click convert API in Phase D).
7. Contact with multiple relationships shows one relationship editor context (existing contact UX).

---

## 26. Production release-readiness assessment

| Gate | Result |
|---|---|
| Implementation complete locally | Yes |
| Unit + local validation | Pass |
| Isolated Neon validation | Pass |
| Schema migration required | No |
| Production data mutation in Phase D work | None |
| Screenshots / report | Yes |
| Owner Production GO | **Not requested — NO-GO until explicit approval** |

**GO** — completed under owner authorization. Details in [`crm-phase-d-production-cutover-report.md`](crm-phase-d-production-cutover-report.md). No Prisma migration was required or applied.

---

## 27. Recommended next implementation step

1. Owner review of this Phase D report and LOCAL screenshots.
2. Optional polish: one-click “approve suggestion as nextAction”, filter-scoped activity counts, richer meeting prep materials.
3. On explicit GO: PR + Production deploy (no migration); preserve fresh Production commercial records.
4. Phase E (AI-assisted BD) remains blocked until separately authorized.

---

## Explicit non-goals (honored)

No Phase E AI, no auto LinkedIn/email/social send, no scraping, no calendar sync, no automatic Scorecard measurements, no parallel task CRM, no Production migration/deploy without owner GO.

---

## Key files

- [`lib/crm/bd-queue-rules.ts`](../../../lib/crm/bd-queue-rules.ts)
- [`lib/crm/bd-queue-filters.ts`](../../../lib/crm/bd-queue-filters.ts)
- [`lib/crm/bd-queue.ts`](../../../lib/crm/bd-queue.ts)
- [`app/command-center/business-development/page.tsx`](../../../app/command-center/business-development/page.tsx)
- [`scripts/validate-crm-phase-d.ts`](../../../scripts/validate-crm-phase-d.ts)
- [`scripts/seed-crm-phase-d-screenshots.ts`](../../../scripts/seed-crm-phase-d-screenshots.ts) (local screenshots only)
