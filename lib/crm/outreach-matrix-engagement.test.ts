import { describe, expect, it } from "vitest";
import {
  connectionCoverageLevels,
  coveragePercent,
  deriveOrgEngagement,
  deriveOrgGaps,
  derivePathEngagement,
  orgEngagementRank,
  type PathEvidenceInput,
} from "./outreach-matrix-engagement";
import { buildOutreachMatrixSummary } from "./outreach-matrix-metrics";

function path(overrides: Partial<PathEvidenceInput> = {}): PathEvidenceInput {
  return {
    stage: "IDENTIFIED",
    doNotContact: false,
    employmentStatus: "CURRENT",
    lastDirection: null,
    hasAnyActivity: false,
    hasMeetingActivity: false,
    hasIntroductionActivity: false,
    productInterestStatuses: [],
    hasOwnerNextAction: false,
    nextFollowUpAt: null,
    ...overrides,
  };
}

describe("CONNECTION_REQUESTED vs CONNECTED", () => {
  it("does not classify connection requested as connected", () => {
    const requested = derivePathEngagement(path({ stage: "CONNECTION_REQUESTED" }));
    const connected = derivePathEngagement(path({ stage: "CONNECTED" }));
    expect(requested.level).toBe("CONNECTION_REQUESTED");
    expect(connected.level).toBe("CONNECTED");
    expect(connectionCoverageLevels.has("CONNECTION_REQUESTED")).toBe(false);
    expect(connectionCoverageLevels.has("CONNECTED")).toBe(true);
  });

  it("connection coverage summary excludes request-only orgs", () => {
    const requestOnly = deriveOrgEngagement({
      personnelCount: 1,
      paths: [path({ stage: "CONNECTION_REQUESTED" })],
    });
    const established = deriveOrgEngagement({
      personnelCount: 1,
      paths: [path({ stage: "CONNECTED" })],
    });

    const summary = buildOutreachMatrixSummary([
      {
        id: "1",
        engagement: requestOnly,
        hasPersonnel: true,
        connectionRequestedOnly: true,
        hasAttributedCampaignActivity: false,
        isCampaignMember: false,
        productsIntroduced: [],
        productsInterested: [],
        openCommercialDiscussion: false,
        securedPartnership: false,
        overdueFollowUps: 0,
      },
      {
        id: "2",
        engagement: established,
        hasPersonnel: true,
        connectionRequestedOnly: false,
        hasAttributedCampaignActivity: false,
        isCampaignMember: false,
        productsIntroduced: [],
        productsInterested: [],
        openCommercialDiscussion: false,
        securedPartnership: false,
        overdueFollowUps: 0,
      },
    ]);

    expect(summary.withConnectionRequested).toBe(1);
    expect(summary.withEstablishedConnection).toBe(1);
    expect(summary.populationSize).toBe(2);
  });
});

describe("current vs peak engagement", () => {
  it("keeps peak from exhausted path without inflating current", () => {
    const result = deriveOrgEngagement({
      personnelCount: 2,
      paths: [
        path({ stage: "INTERESTED", doNotContact: true }),
        path({ stage: "IDENTIFIED" }),
      ],
    });
    expect(result.peakEngagement).toBe("INTERESTED");
    expect(result.currentEngagement).toBe("PERSONNEL_IDENTIFIED");
    expect(result.peakHistoryLimited).toBe(true);
  });

  it("does not mark org exhausted from a single unsuccessful path", () => {
    const result = deriveOrgEngagement({
      personnelCount: 2,
      paths: [
        path({ stage: "UNRESPONSIVE" }),
        path({ stage: "CONNECTED" }),
      ],
    });
    expect(result.commerciallyExhausted).toBe(false);
    expect(result.currentEngagement).toBe("CONNECTED");
  });

  it("excludes former employees from current actionable engagement", () => {
    const result = deriveOrgEngagement({
      personnelCount: 1,
      paths: [path({ stage: "MEETING_SCHEDULED", employmentStatus: "FORMER" })],
    });
    expect(result.peakEngagement).toBe("MEETING_SCHEDULED");
    expect(result.currentEngagement).toBe("PERSONNEL_IDENTIFIED");
  });
});

describe("commercial indicators", () => {
  it("does not treat PARTNER as open commercial discussion", () => {
    const result = deriveOrgEngagement({
      personnelCount: 1,
      paths: [path({ stage: "PARTNER" })],
    });
    expect(result.hasSecuredPartnership).toBe(true);
    expect(result.hasOpenCommercialDiscussion).toBe(false);
    expect(result.currentEngagement).toBe("PARTNERSHIP");
  });

  it("treats expressed interest as open commercial discussion, not partnership", () => {
    const result = deriveOrgEngagement({
      personnelCount: 1,
      paths: [path({ stage: "INTRODUCED", productInterestStatuses: ["INTERESTED"] })],
    });
    expect(result.hasOpenCommercialDiscussion).toBe(true);
    expect(result.hasSecuredPartnership).toBe(false);
    expect(orgEngagementRank[result.currentEngagement]).toBeGreaterThanOrEqual(orgEngagementRank.INTERESTED);
  });
});

describe("awaiting response", () => {
  it("marks introduced outbound without inbound as awaiting", () => {
    const result = derivePathEngagement(
      path({
        stage: "INTRODUCED",
        hasAnyActivity: true,
        lastDirection: "OUTBOUND",
        hasIntroductionActivity: true,
      }),
    );
    expect(result.awaitingResponse).toBe(true);
    expect(result.level).toBe("AWAITING_RESPONSE");
  });

  it("clears awaiting when inbound received", () => {
    const result = derivePathEngagement(
      path({
        stage: "INTRODUCED",
        hasAnyActivity: true,
        lastDirection: "INBOUND",
      }),
    );
    expect(result.awaitingResponse).toBe(false);
    expect(result.level).toBe("ENGAGED");
  });
});

describe("gaps and metrics", () => {
  it("prioritizes owner actions separately from inferred gaps", () => {
    const engagement = deriveOrgEngagement({
      personnelCount: 1,
      paths: [path({ stage: "INTERESTED" })],
    });
    const gaps = deriveOrgGaps({
      engagement,
      departmentsCovered: ["Marketing"],
      relevantDepartments: ["Fan Engagement", "Marketing"],
      ownerNextActions: ["Send ExactStat one-pager"],
      overdueFollowUpCount: 0,
      upcomingFollowUpCount: 0,
    });
    expect(gaps.ownerActions).toEqual(["Send ExactStat one-pager"]);
    expect(gaps.suggestions.every((row) => row.inferred)).toBe(true);
  });

  it("returns null coverage percent for zero denominator", () => {
    expect(coveragePercent(5, 0)).toBeNull();
    expect(coveragePercent(1, 4)).toBe(25);
  });

  it("summary metrics use full population not a page subset", () => {
    const rows = Array.from({ length: 3 }, (_, index) => {
      const engagement = deriveOrgEngagement({
        personnelCount: index === 0 ? 0 : 1,
        paths: index === 0 ? [] : [path({ stage: "CONNECTED" })],
      });
      return {
        id: String(index),
        engagement,
        hasPersonnel: index > 0,
        connectionRequestedOnly: false,
        hasAttributedCampaignActivity: false,
        isCampaignMember: false,
        productsIntroduced: [],
        productsInterested: [],
        openCommercialDiscussion: false,
        securedPartnership: false,
        overdueFollowUps: 0,
      };
    });
    const summary = buildOutreachMatrixSummary(rows);
    expect(summary.populationSize).toBe(3);
    expect(summary.withEstablishedConnection).toBe(2);
    expect(summary.untouched).toBe(1);
  });
});
