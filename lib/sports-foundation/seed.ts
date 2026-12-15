import type { FranchiseLifecycleStatus, Prisma, PrismaClient } from "@prisma/client";
import { foundationTeams } from "./catalog";
import { assertCatalogBaseline, summarizeCatalog } from "./catalog-stats";
import {
  SPORTS_FOUNDATION_SOURCE,
  SPORTS_FOUNDATION_VERIFIED_AT,
  SPORTS_FOUNDATION_VERSION,
  foundationLeagues,
  organizationKeyForLeague,
  organizationKeyForTeam,
} from "./version";
import type { FoundationSeedReport, SeedAction, SeedActionOp } from "./types";

type Db = PrismaClient | Prisma.TransactionClient;

function emptyBucket() {
  return { create: 0, reuse: 0, update: 0, conflict: 0 };
}

function bump(
  counts: FoundationSeedReport["counts"],
  entity: keyof FoundationSeedReport["counts"],
  op: SeedActionOp,
) {
  if (op === "create" || op === "reuse" || op === "update" || op === "conflict") {
    counts[entity][op] += 1;
  }
}

function pushAction(
  report: FoundationSeedReport,
  action: SeedAction,
  entity: keyof FoundationSeedReport["counts"],
) {
  report.actions.push(action);
  bump(report.counts, entity, action.op);
  if (action.op === "conflict") report.conflicts.push(action);
}

function verifiedAtDate() {
  return new Date(`${SPORTS_FOUNDATION_VERIFIED_AT}T00:00:00.000Z`);
}

async function captureRegression(prisma: Db): Promise<FoundationSeedReport["regression"]> {
  const campaign = await prisma.campaign.findFirst({
    where: { name: "SNG LABS — Pro Sports Fan Engagement Outreach" },
    include: {
      brands: { select: { key: true } },
      targets: {
        include: { metricDefinition: { select: { label: true, key: true } } },
      },
    },
  });
  const meetings = campaign?.targets.find(
    (target) =>
      target.metricDefinition.label.toLowerCase().includes("meeting") ||
      target.metricDefinition.key.toLowerCase().includes("meeting"),
  );
  const [contactCount, relationshipCount, activityCount, gophers] = await Promise.all([
    prisma.contact.count(),
    prisma.relationship.count(),
    prisma.relationshipActivity.count(),
    prisma.team.findUnique({ where: { key: "minnesota-gophers" }, select: { key: true } }),
  ]);
  return {
    campaignName: campaign?.name ?? null,
    campaignStatus: campaign?.status ?? null,
    campaignBrandKeys: campaign?.brands.map((brand) => brand.key).sort() ?? [],
    meetingsScheduledTargetId: meetings?.id ?? null,
    meetingsScheduledTargetValue: meetings ? Number(meetings.targetValue) : null,
    contactCount,
    relationshipCount,
    activityCount,
    gophersTeamKeyPresent: Boolean(gophers),
  };
}


