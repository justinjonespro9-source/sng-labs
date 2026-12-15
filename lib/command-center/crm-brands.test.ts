import { describe, expect, it } from "vitest";
import {
  canonicalPortfolioBrandKeys,
  crmBrandSelectorWhere,
  EXPECTED_PORTFOLIO_BRAND_COUNT,
} from "./crm-brands";

describe("crm portfolio brands", () => {
  it("exposes exactly the nine SNG portfolio keys from the canonical registry", () => {
    expect(canonicalPortfolioBrandKeys).toHaveLength(EXPECTED_PORTFOLIO_BRAND_COUNT);
    expect(canonicalPortfolioBrandKeys).toEqual(
      expect.arrayContaining([
        "sng-labs",
        "stadium-slop",
        "exactstat",
        "eyez-on-the-prize",
        "fantasytrack",
        "handicap-hero",
        "rank-eye-q",
        "team-m8tes",
        "vote-your-cast",
      ]),
    );
    expect(canonicalPortfolioBrandKeys).not.toContain("acceptance-local");
  });

  it("builds a CRM selector where clause without active:true", () => {
    expect(crmBrandSelectorWhere).toEqual({
      key: { in: expect.arrayContaining(["exactstat", "vote-your-cast"]) },
    });
    expect(crmBrandSelectorWhere).not.toHaveProperty("active");
  });
});
