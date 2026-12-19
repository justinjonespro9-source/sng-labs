import { existsSync, readFileSync } from "node:fs";
import type { Prisma, PrismaClient } from "@prisma/client";
import { centralWallTimeToDate } from "../growth/time";
import { listCrmBrandOptions } from "../command-center/crm-brands";
import { products } from "../site";
import { COMPLIANCE_ENTITY_TYPE } from "./store";

/**
 * Company-specific facts (state file number, filing history, exemptions) are loaded at runtime from a
 * gitignored file so they never land in the public repository. See scripts/compliance-corporate-facts.example.json.
 */
export const DEFAULT_CORPORATE_FACTS_FILE = ".release-artifacts/compliance-private/corporate-facts.json";

export type CorporateFacts = {
  legalName: string;
  stateFileNumber: string;
  formationDate: string;
  annualRenewal: { completedPeriod: string; completedOn: string; feeCents: number; nextPeriod: string; nextDueDate: string };
  naicsRecorded: string;
  boi: { reason: string };
  verificationSource: string;
};

export function loadCorporateFacts(path = process.env.COMPLIANCE_CORPORATE_FACTS_FILE || DEFAULT_CORPORATE_FACTS_FILE): CorporateFacts {
  if (!existsSync(path)) throw new Error(`Corporate facts file not found (${path}). Copy scripts/compliance-corporate-facts.example.json and fill it in locally.`);
  const facts = JSON.parse(readFileSync(path, "utf8")) as CorporateFacts;
  for (const field of ["legalName", "stateFileNumber", "formationDate", "naicsRecorded", "verificationSource"] as const) {
    if (!facts[field]) throw new Error(`Corporate facts missing ${field}`);
  }
  return facts;
}

