import {
  connectionCoverageLevels,
  coveragePercent,
  engagementMeetsMinimum,
  openCommercialDiscussionLevels,
  type OrgEngagementLevel,
  type OrgEngagementResult,
} from "./outreach-matrix-engagement";

/**
 * Metric definitions for Phase C Organization Outreach Matrix.
 *
 * Summary metrics always reflect the complete selected organization population
 * (after all applied filters, including engagement filters), not the current page.
 *
 * Coverage percentages use that same population as denominator unless a structural
 * denominator override is supplied (e.g. active-team league foundation count).
 */

export type OutreachMatrixOrgMetricSource = {
  id: string;
  engagement: OrgEngagementResult;
  hasPersonnel: boolean;
  connectionRequestedOnly: boolean;
  hasAttributedCampaignActivity: boolean;
  isCampaignMember: boolean;
  productsIntroduced: string[];
  productsInterested: string[];
  openCommercialDiscussion: boolean;
  securedPartnership: boolean;
  overdueFollowUps: number;
};

export type OutreachMatrixSummary = {
  /** Organizations in the selected population after all filters. */
  populationSize: number;
  withPersonnel: number;
  withConnectionRequested: number;
  withEstablishedConnection: number;
  introduced: number;
  responded: number;
  expressedInterest: number;
  meetingScheduled: number;
  demonstrationCompleted: number;
  pilotDiscussion: number;
  openCommercialDiscussion: number;
  securedPartnership: number;
  overdueFollowUps: number;
  untouched: number;
  campaignMembers: number;
  withAttributedCampaignActivity: number;
  percents: {
    personnel: number | null;
    connection: number | null;
    introduced: number | null;
    responseRate: number | null;
    interestRate: number | null;
    meetingConversion: number | null;
  };
};

function hasLevel(engagement: OrgEngagementResult, minimum: OrgEngagementLevel, useCurrent = true) {
  const level = useCurrent ? engagement.currentEngagement : engagement.peakEngagement;
  return engagementMeetsMinimum(level, minimum);
}

export function buildOutreachMatrixSummary(orgs: OutreachMatrixOrgMetricSource[]): OutreachMatrixSummary {
  const populationSize = orgs.length;
  let withPersonnel = 0;
  let withConnectionRequested = 0;
  let withEstablishedConnection = 0;
  let introduced = 0;
  let responded = 0;
  let expressedInterest = 0;
  let meetingScheduled = 0;
  let demonstrationCompleted = 0;
  let pilotDiscussion = 0;
  let openCommercialDiscussion = 0;
  let securedPartnership = 0;
  let overdueFollowUps = 0;
  let untouched = 0;
  let campaignMembers = 0;
  let withAttributedCampaignActivity = 0;

  for (const org of orgs) {
    if (org.hasPersonnel) withPersonnel += 1;
    if (org.engagement.currentEngagement === "UNTOUCHED" && !org.hasPersonnel) untouched += 1;
    if (org.engagement.pathCounts.connectionRequested > 0) withConnectionRequested += 1;
    if (
      connectionCoverageLevels.has(org.engagement.currentEngagement) ||
      connectionCoverageLevels.has(org.engagement.peakEngagement) ||
      org.engagement.pathCounts.connectedOrStronger > 0
    ) {
      withEstablishedConnection += 1;
    }
    if (hasLevel(org.engagement, "INTRODUCED", false) || org.engagement.pathCounts.introduced > 0) introduced += 1;
    if (hasLevel(org.engagement, "ENGAGED", false) || org.engagement.pathCounts.engaged > 0) responded += 1;
    if (hasLevel(org.engagement, "INTERESTED", false) || org.engagement.pathCounts.interested > 0) {
      expressedInterest += 1;
    }
    if (hasLevel(org.engagement, "MEETING_SCHEDULED", false) || org.engagement.pathCounts.meetingScheduled > 0) {
      meetingScheduled += 1;
    }
    if (
      hasLevel(org.engagement, "DEMONSTRATION_COMPLETED", false) ||
      org.engagement.pathCounts.demonstrationCompleted > 0
    ) {
      demonstrationCompleted += 1;
    }
    if (hasLevel(org.engagement, "PILOT_DISCUSSION", false) || org.engagement.pathCounts.pilotDiscussion > 0) {
      pilotDiscussion += 1;
    }
    if (org.openCommercialDiscussion || org.engagement.hasOpenCommercialDiscussion) openCommercialDiscussion += 1;
    if (org.securedPartnership || org.engagement.hasSecuredPartnership) securedPartnership += 1;
    if (org.overdueFollowUps > 0) overdueFollowUps += 1;
    if (org.isCampaignMember) campaignMembers += 1;
    if (org.hasAttributedCampaignActivity) withAttributedCampaignActivity += 1;
  }

  return {
    populationSize,
    withPersonnel,
    withConnectionRequested,
    withEstablishedConnection,
    introduced,
    responded,
    expressedInterest,
    meetingScheduled,
    demonstrationCompleted,
    pilotDiscussion,
    openCommercialDiscussion,
    securedPartnership,
    overdueFollowUps,
    untouched,
    campaignMembers,
    withAttributedCampaignActivity,
    percents: {
      personnel: coveragePercent(withPersonnel, populationSize),
      connection: coveragePercent(withEstablishedConnection, populationSize),
      introduced: coveragePercent(introduced, populationSize),
      /** Response rate among introduced orgs only. */
      responseRate: coveragePercent(responded, introduced),
      interestRate: coveragePercent(expressedInterest, introduced),
      meetingConversion: coveragePercent(meetingScheduled, introduced),
    },
  };
}

export type ProductInterestRollup = {
  brandId: string;
  brandKey: string;
  brandName: string;
  orgsIntroduced: number;
  orgsInterested: number;
  contactsInterested: number;
  demonstrationRequests: number;
  pilotDiscussions: number;
  /** Brand-level interest is never campaign-attributed in Phase C. */
  campaignAttributed: false;
};

export function emptyProductInterestRollup(
  brand: { id: string; key: string; name: string },
): ProductInterestRollup {
  return {
    brandId: brand.id,
    brandKey: brand.key,
    brandName: brand.name,
    orgsIntroduced: 0,
    orgsInterested: 0,
    contactsInterested: 0,
    demonstrationRequests: 0,
    pilotDiscussions: 0,
    campaignAttributed: false,
  };
}

export function isOpenCommercialDiscussionLevel(level: OrgEngagementLevel) {
  return openCommercialDiscussionLevels.has(level);
}
