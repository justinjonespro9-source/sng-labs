import { type PublishPlatform, validateText } from "./platform-rules";

export type SafeguardProductReality = {
  status: "CURRENT";
  readiness: string;
  publicParticipationAvailable: boolean;
  verifiedDestinationUrls: string[];
} | null;

export type SafeguardInput = {
  brandKey: string;
  platform: PublishPlatform;
  text: string;
  productReality: SafeguardProductReality;
};

export type SafeguardResult = { blocks: string[]; warnings: string[] };

const URL_PATTERN = /https?:\/\/[^\s)<>"']+/gi;

const PARTICIPATION_CTA = /\b(sign[ -]?up|register (now|today|here)|download (the |our )?app|play now|start playing|create (an|your) account|join (now|today|the (beta|waitlist|platform|app))|place (a|your) (pick|position|bet|wager)|submit (a|your) (pick|position|prediction) (on|at|in) |save your (pick|prediction)|enter (the )?market|claim (your )?(reward|winnings))/i;
const UNVERIFIED_OFFER = /(\b\d{1,3}\s?% off\b|\bpromo(tion(al)?)? code\b|\bdiscount code\b|\bfree (bet|money|cash|entry|entries)\b|\bgiveaway\b|\bsign[- ]up bonus\b|\bdeposit bonus\b|\bwin (a|an|the) (prize|trip|jersey|ticket)s?\b)/i;
const UNVERIFIED_RELATIONSHIP = /\b(partner(ed|ing)? with|in partnership with|official (partner|sponsor|app) of|sponsored by|presented by|teamed up with)\b/i;
const PROMOTIONAL_AVAILABILITY = /\b(available now|now live|out now|shop now|buy now|order now|in stock|pre-?order|launching (today|tomorrow|this week))\b/i;

const EXACTSTAT_REAL_MONEY = /\b(real[- ]money|cash[- ]?out|deposit(s|ing)?|withdraw(al|als)?|pay ?outs? (in|of) (cash|real)|win (real )?(cash|money)|sportsbook|bet (now|today|with us)|wager (now|today|with us)|guaranteed (win|profit|returns?)|risk[- ]free)\b/i;
const EXACTSTAT_CUSTOMER_WINNINGS = /\b(users?|players?|customers?|members?|bettors?|someone|people|fans?)\s+(just\s+)?(won|win|have won|are winning|cashed|hit)\s+\$?\d/i;
const EXACTSTAT_LIVE_WAGERING = /\b(live (betting|wagering|bets?|wagers?)|in-?play (betting|wagering))\b/i;
/** Required ExactStat disclaimers ("not real money", "not a sportsbook") must not trip the real-money check. */
const DISCLAIMER = /\b(not|no|never|isn'?t|without)\s+(a\s+|any\s+)?(real[- ]money|sportsbook|cash|deposits?|wagering|gambling)\b/gi;
const DOLLAR_AMOUNT = /\$\s?\d/;
const DEMO_LABEL = /\b(demo \$|demo dollars?|demo pool|simulat(ed|ion)|not real money|no real money)\b/i;
const MARKET_LANGUAGE = /\b(market|odds|position|pool|payout|returns?|takeout|the pocket|stake)\b/i;

function normalizeUrl(raw: string) {
  try {
    const url = new URL(raw.replace(/[.,;:!?]+$/, ""));
    return `${url.protocol}//${url.host.toLowerCase()}${url.pathname.replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
}

function isVerifiedUrl(raw: string, verified: string[]) {
  const candidate = normalizeUrl(raw);
  if (!candidate) return false;
  return verified.some((entry) => {
    const allowed = normalizeUrl(entry);
    return Boolean(allowed && (candidate === allowed || candidate.startsWith(`${allowed}/`)));
  });
}

/**
 * Hard publishing safeguards. Blocks fail authorization; warnings are shown to the reviewer.
 * These are deterministic checks against recorded facts only. They cannot prove a claim true,
 * so reviewer approval remains mandatory.
 */
export function evaluateSafeguards(input: SafeguardInput): SafeguardResult {
  const blocks: string[] = [];
  const warnings: string[] = [];
  const text = input.text;
  const reality = input.productReality;

  blocks.push(...validateText(input.platform, text));

  const verifiedUrls = reality?.verifiedDestinationUrls ?? [];
  for (const url of text.match(URL_PATTERN) ?? []) {
    if (!isVerifiedUrl(url, verifiedUrls)) blocks.push(`Link is not a verified destination in CURRENT Product Reality: ${url}`);
  }

  if (PARTICIPATION_CTA.test(text) && !reality?.publicParticipationAvailable) {
    blocks.push("Product participation CTA used while CURRENT Product Reality does not confirm public participation is available");
  }
  if (UNVERIFIED_OFFER.test(text)) blocks.push("Promotional offer language requires an owner-verified offer; none is recorded");
  if (UNVERIFIED_RELATIONSHIP.test(text)) blocks.push("Partnership/sponsorship language requires a verified relationship; edit or remove it");
  if (PROMOTIONAL_AVAILABILITY.test(text) && (!reality || !["PUBLIC", "GA"].includes(reality.readiness))) {
    blocks.push("Availability/sales claim requires CURRENT Product Reality readiness PUBLIC or GA");
  }
  if (!reality) warnings.push("No CURRENT Product Reality for this brand; product capability claims cannot be verified");

  if (input.brandKey === "exactstat") {
    const withoutDisclaimers = text.replace(DISCLAIMER, " ");
    if (EXACTSTAT_REAL_MONEY.test(withoutDisclaimers)) blocks.push("ExactStat: real-money / sportsbook language is not allowed (Demo $ simulation only)");
    if (EXACTSTAT_CUSTOMER_WINNINGS.test(text)) blocks.push("ExactStat: do not imply actual customer winnings");
    if (EXACTSTAT_LIVE_WAGERING.test(text)) blocks.push("ExactStat: do not imply live wagering");
    if (DOLLAR_AMOUNT.test(text) && !DEMO_LABEL.test(text)) blocks.push("ExactStat: dollar amounts must be labeled as Demo $ / simulated");
    if (MARKET_LANGUAGE.test(text) && !DEMO_LABEL.test(text)) warnings.push("ExactStat: market language without a Demo $ / simulation label");
  }

  return { blocks: [...new Set(blocks)], warnings: [...new Set(warnings)] };
}