function dateKey(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new Error(`Invalid date ${value}`);
  return centralWallTimeToDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

type SeedOccurrence = Omit<Prisma.ComplianceOccurrenceUncheckedCreateInput, "obligationId" | "generatedFromId"> & { ref?: string; generatedFromRef?: string };
type SeedObligation = Omit<Prisma.ComplianceObligationUncheckedCreateInput, "key"> & {
  key: string;
  occurrences: SeedOccurrence[];
  /** Extra match that counts an operator-entered record as the same obligation, so the seed never duplicates it. */
  equivalentWhere?: Prisma.ComplianceObligationWhereInput;
};

const SOCIAL_HOSTS = ["linkedin.com", "x.com", "twitter.com", "instagram.com", "facebook.com", "tiktok.com", "youtube.com", "threads.net"];

/** Domains the owner confirmed are held, independent of brand URLs. Null brand key = corporate (company-wide). */
export const OWNER_CONFIRMED_DOMAINS: { host: string; brandKey: string | null }[] = [
  { host: "snglabs.com", brandKey: null },
  { host: "exact-stat.com", brandKey: "exactstat" },
];

/** Products the public site lists as "Patent Pending", mapped to brand keys. No application data is on record. */
const patentPendingBrandKeys: Record<string, string> = { fantasytrack: "fantasytrack", "eyes-on-the-prize": "eyez-on-the-prize" };

const IRS_SMALL_BUSINESS = "https://www.irs.gov/businesses/small-businesses-self-employed";
const MN_REVENUE_BUSINESS = "https://www.revenue.state.mn.us/businesses";

export function companySeedObligations(now: Date, facts: CorporateFacts): SeedObligation[] {
  const renewal = facts.annualRenewal;
  return [
    {
      key: "sng-labs-llc:mn-annual-renewal",
      title: "Minnesota LLC annual renewal",
      description: `Annual renewal for ${facts.legalName}, a Minnesota domestic limited liability company.`,
      category: "CORPORATE_REGISTRATION",
      jurisdiction: "Minnesota",
      authority: "Minnesota Secretary of State",
      filingReference: `MN file number ${facts.stateFileNumber}`,
      recurrence: "ANNUAL",
      filingFeeCents: renewal.feeCents,
      responsibleParty: "Owner",
      officialUrl: "https://www.sos.state.mn.us/business-liens/",
      notes: `Minnesota domestic LLC formed ${facts.formationDate}. ${renewal.completedPeriod} renewal completed ${renewal.completedOn}. Next renewal deadline ${renewal.nextDueDate} (owner-confirmed).`,
      equivalentWhere: { category: "CORPORATE_REGISTRATION", brandId: null, title: { equals: "Minnesota LLC annual renewal", mode: "insensitive" } },
      occurrences: [
        {
          ref: "completed",
          periodLabel: renewal.completedPeriod,
          dueDate: null,
          status: "COMPLETED",
          completedAt: dateKey(renewal.completedOn),
          feePaidCents: renewal.feeCents,
          verificationSource: facts.verificationSource,
          verifiedAt: now,
          notes: "Deadline date for this period not separately recorded; completion date and fee owner-confirmed. Add the filing confirmation reference when available.",
        },
        {
          generatedFromRef: "completed",
          periodLabel: renewal.nextPeriod,
          dueDate: dateKey(renewal.nextDueDate),
          status: "UPCOMING",
          verificationSource: facts.verificationSource,
          verifiedAt: now,
        },
      ],
    },
    {
      key: "sng-labs-llc:naics-confirmation",
      title: "Confirm NAICS selection on Minnesota renewal",
      description: `Confirm the NAICS sector submitted with the ${renewal.completedPeriod} Minnesota annual renewal.`,
      category: "CORPORATE_REGISTRATION",
      jurisdiction: "Minnesota",
      authority: "Minnesota Secretary of State",
      recurrence: "ONE_TIME",
      responsibleParty: "Owner",
      officialUrl: "https://www.sos.state.mn.us/business-liens/",
      notes: `Recorded NAICS sector: ${facts.naicsRecorded}. Unverified until the owner confirms the submitted selection.`,
      equivalentWhere: { category: "CORPORATE_REGISTRATION", brandId: null, title: { equals: "Confirm NAICS selection on Minnesota renewal", mode: "insensitive" } },
      occurrences: [{ periodLabel: `${renewal.completedPeriod} renewal`, dueDate: null, status: "NEEDS_VERIFICATION" }],
    },
    {
      key: "sng-labs-llc:federal-boi-report",
      title: "Federal beneficial ownership information (BOI) report",
      description: "FinCEN beneficial ownership reporting under the Corporate Transparency Act.",
      category: "CORPORATE_REGISTRATION",
      jurisdiction: "United States (federal)",
      authority: "Financial Crimes Enforcement Network (FinCEN)",
      recurrence: "ONE_TIME",
      responsibleParty: "Owner",
      officialUrl: "https://www.fincen.gov/boi",
      notes: `Not applicable: ${facts.boi.reason} Re-check if the company's status or the rule changes.`,
      equivalentWhere: { category: "CORPORATE_REGISTRATION", brandId: null, title: { contains: "beneficial ownership", mode: "insensitive" } },
      occurrences: [
        { periodLabel: "Initial report", dueDate: null, status: "NOT_APPLICABLE", verificationSource: facts.verificationSource, verifiedAt: now, notes: `Not applicable: ${facts.boi.reason}` },
      ],
    },
    conditionalTax({
      key: "sng-labs-llc:federal-income-tax-return",
      title: "Federal income tax return (classification-dependent)",
      jurisdiction: "United States (federal)",
      authority: "Internal Revenue Service",
      officialUrl: "https://www.irs.gov/businesses",
      notes: "Confirm the tax classification (for example single-member disregarded entity, partnership or corporate election), the return form and the deadline with the accountant.",
    }),
    conditionalTax({
      key: "sng-labs-llc:minnesota-income-tax-return",
      title: "Minnesota income tax return (classification-dependent)",
      jurisdiction: "Minnesota",
      authority: "Minnesota Department of Revenue",
      officialUrl: MN_REVENUE_BUSINESS,
      notes: "Confirm whether a Minnesota return is required for the company or its owner(s), the form and the deadline with the accountant.",
    }),
    conditionalTax({
      key: "sng-labs-llc:estimated-tax-payments",
      title: "Estimated tax payments (if applicable)",
      jurisdiction: "United States (federal) and Minnesota",
      authority: "Internal Revenue Service / Minnesota Department of Revenue",
      officialUrl: `${IRS_SMALL_BUSINESS}/estimated-taxes`,
      notes: "Applies only if expected tax liability requires estimated payments. Confirm applicability, payer (company or owner) and payment dates with the accountant; no payment dates are assumed.",
    }),
    conditionalTax({
      key: "sng-labs-llc:contractor-information-returns",
      title: "Contractor information returns — Form 1099-NEC (if applicable)",
      jurisdiction: "United States (federal) and Minnesota",
      authority: "Internal Revenue Service / Minnesota Department of Revenue",
      officialUrl: "https://www.irs.gov/forms-pubs/about-form-1099-nec",
      notes: "Applies only if reportable payments were made to non-employee contractors. Confirm thresholds, recipients, Minnesota filing requirements and deadlines with the accountant; collect W-9s before year end.",
    }),
    conditionalTax({
      key: "sng-labs-llc:mn-sales-and-use-tax",
      title: "Minnesota sales and use tax (if applicable)",
      jurisdiction: "Minnesota",
      authority: "Minnesota Department of Revenue",
      officialUrl: "https://www.revenue.state.mn.us/sales-and-use-tax",
      notes: "Applies only if the company sells taxable goods or services or owes use tax. Confirm registration, assigned filing frequency and due dates with the accountant or the department.",
    }),
    conditionalTax({
      key: "sng-labs-llc:payroll-tax-obligations",
      title: "Payroll tax obligations (if applicable)",
      jurisdiction: "United States (federal) and Minnesota",
      authority: "Internal Revenue Service / Minnesota Department of Revenue / Minnesota Unemployment Insurance",
      officialUrl: `${IRS_SMALL_BUSINESS}/employment-taxes`,
      notes: "Applies only if the company has employees (including owner wages under a corporate election). Confirm withholding, unemployment insurance registration, deposit schedule and filing dates with the accountant.",
    }),
  ];
}

function conditionalTax(input: { key: string; title: string; jurisdiction: string; authority: string; officialUrl: string; notes: string }): SeedObligation {
  return {
    key: input.key,
    title: input.title,
    description: "Conditional obligation. Whether it applies, and the form and deadline, depend on the company's classification and activity.",
    category: "TAX",
    jurisdiction: input.jurisdiction,
    authority: input.authority,
    recurrence: "ANNUAL",
    responsibleParty: "Owner / accountant",
    officialUrl: input.officialUrl,
    notes: `${input.notes} Mark not applicable with the reason if it does not apply.`,
    equivalentWhere: { category: "TAX", brandId: null, title: { equals: input.title, mode: "insensitive" } },
    occurrences: [
      { periodLabel: "Tax year 2026", dueDate: null, status: "NEEDS_VERIFICATION" },
      { periodLabel: "Tax year 2027", dueDate: null, status: "NEEDS_VERIFICATION" },
    ],
  };
}

export function domainHostsFromUrls(urls: string[]) {
  const hosts = new Set<string>();
  for (const raw of urls) {
    let host: string;
    try {
      host = new URL(raw).hostname.toLowerCase().replace(/^www\./, "");
    } catch {
      continue;
    }
    if (SOCIAL_HOSTS.some((social) => host === social || host.endsWith(`.${social}`))) continue;
    hosts.add(host);
  }
  return [...hosts].sort();
}

function domainObligation(host: string, brand: { id: string; name: string } | null, ownerConfirmed: boolean): SeedObligation {
  return {
    key: `domain:${host}`,
    title: `Domain renewal — ${host}`,
    description: brand ? `Registration renewal for ${host} (${brand.name}).` : `Registration renewal for ${host} (corporate domain).`,
    category: "DOMAIN",
    brandId: brand?.id ?? null,
    recurrence: "ANNUAL",
    responsibleParty: "Owner",
    notes: `${ownerConfirmed ? "Domain held by the company (owner-confirmed). " : "Listed on the brand record. "}Registrar, registration term, auto-renew setting and expiration date are not on record. Verify in the registrar account before relying on any date.`,
    equivalentWhere: { category: "DOMAIN", title: { contains: host, mode: "insensitive" } },
    occurrences: [{ periodLabel: "Current registration term", dueDate: null, status: "NEEDS_VERIFICATION" }],
  };
}

/** Domain and patent placeholders from owner-confirmed domains and records already in the system; every date stays unverified. */
export async function portfolioSeedObligations(db: PrismaClient): Promise<SeedObligation[]> {
  const brands = await listCrmBrandOptions(db);
  const brandRows = await db.brand.findMany({ where: { id: { in: brands.map((brand) => brand.id) } }, select: { id: true, key: true, name: true, relevantUrls: true } });
  const byKey = new Map(brandRows.map((brand) => [brand.key, brand]));
  const obligations: SeedObligation[] = [];
  const seen = new Set<string>();
  for (const domain of OWNER_CONFIRMED_DOMAINS) {
    const brand = domain.brandKey ? byKey.get(domain.brandKey) ?? null : null;
    obligations.push(domainObligation(domain.host, brand, true));
    seen.add(domain.host);
  }
  for (const brand of brandRows) {
    for (const host of domainHostsFromUrls(brand.relevantUrls)) {
      if (seen.has(host)) continue;
      seen.add(host);
      obligations.push(domainObligation(host, brand, false));
    }
  }
  for (const product of products.filter((item) => item.status === "Patent Pending")) {
    const brand = byKey.get(patentPendingBrandKeys[product.id]);
    if (!brand) continue;
    obligations.push({
      key: `patent:${brand.key}`,
      title: `Patent application status — ${brand.name}`,
      description: `The public site lists ${product.name} as Patent Pending.`,
      category: "PATENT",
      brandId: brand.id,
      jurisdiction: "United States (federal)",
      authority: "United States Patent and Trademark Office",
      recurrence: "ONE_TIME",
      responsibleParty: "Owner / patent counsel",
      officialUrl: "https://www.uspto.gov/patents",
      notes: "Application number, filing type (provisional or non-provisional), filing date and any conversion or response deadlines are not on record. Confirm with patent counsel; no deadline is assumed.",
      equivalentWhere: { category: "PATENT", brandId: brand.id },
      occurrences: [{ periodLabel: "Pending application", dueDate: null, status: "NEEDS_VERIFICATION" }],
    });
  }
  return obligations;
}

export type ComplianceSeedResult = { created: string[]; skipped: string[]; occurrencesCreated: number };

/**
 * Create-if-missing. A definition is skipped when its key exists or an equivalent operator-entered record exists.
 * Existing obligations, occurrences and owner edits are never updated or deleted.
 */
export async function seedCorporateCompliance(db: PrismaClient, facts: CorporateFacts, now = new Date()): Promise<ComplianceSeedResult> {
  const definitions = [...companySeedObligations(now, facts), ...(await portfolioSeedObligations(db))];
  const result: ComplianceSeedResult = { created: [], skipped: [], occurrencesCreated: 0 };
  for (const { occurrences, equivalentWhere, ...definition } of definitions) {
    const created = await db.$transaction(async (tx) => {
      const existing = await tx.complianceObligation.findFirst({
        where: { OR: [{ key: definition.key }, ...(equivalentWhere ? [equivalentWhere] : [])] },
        select: { id: true },
      });
      if (existing) return false;
      const obligation = await tx.complianceObligation.create({ data: definition });
      const refs = new Map<string, string>();
      for (const { ref, generatedFromRef, ...occurrence } of occurrences) {
        const row = await tx.complianceOccurrence.create({
          data: { ...occurrence, obligationId: obligation.id, generatedFromId: generatedFromRef ? refs.get(generatedFromRef) ?? null : null },
        });
        if (ref) refs.set(ref, row.id);
      }
      await tx.auditEvent.create({
        data: {
          actorId: null,
          action: "compliance.obligation.seeded",
          entityType: COMPLIANCE_ENTITY_TYPE,
          entityId: obligation.id,
          metadata: { key: definition.key, occurrences: occurrences.length, source: "seed-corporate-compliance" },
        },
      });
      return true;
    });
    if (created) {
      result.created.push(definition.key);
      result.occurrencesCreated += occurrences.length;
    } else result.skipped.push(definition.key);
  }
  return result;
}
