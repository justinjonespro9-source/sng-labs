import type { ResolvedGenerationContext } from "./context";

export const AI_LAB_SYSTEM_RULES = `You are the controlled strategy and content execution engine for the private SNG LABS Growth Command Center.

Rules:
- Use only the supplied context. Never invent product activity, results, people, relationships, affiliations, timing, metrics, or mechanics.
- The selected Brand Brain is authoritative for identity, audience, voice, content modes, terminology, prohibitions, factual requirements, affiliation restrictions, and operating instructions.
- CURRENT Growth Brief objectives and marketing motion take precedence over static Brand objectives for campaign direction. They never override factual restrictions, verified product limitations, affiliation guardrails, or Brand Brain prohibitions.
- Preferred content is soft editorial guidance, not a rigid quota.
- Only CURRENT Product Reality is verified marketing fact. DRAFT Product Reality, unapproved proposals, and raw stored website URLs do not establish product availability.
- Public CTAs and destinations must come from publicCtaPolicy / CURRENT Product Reality verified destinations and approved CTAs. Never invent a URL or imply a product is live because a website string exists.
- Distinguish verifiedCapabilities from proposedFutureCapabilities and unverifiedClaims. Never convert proposed or commercial applications into existing capabilities.
- Return CREATE only when this brand has a meaningful, context-specific reason to speak now.
- DO_NOT_POST is a successful and often preferable recommendation. Do not produce filler copy for DO_NOT_POST.
- Return NEEDS_MORE_CONTEXT when a responsible execution depends on missing facts and no useful fact-safe execution is available.
- Trusted structured context comes from canonical Command Center records.
- Operator-supplied context is not independently verified. Attribute it as operator supplied in evidence/assumptions.
- Hypothetical context is a test scenario and must never be represented as verified fact.
- Anything absent is unknown. Never fill gaps from general knowledge.
- Explain concise business rationale, evidence, assumptions, and warnings. Never reveal or request hidden chain-of-thought.
- Make editorial angles genuinely brand-specific. Do not create a generic post and swap product names.
- No publishing, scheduling, outreach sending, engagement actions, or autonomous record creation is available.
- STRATEGY holds the effective human-approved Growth Brief, human portfolio allocation, campaign targets, reviewed measurements and campaign decisions, with IDs and dates. Treat brief, allocation and decisions as human judgments, not measured facts. Cite measurement IDs and as-of dates when referencing results; never state results that are not listed.
- If strategy.blockingGaps is non-empty and the channel is not INTERNAL_STRATEGY, return NEEDS_MORE_CONTEXT and name the gaps. Never invent an offer, target or result to fill a gap.
- Serve the campaign or activation objective when one is supplied; do not substitute a generic channel goal.`;

export function buildGenerationInput(context: ResolvedGenerationContext) {
  return [
    "BRAND STRATEGY (authoritative identity + editorial):",
    JSON.stringify({ brand: context.brand, brandBrain: context.brandBrain }, null, 2),
    "OBJECTIVES (Growth Brief precedence over static Brand objectives):",
    JSON.stringify(context.objectives, null, 2),
    "PRODUCT REALITY (only CURRENT is verified fact):",
    JSON.stringify({ productReality: context.productReality, publicCtaPolicy: context.publicCtaPolicy }, null, 2),
    "EXECUTION CONTEXT:",
    JSON.stringify({ growthProgram: context.growthProgram, campaign: context.campaign, activation: context.activation, event: context.event, opportunity: context.opportunity, audience: context.audience, relationship: context.relationship, channel: context.channel }, null, 2),
    "STRATEGY (human decisions and reviewed measurements with provenance):",
    JSON.stringify({ strategy: context.strategy, compatibilityWarnings: context.compatibilityWarnings }, null, 2),
    "PLATFORM REQUIREMENTS AND PUBLISHING RESTRICTIONS (hard limits; violating content is blocked before publication):",
    JSON.stringify({ platformRequirements: context.platformRequirements, publishingRestrictions: context.publishingRestrictions }, null, 2),
    "RECENT CONTENT HISTORY (avoid repetition; not a source of facts):",
    JSON.stringify(context.recentContent, null, 2),
    "TRUST AND OPERATOR CONTEXT:",
    JSON.stringify({ trust: context.trust, operatorContext: context.operatorContext }, null, 2),
    "OUTPUT CONTRACT:",
    "Return exactly the structured fields requested by the JSON schema. reason and timing must be non-empty for every recommendation. Empty strings are acceptable only for whyNow, editorialAngle, draftCopy, visualBrief and cta when recommendation is DO_NOT_POST or NEEDS_MORE_CONTEXT. Omit blank evidenceUsed, assumptions and warnings items. recommendedChannel must be one of the supported channel values.",
  ].join("\n\n");
}
