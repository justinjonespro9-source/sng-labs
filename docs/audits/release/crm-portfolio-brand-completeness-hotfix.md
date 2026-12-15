# CRM Portfolio Completeness Hotfix — Proposed Production Release

**Date:** 2026-12-15  
**Branch:** `hotfix/crm-portfolio-brand-completeness`  
**Status:** **Awaiting owner Production authorization** (code + local validation complete; Production ensure not applied)

## Root cause

Production `Brand` table contains **7** of **9** canonical portfolio brands. **ExactStat** (`exactstat`) and **VoteYourCast** (`vote-your-cast`) rows were never created on Production (local seed/onboarding created them elsewhere).

CRM org / LinkedIn / product-interest selectors query `prisma.brand.findMany({ where: { active: true } })`. With the missing rows, ExactStat and VoteYourCast cannot appear — this is a **missing Brand registry data** issue, not a FanDuel-specific filter. Campaign forms used the same `active: true` query, so they would also omit those brands on Production until the Brand rows exist.

Secondary improvement: general-purpose CRM selectors now key off `brandDefinitions` (canonical registry) and **do not** require `Brand.active`, so deferred / pre-launch products remain associable. Publishing and AI Lab continue to use intentional `active` + `operationalBrandWhere` / Social Desk priority gates.

## Fix

| Piece | Detail |
|---|---|
| `lib/command-center/crm-brands.ts` | `canonicalPortfolioBrandKeys`, `crmBrandSelectorWhere`, `listCrmBrandOptions`, `ensureCanonicalPortfolioBrands` (create-missing only) |
| Selector wiring | Organizations, Contacts, Relationships, Campaigns/Activations, Scorecards, Growth, Opportunities filters, Markets, Brand Brain list |
| Scripts | `scripts/ensure-canonical-portfolio-brands.ts`, `scripts/validate-crm-portfolio-brands.ts` |
| Preserved gates | AI Lab / Content Queue / Social Desk still use operational + publishing eligibility |

VoteYourCast is created with `socialDeskPriority: DEFERRED` so Social Desk continues to treat it as deferred for default AI/publishing — CRM association remains available.

## Local validation

- `vitest` `crm-brands.test.ts` — pass  
- Ensure on local — 9/9 present, nothing overwritten  
- Validate — ExactStat + VoteYourCast associable to org relevantBrands (connect/disconnect smoke)  
- `npm run build` — pass  
- Existing orgs/relationships preserved (probe counts unchanged)

## Production release plan (requires GO)

1. Merge hotfix PR to `main`.  
2. Deploy app (selectors use canonical portfolio query).  
3. Run **once** against Production unpooled URL:

```bash
CRM_BRAND_ENV_FILE=.env.production.check ALLOW_PRODUCTION_BRAND_ENSURE=yes \
  npx tsx scripts/ensure-canonical-portfolio-brands.ts
```

4. Confirm output: `created: ["exactstat","vote-your-cast"]`, `portfolioCount: 9`.  
5. Owner UI: Organizations → Add organization / Fast LinkedIn → ExactStat + VoteYourCast checkboxes visible; associate FanDuel with ExactStat.  
6. No artificial CRM org/relationship records created by release agent.

## Explicitly out of scope

Phase C / Phase D · automated messaging · LinkedIn scraping · Brand Brain full ExactStat/VoteYourCast content transfer beyond Brand shell create.
