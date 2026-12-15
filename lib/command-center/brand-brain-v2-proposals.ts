export type BrandBrainProposalField = {
  fieldKey: string;
  label: string;
  existingValue: string;
  proposedValue: string;
  reason: string;
  verificationDependency: string;
  suggestedDecision: "KEEP" | "UPDATE" | "REMOVE" | "UNKNOWN";
};

const priorityBrandKeys = ["sng-labs", "exactstat", "rank-eye-q", "handicap-hero", "team-m8tes", "stadium-slop", "vote-your-cast"] as const;
export type PriorityBrandKey = (typeof priorityBrandKeys)[number];

export function isPriorityBrandKey(key: string): key is PriorityBrandKey {
  return (priorityBrandKeys as readonly string[]).includes(key);
}

/**
 * Phase 1C owner-review proposals. Loaded into BrandBrainFieldReview rows; never auto-applied to Brand.
 * `existingValue` is documentary only for mapped Brand columns — seed/apply paths capture canonical
 * typed Brand baselines via `baselineForBrandBrainProposal` / `captureBrandBrainFieldBaseline`.
 */
export const brandBrainV2Proposals: Record<PriorityBrandKey, BrandBrainProposalField[]> = {
  "sng-labs": [
    {
      fieldKey: "corporateHeadline",
      label: "Corporate headline",
      existingValue: "(not a stored field) Transforming Fans from Spectators into Participants as central thesis",
      proposedValue: "Building What Comes Next in Sports.",
      reason: "Owner-directed public headline; retain spectator→participant thesis underneath",
      verificationDependency: "Owner confirms headline for public use",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "corePromise",
      label: "Core promise",
      existingValue: "Transforming Fans from Spectators into Participants.",
      proposedValue: "Transforming Fans from Spectators into Participants.",
      reason: "Retain foundational thesis under new headline",
      verificationDependency: "None",
      suggestedDecision: "KEEP",
    },
    {
      fieldKey: "platformStrategy",
      label: "Primary networks",
      existingValue: "Inventory: X, LinkedIn",
      proposedValue: "Primary: LinkedIn and X",
      reason: "Explicit V2 channel priority for commercial/studio voice",
      verificationDependency: "Align with Social Desk inventory",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "narrationRule",
      label: "Product narration rule",
      existingValue: "Never automatically create SNG content because a product has an opportunity",
      proposedValue: "SNG LABS does not narrate routine product activity; posts need independent company/founder/industry/portfolio reason",
      reason: "Preserve non-negotiable V1 rule with clearer wording",
      verificationDependency: "None",
      suggestedDecision: "KEEP",
    },
  ],
  exactstat: [
    {
      fieldKey: "description",
      label: "Product description",
      existingValue: "Pick the exact number. An exact-stat sports prediction experience in development.",
      proposedValue:
        "Predict the exact number. ExactStat introduces a new way to experience sports predictions through exact statistical outcomes. Its public Demo $ platform showcases simulated market mechanics, flexible outcome selection, historical statistical fingerprints and finalized results across supported sports and statistics.",
      reason: "Final owner editorial: Demo $ exact-outcome identity without claiming unverified production selection features or real-money activity",
      verificationDependency: "CURRENT Product Reality limitations (paused Demo $ positions, limited fingerprints, simulation only)",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "purpose",
      label: "Purpose",
      existingValue:
        "Test whether predicting the exact number—an exact stat line rather than over/under or a ranking—creates a sharper, more satisfying form of sports prediction. ExactStat is in development; its job right now is to learn whether fans understand and enjoy the mechanic.",
      proposedValue:
        "Transform sports predictions beyond traditional binary outcomes, creating new opportunities for fan participation, personalized predictions, market innovation and commercial engagement.",
      reason: "Final owner editorial: concise purpose beyond binary outcomes while keeping commercial engagement as opportunity language",
      verificationDependency: "Product Reality safeguards; no invented participation or real-money claims",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "corePromise",
      label: "Core promise",
      existingValue: "Pick the exact number.",
      proposedValue: "Predict the exact number.",
      reason: "Verified product identity / owner wording",
      verificationDependency: "None",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "coreProposition",
      label: "Positioning",
      existingValue:
        "Most sports predictions ask which side or which player. ExactStat asks for the exact number: how many yards, points, strikeouts, or goals. Precision becomes the skill. The concept is still being validated through prototype tests, so every public statement must describe it as in development.",
      proposedValue:
        "Exact-outcome sports markets. Beyond Binary. Traditional sports predictions often ask you to choose a side. ExactStat introduces a more precise approach by making each exact statistical outcome meaningful. Predict a single number, select a range, or explore supported alternative selections. Precision, flexibility and confidence are central to the experience.",
      reason: "Final owner editorial: Beyond Binary positioning with precision/flexibility framing; alternative selections only where supported",
      verificationDependency: "CURRENT Product Reality PUBLIC_DEMO; do not claim unsupported production selection features",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "audience",
      label: "Primary audience",
      existingValue:
        "Sports fans who already make numeric predictions—fantasy players, pick'em participants, and stat-focused fans—who would enjoy proving how precisely they read a game.",
      proposedValue:
        "Stat-focused fans engaging recurring exact-number prediction challenges (primarily social discussion while Demo $ position placement is paused); sports operators, gaming technology companies, teams, and fan-engagement executives evaluating the ExactStat demonstration and commercial applications.",
      reason: "Consumer + commercial audiences with paused demo-product participation reflected",
      verificationDependency: "Align with Growth Brief DRAFT",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "jobsToBeDone",
      label: "Jobs to be done / participation loop",
      existingValue: "(not emphasized in V1 ExactStat Brain)",
      proposedValue:
        "Predict the exact number before the event; Watch the market/result context; Reveal the verified final; React to how close the prediction was; Return for the next identifiable prediction campaign. Separately: help operators understand exact-outcome market innovation without inventing integrations or claiming live Demo $ position placement while it is paused.",
      reason: "Retain Predict → Watch → Reveal → React → Return; note paused demo product submissions",
      verificationDependency: "Measure social predictions separately from Demo $ product submissions",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "secondaryAudiences",
      label: "Secondary audiences",
      existingValue: "Fantasy football players; Stat-focused sports fans; Sports trivia and prediction enthusiasts; Sports creators who discuss stat lines",
      proposedValue:
        "Stat-focused fans and fantasy/pick'em participants; sports creators who explain markets and results; potential free-to-play and team-loyalty program stakeholders (future possibilities only).",
      reason: "Retain fan/creator audiences; loyalty stakeholders remain future",
      verificationDependency: "No public team integrations verified",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "contentPillars",
      label: "Messaging pillars",
      existingValue: "The Exact Number; Precision as Skill; Concept in Development; What We Are Learning",
      proposedValue:
        "Predict the Exact Number; Beyond Binary; Demo $ Simulated Markets & Transparent Rules; Verified Results & Limited Fingerprints; Commercial & Loyalty Potential (future / proposed)",
      reason: "Retire concept-only pillar; fingerprints are limited/supported only, not universal",
      verificationDependency: "Fingerprints only for limited supported players/statistics",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "contentModes",
      label: "Content modes",
      existingValue: "Concept Explainer; Prototype Learning; Outreach; Do Not Post",
      proposedValue:
        "Prediction Challenge | Invite an exact-number social prediction before lock using trusted market context\nDeadline Reminder | Optional reminder before a verified deadline without manufactured urgency\nResult Reveal | Publish a verified final and invite reaction (how close were you?)\nSimulation Recap | Explain Demo Pool / The Pocket / calculated returns / 15% takeout using verified frozen-book context only\nCommercial Outreach | Invite operator evaluation via verified destinations / info@snglabs.com without inventing deals\nLoyalty Exploration | Discuss potential F2P/loyalty applications only as future possibilities\nDo Not Post | Recommend no public content when sources or verification are insufficient",
      reason: "Modes for social loop + commercial track; simulation mechanics now production-verified",
      verificationDependency: "Do not advertise placing new Demo $ positions or creating demo profiles while paused",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "communicationPatterns",
      label: "Communication patterns",
      existingValue:
        "Lead with a single concrete stat line and ask for the exact number; Label concept and prototype material as in development; Share prototype lessons only when trusted results exist; Explain judging only when mechanic is defined in trusted context",
      proposedValue:
        "Lead with one concrete exact outcome and invite a social prediction; Distinguish (1) informal social participation, (2) Demo $ product participation (currently paused), and (3) commercial operator/team participation (future); Always label Demo $ / simulation / not a sportsbook; Cite verified market records, finalized results, or limited supported fingerprints; Never invent participation counts, return visits, commercial interest, cash, prizes, loyalty rewards, login/signup, or real-money deployment",
      reason: "Three marketing participation levels from production verification",
      verificationDependency: "CURRENT Product Reality participation flag + limitations",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "objectives",
      label: "Objectives",
      existingValue: "Test whether fans understand the exact-number mechanic; Learn from prototype sessions; Prepare a validated concept before any public launch",
      proposedValue:
        "Establish measurable consumer interest in exact-number sports predictions (measure social predictions separately from Demo $ product submissions); Convert evidence of that interest into commercial opportunities; Educate with verified simulation results; Explore free-to-play, sponsorship, and team loyalty applications as future possibilities only",
      reason: "Primary objective retained; measurement separation required after pause of Demo $ positions",
      verificationDependency: "Goals ≠ measured performance until observed",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "terminology",
      label: "Approved terminology",
      existingValue: "(none stored)",
      proposedValue:
        "Preferred: exact outcome / exact number; Demo $; simulated liquidity / simulated pool; The Pocket; calculated demo return; simulated pari-mutuel (seeded liquidity + 15% takeout); finalized result; simulation demonstration; not a sportsbook. Avoid as facts: real-money wagering; customer winnings; cash/prizes/loyalty rewards; public login/signup; universal fingerprints across all players/sports/stats; open Season/Championship markets; Fan Challenge availability; live operator deployment.",
      reason: "Align terminology with production-verified mechanics and current limitations",
      verificationDependency: "Owner approval; Product Reality limitations",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "factualRequirements",
      label: "Factual requirements",
      existingValue:
        "Describe ExactStat as in development unless trusted context establishes otherwise; Use only verified destinations; Use prototype results only from reviewed measurements; Distinguish concept, prototype, and launched states",
      proposedValue:
        "Describe ExactStat as a Demo $ / simulated-liquidity demonstration, not a sportsbook; Use only CURRENT Product Reality destinations and CTAs; Cite reviewed market boards, finalized results, and limited supported fingerprints only when the specific player/stat is supported; Treat open/finalized market counts as dated verification evidence (e.g. 17 open / 140 finalized observed 2026-12-02), not permanent Brand Brain facts; Label Demo $ as having no cash value; State that new Demo $ positions and new cookie-based demo profiles are paused; Do not invent participation, accuracy, integrations, or commercial traction",
      reason: "Reconcile factual requirements to production verification + dated evidence rule",
      verificationDependency: "CURRENT Product Reality",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "aiOperatingInstructions",
      label: "AI operating instructions",
      existingValue:
        "Treat ExactStat as a DEVELOPMENT-stage concept; Prefer NEEDS_MORE_CONTEXT or Do Not Post; Never mention money, pools, prizes, or payouts; Keep mechanic simple; Create angles distinct from sibling brands",
      proposedValue:
        "Treat ExactStat as a PUBLIC_DEMO Demo $ simulation only after CURRENT Product Reality says so; Prefer NEEDS_MORE_CONTEXT / Do Not Post when sources are missing; Allow Demo $ / simulated pool / The Pocket / calculated return / 15% takeout / simulated pari-mutuel language only with explicit simulation labeling; Do not advertise placing new Demo $ positions, creating demo profiles, login/signup, Fan Challenge, open Season/Championship markets, cash/prizes/loyalty rewards, or real-money operator deployment; Fingerprints only for limited supported players/stats; Measure/report social predictions separately from product submissions; Stay distinct from RankEyeQ, Handicap Hero, and FantasyTrack",
      reason: "Replace concept-only bans with verified demo rules and current pause limitations",
      verificationDependency: "CURRENT Product Reality required before AI may use demo language",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "callToActionRules",
      label: "CTA rules",
      existingValue: "Invite qualified fans into a prototype conversation only when a verified destination or outreach plan exists; never imply the product is live.",
      proposedValue:
        "Use only CTAs listed on CURRENT Product Reality. Allow social discussion CTAs (What's your exact number?; Drop your prediction in the comments; How close were you?) without implying visitors can currently place or save Demo $ positions. Allow explore/demo destination CTAs only with verified destinations. Commercial CTAs may point to /operators or info@snglabs.com as outreach. Do not use join/play/save/login/signup/reward CTAs while publicParticipationAvailable is false and Demo $ position placement is paused.",
      reason: "Social participation OK; demo product participation paused; commercial outreach separate",
      verificationDependency: "CURRENT Product Reality approvedCtas + participation flag",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "defaultCadenceNotes",
      label: "Content cadence",
      existingValue: "Development stage: no regular public cadence until a verified destination and approved Growth Brief exist.",
      proposedValue:
        "Target 5–7 meaningful original opportunities per week when verified context exists. Flexible editorial guidance (not mandatory quotas): ~55% consumer prediction participation and result engagement; ~30% commercial market innovation and product education; ~15% potential team fan engagement / loyalty applications. No invented volume; use Do Not Post when sources are thin.",
      reason: "Retain approved-for-review track allocation guidance",
      verificationDependency: "Growth Brief CURRENT + Social Desk capacity",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "preferredContent",
      label: "Preferred content",
      existingValue: "Concept explainers; Prototype learnings; Exact-number prompts clearly labeled as concepts",
      proposedValue:
        "Pregame exact-number social challenges; deadline reminders; verified final reveals and reaction prompts; simulation market recaps (Demo $, The Pocket, returns); commercial demonstration explainers; fingerprint stories only for limited supported players/statistics; loyalty/F2P exploration labeled as future possibilities",
      reason: "Match verified capabilities and fingerprint limitation",
      verificationDependency: "Trusted sources; fingerprints not universal",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "prohibitedContent",
      label: "Prohibited content (safeguards retained)",
      existingValue:
        "Live-money, wagering, pool, prize, payout, or odds claims; Launch/signup claims; Fabricated results; Unverified affiliations; Legal conclusions; Roadmap as current functionality",
      proposedValue:
        "Real-money wagering, customer winnings, cash, prizes, or loyalty rewards; Guaranteed returns; Presenting Demo $ as cash; Advertising public login/signup or new Demo $ position placement / new demo profiles while paused; Claiming Fan Challenge availability; Representing Season/Championship markets as currently open; Claiming universal fingerprints; Unverified operator/team integrations or real-money operator deployment; Fabricated markets, picks, accuracy, participation, or commercial traction; Unverified affiliations; Legal/regulatory conclusions",
      reason: "Retain safeguards and encode current production pauses/limitations",
      verificationDependency: "Owner confirms refined prohibition list",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "relevantUrls",
      label: "Website / destinations",
      existingValue: "(empty)",
      proposedValue:
        "https://exact-stat.com\nhttps://exact-stat.com/markets\nhttps://exact-stat.com/results\nhttps://exact-stat.com/how-it-works\nhttps://exact-stat.com/demo-disclosure\nhttps://exact-stat.com/operators",
      reason: "Verified destinations from Dec 2, 2026 production verification (incl. demo-disclosure + operators)",
      verificationDependency: "Product Reality destination rows; commercial inquiries also via info@snglabs.com",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "voice",
      label: "Voice (retain with light update)",
      existingValue: "Precise, curious, sports-smart, and candid. Speak like a builder testing a sharp idea, not a launched product chasing signups.",
      proposedValue:
        "Confident, curious, sports-smart, conversational and concise. Challenge fans to think differently about sports predictions. Use specific statistics, relatable questions and meaningful results. Be educational without sounding academic, promotional without exaggeration, and commercially credible without sounding corporate.\n\nEncourage discussion and recurring participation rather than relying exclusively on simulated return illustrations. Clearly distinguish simulated outcomes from real-money activity whenever relevant.",
      reason: "Final owner editorial: conversational voice emphasizing discussion/recurring participation with simulation vs real-money distinction",
      verificationDependency: "Product Reality limitations and factual safeguards retained",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "distributionAudiences",
      label: "Distribution audiences",
      existingValue: "Prototype test participants; Sports creators interested in prediction formats; Sports-tech collaborators (concept stage only)",
      proposedValue:
        "Commercial evaluators (operators, gaming tech, teams, fan-engagement leads); sports creators covering markets/results; public demo visitors; potential F2P/loyalty stakeholders (future only)",
      reason: "Align distribution with demo + commercial tracks",
      verificationDependency: "No public team integrations verified",
      suggestedDecision: "UPDATE",
    },
  ],
  "rank-eye-q": [
    {
      fieldKey: "corePromise",
      label: "Core promise / lines",
      existingValue: "Prove you know ball. / Everybody has rankings. RankEyeQ keeps score.",
      proposedValue: "Prove you know ball. / Everybody has rankings. RankEyeQ keeps score.",
      reason: "Retain competition-first identity",
      verificationDependency: "None",
      suggestedDecision: "KEEP",
    },
    {
      fieldKey: "participantClasses",
      label: "Participant class distinction",
      existingValue: "Humans vs Experts vs AI",
      proposedValue: "Distinguish actual participants, sourced expert benchmarks, AI entries, consensus, and finalized outcomes",
      reason: "Stronger labeling for factual claims",
      verificationDependency: "Confirm product labeling of expert benchmarks",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "relevantUrls",
      label: "Website",
      existingValue: "(empty)",
      proposedValue: "https://rankeyeq.com",
      reason: "Candidate verified destination",
      verificationDependency: "Verify in Product Reality",
      suggestedDecision: "UPDATE",
    },
  ],
  "handicap-hero": [
    {
      fieldKey: "corePromise",
      label: "Core lines",
      existingValue: "How deep can you go? / Your picks aren't the challenge. Your confidence is.",
      proposedValue: "How deep can you go? / Your picks aren't the challenge. Your confidence is.",
      reason: "Retain confidence-ordering survival identity",
      verificationDependency: "None",
      suggestedDecision: "KEEP",
    },
    {
      fieldKey: "platformStrategy",
      label: "Primary networks",
      existingValue: "Inventory-driven",
      proposedValue: "Primary: X and Discord; secondary Instagram and TikTok",
      reason: "Owner platform strategy",
      verificationDependency: "Social Desk inventory alignment",
      suggestedDecision: "UPDATE",
    },
  ],
  "team-m8tes": [
    {
      fieldKey: "corePromise",
      label: "Core promise",
      existingValue: "The game is better with your person.",
      proposedValue: "The game is better with your person.",
      reason: "Retain dating-forward identity",
      verificationDependency: "None",
      suggestedDecision: "KEEP",
    },
    {
      fieldKey: "commerceLimitations",
      label: "Commerce / checkout claims",
      existingValue: "(not explicit)",
      proposedValue: "Do not advertise unsupported payment, subscription, or checkout capabilities",
      reason: "Prevent unverified commerce claims",
      verificationDependency: "Confirm live product commerce surface",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "platformStrategy",
      label: "Primary networks",
      existingValue: "Inventory: X, IG, TT, YT, FB(needs creation)",
      proposedValue: "Primary: Instagram and TikTok; secondary Facebook, X, YouTube",
      reason: "Owner platform strategy",
      verificationDependency: "Social Desk inventory",
      suggestedDecision: "UPDATE",
    },
  ],
  "stadium-slop": [
    {
      fieldKey: "corePromise",
      label: "Core promise",
      existingValue: "Fans in the building decide what's good.",
      proposedValue: "Fans in the building decide what's good.",
      reason: "Retain fan-powered discovery",
      verificationDependency: "None",
      suggestedDecision: "KEEP",
    },
    {
      fieldKey: "commercialTrack",
      label: "Commercial partner strategy",
      existingValue: "Consumer/fan focus primarily",
      proposedValue: "Separate consumer content from commercial partner content; potential team/venue/concessionaire/sponsor applications using verified fan participation — never invent pilots",
      reason: "Owner commercial expansion without fabricating relationships",
      verificationDependency: "CRM pipeline facts only when evidenced",
      suggestedDecision: "UPDATE",
    },
  ],
  "vote-your-cast": [
    {
      fieldKey: "corporateHeadline",
      label: "Primary headline",
      existingValue: "You cast the story. (pre-launch)",
      proposedValue: "The greatest show yet to be made.",
      reason: "Owner-directed headline",
      verificationDependency: "Owner confirms public use while pre-launch",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "tagline",
      label: "Tagline",
      existingValue: "(not stored)",
      proposedValue: "History wrote the story. You cast the characters.",
      reason: "Owner-directed tagline",
      verificationDependency: "None",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "postLaunchCta",
      label: "Post-launch CTA",
      existingValue: "(empty / media outreach only)",
      proposedValue: "Vote the Cast. (only after public voting verified)",
      reason: "Gated CTA until Product Reality allows participation",
      verificationDependency: "CURRENT Product Reality with publicParticipationAvailable",
      suggestedDecision: "UPDATE",
    },
    {
      fieldKey: "readinessLanguage",
      label: "Pre-launch restrictions",
      existingValue: "PRE-LAUNCH; never invite public to vote",
      proposedValue: "Maintain pre-launch restrictions until public voting and destinations are verified",
      reason: "Keep safety; do not invent voting activity",
      verificationDependency: "voteyourcast.com + voting live flag",
      suggestedDecision: "KEEP",
    },
  ],
};
