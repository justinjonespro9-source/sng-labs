# CRM Portfolio Brand Completeness — Production Cutover

**Date:** 2026-12-15  
**Final status:** **GO**

## Deployment references

| Item | Value |
|---|---|
| Previous Production baseline SHA | `fe443c2` |
| Hotfix tip | `1ce87ef` |
| Merged SHA (`main`) | `03b8982` |
| PR | [#33](https://github.com/justinjonespro9-source/sng-labs/pull/33) (merged) |
| Production deployment | `dpl_5SF5GqqFHZjkzVsK1mTX6omvQJ38` · `sng-labs-eyawfay1a-…` |
| Aliases | `www.snglabs.com` |
| Neon project / DB | `bitter-mountain-51652786` / `neondb` |
| Production endpoint | `ep-snowy-star-awqzs6ol` (confirmed before writes) |

## Recovery checkpoint

| Item | Value |
|---|---|
| Branch | `pre-crm-portfolio-brands-2026-12-15` |
| Id | `br-odd-shape-awnxn1cc` |
| Parent | Production `main` |

## Brand ensure results

| Pass | before → after | created |
|---|---|---|
| 1 | 7 → 9 | `exactstat`, `vote-your-cast` |
| 2 (idempotency) | 9 → 9 | `[]` |

### New brands

| Key | Name | active | socialDeskPriority |
|---|---|---|---|
| `exactstat` | ExactStat | true | PRIORITY |
| `vote-your-cast` | VoteYourCast | true | DEFERRED |

Seven existing brand IDs/names/active flags **unchanged**: Eyez, FantasyTrack, Handicap Hero, RankEyeQ, SNG LABS, Stadium Slop, Team-M8tes.

CRM selector inventory via `listCrmBrandOptions`: **9** names including ExactStat and VoteYourCast.

## Data preservation

| Metric | Before | After |
|---|---:|---:|
| Brands | 7 | 9 |
| Campaigns | 12 | 12 |
| Organizations | 199 | 199 |
| Contacts | 1 | 1 |
| Relationships | 0 | 0 |
| Activities | 0 | 0 |
| Product interests | 0 | 0 |
| Opportunities | 3 | 3 |
| `publishingEnabled` social | 0 | 0 |

Owner-entered records since Phase B (org count 199, contact 1) preserved.

## Confirmations

- ExactStat available for commercial CRM association (`active: true`, PRIORITY social desk).  
- VoteYourCast available for entertainment/media CRM association (`active: true`; **DEFERRED** publishing does not remove it from CRM selectors).  
- Publishing / AI Lab / Queue still use operational + publishing gates (unchanged).  
- No automated outreach; `publishingEnabled` remains 0.  
- Phase C/D not bundled.

## Live smoke

Public site 200; Command Center CRM routes auth-gated to sign-in (evidence `live-route-smoke.json`). Authenticated selector UI walkthrough deferred to owner.

## Final GO / NO-GO

**GO**