export async function seedSportsFoundation(
  prisma: PrismaClient,
  options: { dryRun: boolean },
): Promise<FoundationSeedReport> {
  assertCatalogBaseline();
  const catalog = summarizeCatalog();
  const report: FoundationSeedReport = {
    foundationVersion: SPORTS_FOUNDATION_VERSION,
    foundationSource: SPORTS_FOUNDATION_SOURCE,
    verifiedAt: SPORTS_FOUNDATION_VERIFIED_AT,
    dryRun: options.dryRun,
    ...catalog,
    actions: [],
    counts: {
      sports: emptyBucket(),
      leagues: emptyBucket(),
      markets: emptyBucket(),
      venues: emptyBucket(),
      teams: emptyBucket(),
      organizations: emptyBucket(),
    },
    conflicts: [],
    reconciliations: [],
    regression: await captureRegression(prisma),
  };

  const run = async (tx: Db) => {
    const sportIdByCode = new Map<string, string>();
    const leagueIdByCode = new Map<string, string>();
    const marketIdByKey = new Map<string, string>();
    const venueIdByKey = new Map<string, string>();
    const teamIdByKey = new Map<string, string>();

    for (const league of foundationLeagues) {
      if (sportIdByCode.has(league.sportCode)) {
        pushAction(
          report,
          {
            entity: "Sport",
            key: league.sportKey,
            op: "reuse",
            reason: "Sport already planned/created in this run",
          },
          "sports",
        );
        continue;
      }
      const existingSport = await tx.sport.findFirst({
        where: { OR: [{ code: league.sportCode }, { key: league.sportKey }] },
      });
      if (!existingSport) {
        pushAction(report, { entity: "Sport", key: league.sportKey, op: "create", reason: "Sport missing" }, "sports");
        if (!options.dryRun) {
          const created = await tx.sport.create({
            data: { key: league.sportKey, code: league.sportCode, name: league.sportName, active: true },
          });
          sportIdByCode.set(league.sportCode, created.id);
        } else {
          sportIdByCode.set(league.sportCode, `dry-run-sport:${league.sportCode}`);
        }
      } else {
        const needsUpdate =
          existingSport.key !== league.sportKey ||
          existingSport.code !== league.sportCode ||
          existingSport.name !== league.sportName ||
          !existingSport.active;
        pushAction(
          report,
          {
            entity: "Sport",
            key: league.sportKey,
            op: needsUpdate ? "update" : "reuse",
            reason: needsUpdate ? "Align sport key/code/name/active" : "Sport already present",
          },
          "sports",
        );
        if (!options.dryRun && needsUpdate) {
          await tx.sport.update({
            where: { id: existingSport.id },
            data: { key: league.sportKey, code: league.sportCode, name: league.sportName, active: true },
          });
        }
        sportIdByCode.set(league.sportCode, existingSport.id);
      }
    }

    for (const league of foundationLeagues) {
      const sportId = sportIdByCode.get(league.sportCode);
      if (!sportId) throw new Error(`Missing sport for ${league.code}`);
      const existing = await tx.league.findFirst({
        where: { OR: [{ code: league.code }, { key: league.key }] },
      });
      const meta = {
        foundationVersion: SPORTS_FOUNDATION_VERSION,
        foundationSource: SPORTS_FOUNDATION_SOURCE,
        foundationVerifiedAt: verifiedAtDate(),
        websiteUrl: league.websiteUrl,
        name: league.name,
        active: true,
      };
      if (!existing) {
        pushAction(report, { entity: "League", key: league.key, op: "create", reason: "League missing" }, "leagues");
        if (!options.dryRun) {
          const created = await tx.league.create({
            data: { key: league.key, code: league.code, sportId, ...meta },
          });
          leagueIdByCode.set(league.code, created.id);
        } else {
          leagueIdByCode.set(league.code, `dry-run-league:${league.code}`);
        }
      } else if (existing.code !== league.code && existing.key !== league.key) {
        pushAction(
          report,
          {
            entity: "League",
            key: league.key,
            op: "conflict",
            reason: `Ambiguous league match id=${existing.id} code=${existing.code} key=${existing.key}`,
          },
          "leagues",
        );
      } else {
        const needsUpdate =
          existing.key !== league.key ||
          existing.code !== league.code ||
          existing.sportId !== sportId ||
          existing.name !== league.name ||
          existing.websiteUrl !== league.websiteUrl ||
          existing.foundationVersion !== SPORTS_FOUNDATION_VERSION;
        pushAction(
          report,
          {
            entity: "League",
            key: league.key,
            op: needsUpdate ? "update" : "reuse",
            reason: needsUpdate ? "Align league metadata / foundation provenance" : "League already present",
          },
          "leagues",
        );
        if (!options.dryRun && needsUpdate) {
          await tx.league.update({
            where: { id: existing.id },
            data: { key: league.key, code: league.code, sportId, ...meta },
          });
        }
        leagueIdByCode.set(league.code, existing.id);
        if (existing.key !== league.key) {
          report.reconciliations.push(`League ${existing.key} → ${league.key}`);
        }
      }
    }

    const marketDefs = new Map<string, { key: string; name: string; region: string; country: string }>();
    for (const team of foundationTeams) {
      if (!marketDefs.has(team.marketKey)) {
        marketDefs.set(team.marketKey, {
          key: team.marketKey,
          name: team.marketName,
          region: team.region,
          country: team.country,
        });
      }
    }

    for (const market of marketDefs.values()) {
      const existing = await tx.market.findUnique({ where: { key: market.key } });
      if (!existing) {
        pushAction(report, { entity: "Market", key: market.key, op: "create", reason: "Market missing" }, "markets");
        if (!options.dryRun) {
          const created = await tx.market.create({
            data: { key: market.key, name: market.name, region: market.region, country: market.country, active: true },
          });
          marketIdByKey.set(market.key, created.id);
        } else {
          marketIdByKey.set(market.key, `dry-run-market:${market.key}`);
        }
      } else {
        const fill: Prisma.MarketUpdateInput = {};
        if (!existing.region) fill.region = market.region;
        // Do not overwrite an existing country value (manual CRM/market edits).
        if (!existing.country) fill.country = market.country;
        if (!existing.active) fill.active = true;
        const op = Object.keys(fill).length ? "update" : "reuse";
        pushAction(
          report,
          {
            entity: "Market",
            key: market.key,
            op,
            reason: op === "update" ? "Fill market region/country/active without renaming" : "Market key already present (preserved)",
          },
          "markets",
        );
        if (!options.dryRun && Object.keys(fill).length) {
          await tx.market.update({ where: { id: existing.id }, data: fill });
        }
        marketIdByKey.set(market.key, existing.id);
        if (["minnesota-twin-cities", "philadelphia"].includes(market.key)) {
          report.reconciliations.push(`Reused existing market ${market.key}`);
        }
      }
    }

    const venueDefs = new Map<string, (typeof foundationTeams)[number]>();
    for (const team of foundationTeams) {
      if (!venueDefs.has(team.venueKey)) venueDefs.set(team.venueKey, team);
    }

    for (const team of venueDefs.values()) {
      const existing = await tx.venue.findUnique({ where: { key: team.venueKey } });
      const marketId = marketIdByKey.get(team.marketKey) ?? null;
      if (!existing) {
        pushAction(report, { entity: "Venue", key: team.venueKey, op: "create", reason: "Venue missing" }, "venues");
        if (!options.dryRun) {
          const created = await tx.venue.create({
            data: {
              key: team.venueKey,
              name: team.venueName,
              city: team.venueCity,
              state: team.venueState,
              country: team.venueCountry,
              timeZone: team.venueTimeZone,
              marketId,
              source: SPORTS_FOUNDATION_SOURCE,
              externalId: team.venueKey,
              active: true,
            },
          });
          venueIdByKey.set(team.venueKey, created.id);
        } else {
          venueIdByKey.set(team.venueKey, `dry-run-venue:${team.venueKey}`);
        }
      } else {
        const fill: Prisma.VenueUpdateInput = {};
        if (!existing.timeZone) fill.timeZone = team.venueTimeZone;
        if (!existing.source) fill.source = SPORTS_FOUNDATION_SOURCE;
        if (!existing.externalId) fill.externalId = team.venueKey;
        if (!existing.marketId && marketId) fill.market = { connect: { id: marketId } };
        if (!existing.state && team.venueState) fill.state = team.venueState;
        const op = Object.keys(fill).length ? "update" : "reuse";
        pushAction(
          report,
          {
            entity: "Venue",
            key: team.venueKey,
            op,
            reason: op === "update" ? "Fill empty venue metadata only" : "Venue key already present",
          },
          "venues",
        );
        if (!options.dryRun && Object.keys(fill).length) {
          await tx.venue.update({ where: { id: existing.id }, data: fill });
        }
        venueIdByKey.set(team.venueKey, existing.id);
      }
    }

    for (const team of foundationTeams) {
      const marketId = marketIdByKey.get(team.marketKey);
      const leagueId = leagueIdByCode.get(team.leagueCode);
      const venueId = venueIdByKey.get(team.venueKey);
      if (!marketId || !leagueId || !venueId) {
        pushAction(
          report,
          {
            entity: "Team",
            key: team.key,
            op: "conflict",
            reason: "Missing market/league/venue dependency in plan",
          },
          "teams",
        );
        continue;
      }

      const existing = await tx.team.findUnique({ where: { key: team.key } });
      const lifecycle = team.lifecycleStatus as FranchiseLifecycleStatus;
      if (!existing) {
        // Ambiguity: same league abbreviation already owned by another key?
        if (team.abbreviation) {
          const abbrOwner = await tx.team.findFirst({
            where: { league: team.leagueCode, abbreviation: team.abbreviation, NOT: { key: team.key } },
          });
          if (abbrOwner) {
            pushAction(
              report,
              {
                entity: "Team",
                key: team.key,
                op: "conflict",
                reason: `Abbreviation ${team.leagueCode}/${team.abbreviation} already on team ${abbrOwner.key}`,
              },
              "teams",
            );
            continue;
          }
        }
        pushAction(report, { entity: "Team", key: team.key, op: "create", reason: "Team key missing" }, "teams");
        if (!options.dryRun) {
          const created = await tx.team.create({
            data: {
              key: team.key,
              franchiseKey: team.franchiseKey,
              name: team.name,
              marketId,
              sport: team.sportName,
              league: team.leagueCode,
              leagueId,
              abbreviation: team.abbreviation,
              externalSource: SPORTS_FOUNDATION_SOURCE,
              externalId: team.franchiseKey,
              venueName: team.venueName,
              homeVenueId: venueId,
              websiteUrl: team.websiteUrl,
              active: team.lifecycleStatus === "ACTIVE",
              lifecycleStatus: lifecycle,
              foundationVersion: SPORTS_FOUNDATION_VERSION,
              foundationSource: SPORTS_FOUNDATION_SOURCE,
              foundationVerifiedAt: verifiedAtDate(),
            },
          });
          teamIdByKey.set(team.key, created.id);
        } else {
          teamIdByKey.set(team.key, `dry-run-team:${team.key}`);
        }
      } else {
        const fill: Prisma.TeamUpdateInput = {};
        if (!existing.franchiseKey) fill.franchiseKey = team.franchiseKey;
        if (!existing.leagueId) fill.canonicalLeague = { connect: { id: leagueId } };
        if (!existing.abbreviation && team.abbreviation) fill.abbreviation = team.abbreviation;
        if (!existing.homeVenueId) fill.homeVenue = { connect: { id: venueId } };
        if (!existing.venueName) fill.venueName = team.venueName;
        if (!existing.websiteUrl && team.websiteUrl) fill.websiteUrl = team.websiteUrl;
        if (!existing.externalSource) fill.externalSource = SPORTS_FOUNDATION_SOURCE;
        if (!existing.externalId) fill.externalId = team.franchiseKey;
        // Sports identity alignment for foundation-managed pro teams (preserve college/other notes)
        if (existing.league !== team.leagueCode) fill.league = team.leagueCode;
        if (existing.sport !== team.sportName) fill.sport = team.sportName;
        if (existing.name !== team.name && !existing.notes) fill.name = team.name;
        fill.lifecycleStatus = lifecycle;
        fill.foundationVersion = SPORTS_FOUNDATION_VERSION;
        fill.foundationSource = SPORTS_FOUNDATION_SOURCE;
        fill.foundationVerifiedAt = verifiedAtDate();
        if (team.lifecycleStatus === "ACTIVE" && !existing.active) fill.active = true;
        if (team.lifecycleStatus === "FUTURE_EXPANSION") fill.active = false;

        const meaningful = Object.keys(fill).filter(
          (key) => !["foundationVersion", "foundationSource", "foundationVerifiedAt", "lifecycleStatus"].includes(key),
        );
        const op = meaningful.length || existing.foundationVersion !== SPORTS_FOUNDATION_VERSION ? "update" : "reuse";
        pushAction(
          report,
          {
            entity: "Team",
            key: team.key,
            op,
            reason:
              op === "update"
                ? "Reconcile existing team key with foundation (non-destructive fill + provenance)"
                : "Team key already present",
          },
          "teams",
        );
        if (!options.dryRun) {
          await tx.team.update({ where: { id: existing.id }, data: fill });
        }
        teamIdByKey.set(team.key, existing.id);
        if (["minnesota-twin-cities", "philadelphia"].includes(team.marketKey)) {
          report.reconciliations.push(`Reconciled team ${team.key}`);
        }
      }
    }

    // League organization shells
    for (const league of foundationLeagues) {
      const orgKey = organizationKeyForLeague(league.key);
      const leagueId = leagueIdByCode.get(league.code);
      if (!leagueId) continue;
      const byKey = await tx.organization.findUnique({ where: { key: orgKey } });
      const byLeague = options.dryRun
        ? null
        : await tx.organization.findFirst({ where: { leagueId } });
      const byName = await tx.organization.findUnique({ where: { name: league.name } });

      if (byKey && byName && byKey.id !== byName.id) {
        pushAction(
          report,
          {
            entity: "Organization",
            key: orgKey,
            op: "conflict",
            reason: `Name "${league.name}" owned by different org than key ${orgKey}`,
          },
          "organizations",
        );
        continue;
      }
      if (byLeague && byKey && byLeague.id !== byKey.id) {
        pushAction(
          report,
          {
            entity: "Organization",
            key: orgKey,
            op: "conflict",
            reason: `leagueId already linked to org ${byLeague.id} != ${orgKey}`,
          },
          "organizations",
        );
        continue;
      }
      if (byName && byName.key && byName.key !== orgKey) {
        pushAction(
          report,
          {
            entity: "Organization",
            key: orgKey,
            op: "conflict",
            reason: `Existing org name "${league.name}" has different key ${byName.key}`,
          },
          "organizations",
        );
        continue;
      }

      const existing = byKey ?? byLeague ?? byName;
      if (!existing) {
        pushAction(
          report,
          { entity: "Organization", key: orgKey, op: "create", reason: "League CRM shell missing" },
          "organizations",
        );
        if (!options.dryRun) {
          await tx.organization.create({
            data: {
              key: orgKey,
              name: league.name,
              type: "LEAGUE",
              websiteUrl: league.websiteUrl,
              leagueId,
              franchiseLifecycle: "ACTIVE",
              foundationVersion: SPORTS_FOUNDATION_VERSION,
              foundationSource: SPORTS_FOUNDATION_SOURCE,
              foundationVerifiedAt: verifiedAtDate(),
            },
          });
        }
      } else {
        const fill: Prisma.OrganizationUpdateInput = {};
        if (!existing.key) fill.key = orgKey;
        if (existing.type !== "LEAGUE" && existing.type !== "OTHER" && existing.type !== "PARTNER") {
          pushAction(
            report,
            {
              entity: "Organization",
              key: orgKey,
              op: "conflict",
              reason: `Refusing to coerce org type ${existing.type} to LEAGUE`,
            },
            "organizations",
          );
          continue;
        }
        if (existing.type !== "LEAGUE") fill.type = "LEAGUE";
        if (!existing.leagueId) fill.league = { connect: { id: leagueId } };
        if (!existing.websiteUrl) fill.websiteUrl = league.websiteUrl;
        // Never overwrite notes
        fill.franchiseLifecycle = "ACTIVE";
        fill.foundationVersion = SPORTS_FOUNDATION_VERSION;
        fill.foundationSource = SPORTS_FOUNDATION_SOURCE;
        fill.foundationVerifiedAt = verifiedAtDate();
        const op = existing.key ? "update" : "reuse";
        pushAction(
          report,
          {
            entity: "Organization",
            key: orgKey,
            op: existing.key && existing.leagueId ? (existing.foundationVersion === SPORTS_FOUNDATION_VERSION ? "reuse" : "update") : op === "reuse" && !existing.key ? "update" : "update",
            reason: "Reuse/align league CRM shell without touching notes/campaigns",
          },
          "organizations",
        );
        if (!options.dryRun) {
          await tx.organization.update({ where: { id: existing.id }, data: fill });
        }
      }
    }

    // Team organization shells
    for (const team of foundationTeams) {
      const orgKey = organizationKeyForTeam(team.key);
      const teamId = teamIdByKey.get(team.key);
      const marketId = marketIdByKey.get(team.marketKey);
      if (!teamId || !marketId) continue;

      const byKey = await tx.organization.findUnique({ where: { key: orgKey } });
      const byPrimary = options.dryRun
        ? null
        : await tx.organization.findFirst({ where: { primaryTeamId: teamId } });
      const byName = await tx.organization.findUnique({ where: { name: team.name } });

      if (byKey && byName && byKey.id !== byName.id) {
        pushAction(
          report,
          {
            entity: "Organization",
            key: orgKey,
            op: "conflict",
            reason: `Name "${team.name}" owned by different org than ${orgKey} — will not merge`,
          },
          "organizations",
        );
        continue;
      }
      if (byPrimary && byKey && byPrimary.id !== byKey.id) {
        pushAction(
          report,
          {
            entity: "Organization",
            key: orgKey,
            op: "conflict",
            reason: `primaryTeamId already on org ${byPrimary.id}`,
          },
          "organizations",
        );
        continue;
      }
      if (byName && byName.key && byName.key !== orgKey) {
        pushAction(
          report,
          {
            entity: "Organization",
            key: orgKey,
            op: "conflict",
            reason: `Existing org "${team.name}" has key ${byName.key}`,
          },
          "organizations",
        );
        continue;
      }

      const existing = byKey ?? byPrimary ?? byName;
      const lifecycle = team.lifecycleStatus as FranchiseLifecycleStatus;
      if (!existing) {
        pushAction(
          report,
          { entity: "Organization", key: orgKey, op: "create", reason: "Team CRM shell missing" },
          "organizations",
        );
        if (!options.dryRun) {
          await tx.organization.create({
            data: {
              key: orgKey,
              name: team.name,
              type: "TEAM",
              marketId,
              websiteUrl: team.websiteUrl,
              primaryTeamId: teamId.startsWith("dry-run") ? undefined : teamId,
              franchiseLifecycle: lifecycle,
              foundationVersion: SPORTS_FOUNDATION_VERSION,
              foundationSource: SPORTS_FOUNDATION_SOURCE,
              foundationVerifiedAt: verifiedAtDate(),
              teams: teamId.startsWith("dry-run") ? undefined : { connect: [{ id: teamId }] },
            },
          });
        }
      } else {
        if (existing.type !== "TEAM" && existing.type !== "OTHER" && existing.type !== "PARTNER") {
          pushAction(
            report,
            {
              entity: "Organization",
              key: orgKey,
              op: "conflict",
              reason: `Refusing to coerce org type ${existing.type} for team shell`,
            },
            "organizations",
          );
          continue;
        }
        const fill: Prisma.OrganizationUpdateInput = {};
        if (!existing.key) fill.key = orgKey;
        if (existing.type !== "TEAM") fill.type = "TEAM";
        if (!existing.primaryTeamId && !teamId.startsWith("dry-run")) {
          fill.primaryTeam = { connect: { id: teamId } };
        }
        if (!existing.marketId) fill.market = { connect: { id: marketId } };
        if (!existing.websiteUrl && team.websiteUrl) fill.websiteUrl = team.websiteUrl;
        fill.franchiseLifecycle = lifecycle;
        fill.foundationVersion = SPORTS_FOUNDATION_VERSION;
        fill.foundationSource = SPORTS_FOUNDATION_SOURCE;
        fill.foundationVerifiedAt = verifiedAtDate();
        pushAction(
          report,
          {
            entity: "Organization",
            key: orgKey,
            op: existing.key && existing.primaryTeamId ? "reuse" : "update",
            reason: "Reuse/align team CRM shell; notes/campaigns/contacts untouched",
          },
          "organizations",
        );
        if (!options.dryRun) {
          await tx.organization.update({
            where: { id: existing.id },
            data: {
              ...fill,
              teams: teamId.startsWith("dry-run") ? undefined : { connect: [{ id: teamId }] },
            },
          });
        }
      }
    }

    // Ensure KFAN keeps identity; optionally stamp a stable key if missing
    const kfan = await tx.organization.findFirst({ where: { name: "KFAN" } });
    if (kfan && !kfan.key) {
      report.reconciliations.push("KFAN organization present without key — leaving untouched (manual CRM)");
    }
  };

  if (options.dryRun) {
    await run(prisma);
  } else {
    await prisma.$transaction(async (tx) => run(tx), { timeout: 120_000 });
  }

  report.regression = await captureRegression(prisma);
  return report;
}

export function regressionUnchanged(
  before: FoundationSeedReport["regression"],
  after: FoundationSeedReport["regression"],
) {
  return (
    before.campaignName === after.campaignName &&
    before.campaignStatus === after.campaignStatus &&
    before.campaignBrandKeys.join(",") === after.campaignBrandKeys.join(",") &&
    before.meetingsScheduledTargetId === after.meetingsScheduledTargetId &&
    before.meetingsScheduledTargetValue === after.meetingsScheduledTargetValue &&
    before.contactCount === after.contactCount &&
    before.relationshipCount === after.relationshipCount &&
    before.activityCount === after.activityCount &&
    before.gophersTeamKeyPresent === after.gophersTeamKeyPresent
  );
}
