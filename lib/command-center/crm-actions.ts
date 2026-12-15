"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireCommandCenterUser } from "@/lib/auth/session";
import { createEnrichedContact, reassignContactOrganization, upsertProductInterest, warnContactDuplicates } from "@/lib/crm/contacts";
import { findOrganizationNameDuplicates } from "@/lib/crm/duplicates";
import { isClosedRelationshipStage } from "@/lib/crm/stages";
import { runFormAction } from "@/lib/growth/form-action";
import { relationshipOperatingGaps } from "@/lib/growth/relationships";
import { parseCentralInput } from "@/lib/growth/time";
import { prisma } from "@/lib/prisma";

const text = z.string().trim().min(1).max(500);
const optionalText = z.string().trim().max(5000).optional().transform((value) => value || null);

async function requireEditor() {
  const user = await requireCommandCenterUser();
  if (!new Set(["OWNER", "ADMIN", "EDITOR"]).has(user.role)) throw new Error("Forbidden");
  return user;
}

function ids(formData: FormData, key: string) {
  return formData.getAll(key).map(String).filter(Boolean);
}

async function audit(actorId: string, action: string, entityType: string, entityId: string, metadata?: Record<string, string | number | boolean | null>) {
  await prisma.auditEvent.create({ data: { actorId, action, entityType, entityId, metadata } });
}

function orgPath(organizationId: string) {
  return `/command-center/organizations/${organizationId}`;
}

function contactPath(contactId: string, edit = false) {
  return edit ? `/command-center/contacts/${contactId}?edit=1` : `/command-center/contacts/${contactId}`;
}

async function primaryRelationshipForContact(contactId: string, organizationId: string | null) {
  const existing = await prisma.relationship.findFirst({
    where: {
      contactId,
      ...(organizationId ? { organizationId } : {}),
    },
    orderBy: { updatedAt: "desc" },
  });
  return existing;
}

export async function createOrganizationPhaseB(formData: FormData) {
  await runFormAction("/command-center/organizations", async () => {
    const user = await requireEditor();
    const input = z
      .object({
        name: text,
        type: z.enum(["MEDIA", "TEAM", "CREATOR_NETWORK", "CREATOR", "PODCAST", "VENUE", "PARTNER", "AGENCY", "INVESTOR", "LEAGUE", "OTHER"]),
        marketId: optionalText,
        websiteUrl: optionalText,
        notes: optionalText,
        acknowledgeDuplicate: z.string().optional(),
      })
      .parse({
        name: formData.get("name"),
        type: formData.get("type"),
        marketId: formData.get("marketId"),
        websiteUrl: formData.get("websiteUrl"),
        notes: formData.get("notes"),
        acknowledgeDuplicate: String(formData.get("acknowledgeDuplicate") ?? ""),
      });

    const existing = await prisma.organization.findMany({ select: { id: true, name: true }, take: 5000 });
    const duplicates = findOrganizationNameDuplicates(input.name, existing);
    if (duplicates.length && input.acknowledgeDuplicate !== "yes") {
      throw new Error(
        `Possible duplicate organization: "${duplicates[0]?.name}". Re-submit with acknowledge duplicate checked — records are never silently merged.`,
      );
    }

    const organization = await prisma.organization.create({
      data: {
        name: input.name,
        type: input.type,
        marketId: input.marketId,
        websiteUrl: input.websiteUrl,
        notes: input.notes,
        relevantBrands: { connect: ids(formData, "brandIds").map((id) => ({ id })) },
      },
    });
    await audit(user.id, "organization.create", "Organization", organization.id);
    revalidatePath("/command-center/organizations");
    revalidatePath("/command-center/relationships");
    return { redirectTo: orgPath(organization.id), saved: "organization" };
  });
}

export async function createContactOnOrganization(organizationId: string, formData: FormData) {
  await runFormAction(orgPath(organizationId), async () => {
    const user = await requireEditor();
    const input = z
      .object({
        name: text,
        title: optionalText,
        department: optionalText,
        departmentCustom: optionalText,
        seniority: optionalText,
        email: optionalText,
        phone: optionalText,
        linkedInUrl: optionalText,
        informationSource: optionalText,
        notes: optionalText,
        preferences: optionalText,
        doNotContact: z.string().optional(),
        employmentStatus: optionalText,
        acknowledgeDuplicates: z.string().optional(),
      })
      .parse({
        name: formData.get("name"),
        title: formData.get("title"),
        department: formData.get("department"),
        departmentCustom: formData.get("departmentCustom"),
        seniority: formData.get("seniority"),
        email: formData.get("email"),
        phone: formData.get("phone"),
        linkedInUrl: formData.get("linkedInUrl"),
        informationSource: formData.get("informationSource"),
        notes: formData.get("notes"),
        preferences: formData.get("preferences"),
        doNotContact: String(formData.get("doNotContact") ?? ""),
        employmentStatus: formData.get("employmentStatus"),
        acknowledgeDuplicates: String(formData.get("acknowledgeDuplicates") ?? ""),
      });

    const department = input.departmentCustom || input.department;
    const result = await createEnrichedContact(
      prisma,
      {
        name: input.name,
        title: input.title,
        department,
        seniority: input.seniority,
        organizationId,
        email: input.email,
        phone: input.phone,
        linkedInUrl: input.linkedInUrl,
        informationSource: input.informationSource || "manual",
        lastVerifiedAt: new Date(),
        notes: input.notes,
        preferences: input.preferences,
        doNotContact: input.doNotContact === "on" || input.doNotContact === "true",
        employmentStatus: input.employmentStatus || "CURRENT",
      },
      { acknowledgeDuplicates: input.acknowledgeDuplicates === "yes" },
    );

    if (!result.ok) {
      const detail = result.warnings
        .map((warning) => `${warning.name} (${warning.reason}${warning.organizationName ? ` · ${warning.organizationName}` : ""})`)
        .join("; ");
      throw new Error(`Possible duplicate contact(s): ${detail}. Check “acknowledge duplicates” to create anyway — never silently merged.`);
    }

    await audit(user.id, "contact.create", "Contact", result.contact!.id, { organizationId });
    revalidatePath(orgPath(organizationId));
    revalidatePath("/command-center/relationships");
    revalidatePath("/command-center/contacts");
    revalidatePath(contactPath(result.contact!.id));
    return { redirectTo: contactPath(result.contact!.id, true), saved: "contact" };
  });
}

/** Directory create: same Contact model as org workspace create; redirects to contact edit for enrichment. */
export async function createContactFromDirectory(formData: FormData) {
  await runFormAction("/command-center/contacts", async () => {
    const user = await requireEditor();
    const organizationId = String(formData.get("organizationId") || "").trim();
    if (!organizationId) throw new Error("Organization is required");

    const input = z
      .object({
        name: text,
        title: optionalText,
        department: optionalText,
        departmentCustom: optionalText,
        email: optionalText,
        phone: optionalText,
        linkedInUrl: optionalText,
        notes: optionalText,
        acknowledgeDuplicates: z.string().optional(),
      })
      .parse({
        name: formData.get("name"),
        title: formData.get("title"),
        department: formData.get("department"),
        departmentCustom: formData.get("departmentCustom"),
        email: formData.get("email"),
        phone: formData.get("phone"),
        linkedInUrl: formData.get("linkedInUrl"),
        notes: formData.get("notes"),
        acknowledgeDuplicates: String(formData.get("acknowledgeDuplicates") ?? ""),
      });

    const organization = await prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true } });
    if (!organization) throw new Error("Organization not found");

    const department = input.departmentCustom || input.department;
    const result = await createEnrichedContact(
      prisma,
      {
        name: input.name,
        title: input.title,
        department,
        organizationId,
        email: input.email,
        phone: input.phone,
        linkedInUrl: input.linkedInUrl,
        informationSource: "manual",
        lastVerifiedAt: new Date(),
        notes: input.notes,
        employmentStatus: "CURRENT",
      },
      { acknowledgeDuplicates: input.acknowledgeDuplicates === "yes" },
    );

    if (!result.ok) {
      const detail = result.warnings
        .map((warning) => `${warning.name} (${warning.reason}${warning.organizationName ? ` · ${warning.organizationName}` : ""})`)
        .join("; ");
      throw new Error(`Possible duplicate contact(s): ${detail}. Check “acknowledge duplicates” to create anyway — never silently merged.`);
    }

    await audit(user.id, "contact.create", "Contact", result.contact!.id, { organizationId, source: "contacts-directory" });
    revalidatePath("/command-center/contacts");
    revalidatePath(orgPath(organizationId));
    revalidatePath("/command-center/relationships");
    revalidatePath(contactPath(result.contact!.id));
    return { redirectTo: contactPath(result.contact!.id, true), saved: "contact" };
  });
}

/**
 * Fast LinkedIn relationship entry: org + person + stage + optional prior communication.
 * Manual only — no scraping or automated messaging.
 */
export async function createFastLinkedInRelationship(formData: FormData) {
  const defaultReturn = "/command-center/organizations";
  await runFormAction(defaultReturn, async () => {
    const user = await requireEditor();
    const input = z
      .object({
        organizationId: text,
        name: text,
        title: optionalText,
        department: optionalText,
        departmentCustom: optionalText,
        linkedInUrl: optionalText,
        stage: z.string().trim().min(1),
        nextAction: optionalText,
        nextFollowUpAt: optionalText,
        priorActivityType: optionalText,
        priorActivitySummary: optionalText,
        priorActivityDirection: optionalText,
        campaignId: optionalText,
        acknowledgeDuplicates: z.string().optional(),
        returnTo: optionalText,
      })
      .parse({
        organizationId: formData.get("organizationId"),
        name: formData.get("name"),
        title: formData.get("title"),
        department: formData.get("department"),
        departmentCustom: formData.get("departmentCustom"),
        linkedInUrl: formData.get("linkedInUrl"),
        stage: formData.get("stage"),
        nextAction: formData.get("nextAction"),
        nextFollowUpAt: formData.get("nextFollowUpAt"),
        priorActivityType: formData.get("priorActivityType"),
        priorActivitySummary: formData.get("priorActivitySummary"),
        priorActivityDirection: formData.get("priorActivityDirection"),
        campaignId: formData.get("campaignId"),
        acknowledgeDuplicates: String(formData.get("acknowledgeDuplicates") ?? ""),
        returnTo: formData.get("returnTo"),
      });

    const department = input.departmentCustom || input.department;
    const stage = input.stage;
    const nextFollowUpAt = parseCentralInput(input.nextFollowUpAt);
    const nextAction = input.nextAction;
    if (!isClosedRelationshipStage(stage)) {
      const gaps = relationshipOperatingGaps({ stage, nextAction, nextFollowUpAt });
      if (gaps.length) throw new Error(gaps.join(". "));
    }

    const contactResult = await createEnrichedContact(
      prisma,
      {
        name: input.name,
        title: input.title,
        department,
        organizationId: input.organizationId,
        linkedInUrl: input.linkedInUrl,
        informationSource: "linkedin-manual",
        lastVerifiedAt: new Date(),
        employmentStatus: "CURRENT",
      },
      { acknowledgeDuplicates: input.acknowledgeDuplicates === "yes" },
    );
    if (!contactResult.ok) {
      throw new Error(
        `Possible duplicate contact(s): ${contactResult.warnings.map((w) => w.name).join(", ")}. Acknowledge duplicates to continue.`,
      );
    }

    if (contactResult.contact?.doNotContact) {
      throw new Error("Contact is marked do-not-contact");
    }

    const relationship = await prisma.relationship.create({
      data: {
        name: `${input.name} · outreach`,
        organizationId: input.organizationId,
        contactId: contactResult.contact!.id,
        ownerId: user.id,
        stage: stage as never,
        nextAction: isClosedRelationshipStage(stage) ? nextAction : nextAction!,
        nextFollowUpAt: isClosedRelationshipStage(stage) ? nextFollowUpAt : nextFollowUpAt!,
        lastOutreachAt: input.priorActivitySummary ? new Date() : null,
        campaignId: input.campaignId || null,
        campaignLinks: input.campaignId ? { create: [{ campaignId: input.campaignId }] } : undefined,
        relevantBrands: { connect: ids(formData, "brandIds").map((id) => ({ id })) },
      },
    });

    if (input.priorActivitySummary) {
      await prisma.relationshipActivity.create({
        data: {
          relationshipId: relationship.id,
          contactId: contactResult.contact!.id,
          campaignId: input.campaignId || null,
          type: (input.priorActivityType || "LINKEDIN") as never,
          direction: (input.priorActivityDirection || "OUTBOUND") as never,
          summary: input.priorActivitySummary,
          occurredAt: new Date(),
        },
      });
    }

    await audit(user.id, "relationship.fast_linkedin_create", "Relationship", relationship.id, {
      organizationId: input.organizationId,
      contactId: contactResult.contact!.id,
    });

    const returnTo = input.returnTo || orgPath(input.organizationId);
    revalidatePath(returnTo);
    revalidatePath("/command-center/relationships");
    revalidatePath(orgPath(input.organizationId));
    return { redirectTo: `/command-center/relationships/${relationship.id}`, saved: "relationship" };
  });
}

export async function updateContactEnrichment(contactId: string, formData: FormData) {
  const contact = await prisma.contact.findUnique({ where: { id: contactId } });
  if (!contact) throw new Error("Contact not found");
  const returnPath = contactPath(contactId);

  await runFormAction(returnPath, async () => {
    const user = await requireEditor();
    const input = z
      .object({
        name: text,
        title: optionalText,
        department: optionalText,
        departmentCustom: optionalText,
        seniority: optionalText,
        email: optionalText,
        phone: optionalText,
        linkedInUrl: optionalText,
        informationSource: optionalText,
        notes: optionalText,
        preferences: optionalText,
        doNotContact: z.string().optional(),
        employmentStatus: optionalText,
        organizationId: optionalText,
        lastVerifiedAt: optionalText,
      })
      .parse({
        name: formData.get("name"),
        title: formData.get("title"),
        department: formData.get("department"),
        departmentCustom: formData.get("departmentCustom"),
        seniority: formData.get("seniority"),
        email: formData.get("email"),
        phone: formData.get("phone"),
        linkedInUrl: formData.get("linkedInUrl"),
        informationSource: formData.get("informationSource"),
        notes: formData.get("notes"),
        preferences: formData.get("preferences"),
        doNotContact: String(formData.get("doNotContact") ?? ""),
        employmentStatus: formData.get("employmentStatus"),
        organizationId: formData.get("organizationId"),
        lastVerifiedAt: formData.get("lastVerifiedAt"),
      });

    const department = input.departmentCustom || input.department;
    const nextOrgId = input.organizationId;
    if (nextOrgId !== undefined && nextOrgId !== contact.organizationId) {
      await reassignContactOrganization(prisma, contactId, nextOrgId, { title: input.title, department });
    }

    await prisma.contact.update({
      where: { id: contactId },
      data: {
        name: input.name,
        title: input.title,
        department,
        seniority: (input.seniority || "UNKNOWN") as never,
        email: input.email,
        phone: input.phone,
        linkedInUrl: input.linkedInUrl,
        profileUrl: input.linkedInUrl || contact.profileUrl,
        informationSource: input.informationSource,
        notes: input.notes,
        preferences: input.preferences,
        doNotContact: input.doNotContact === "on" || input.doNotContact === "true",
        employmentStatus: (input.employmentStatus || contact.employmentStatus) as never,
        lastVerifiedAt: input.lastVerifiedAt ? new Date(input.lastVerifiedAt) : new Date(),
      },
    });

    await audit(user.id, "contact.update", "Contact", contactId);
    if (contact.organizationId) revalidatePath(orgPath(contact.organizationId));
    if (nextOrgId) revalidatePath(orgPath(nextOrgId));
    revalidatePath("/command-center/contacts");
    revalidatePath(contactPath(contactId));
    return { saved: "contact" };
  });
}

export async function upsertContactProductInterest(contactId: string, formData: FormData) {
  const contact = await prisma.contact.findUnique({ where: { id: contactId } });
  if (!contact) throw new Error("Contact not found");
  const returnPath = contactPath(contactId);
  await runFormAction(returnPath, async () => {
    const user = await requireEditor();
    if (contact.doNotContact) throw new Error("Contact is marked do-not-contact — product outreach should stop");
    const input = z
      .object({
        brandId: text,
        status: text,
        evidence: optionalText,
        notes: optionalText,
      })
      .parse({
        brandId: formData.get("brandId"),
        status: formData.get("status"),
        evidence: formData.get("evidence"),
        notes: formData.get("notes"),
      });
    await upsertProductInterest(prisma, { contactId, ...input });
    await audit(user.id, "contact.product_interest.upsert", "Contact", contactId, { brandId: input.brandId, status: input.status });
    if (contact.organizationId) revalidatePath(orgPath(contact.organizationId));
    revalidatePath("/command-center/contacts");
    revalidatePath(contactPath(contactId));
    return { saved: "product-interest" };
  });
}

/** Ensure a relationship exists for the contact, then update stage / next action / follow-up / campaigns. */
export async function updateContactRelationshipWorkspace(contactId: string, formData: FormData) {
  await runFormAction(contactPath(contactId), async () => {
    const user = await requireEditor();
    const contact = await prisma.contact.findUnique({ where: { id: contactId } });
    if (!contact?.organizationId) throw new Error("Contact must belong to an organization before relationship updates");

    const input = z
      .object({
        stage: text,
        nextAction: optionalText,
        nextFollowUpAt: optionalText,
        relationshipName: optionalText,
      })
      .parse({
        stage: formData.get("stage"),
        nextAction: formData.get("nextAction"),
        nextFollowUpAt: formData.get("nextFollowUpAt"),
        relationshipName: formData.get("relationshipName"),
      });

    const stage = input.stage;
    const nextFollowUpAt = parseCentralInput(input.nextFollowUpAt);
    const nextAction = input.nextAction;
    if (!isClosedRelationshipStage(stage)) {
      const gaps = relationshipOperatingGaps({ stage, nextAction, nextFollowUpAt });
      if (gaps.length) throw new Error(gaps.join(". "));
    }

    let relationship = await primaryRelationshipForContact(contactId, contact.organizationId);
    if (!relationship) {
      relationship = await prisma.relationship.create({
        data: {
          name: input.relationshipName || `${contact.name} · outreach`,
          organizationId: contact.organizationId,
          contactId,
          ownerId: user.id,
          stage: stage as never,
          nextAction: isClosedRelationshipStage(stage) ? nextAction : nextAction!,
          nextFollowUpAt: isClosedRelationshipStage(stage) ? nextFollowUpAt : nextFollowUpAt!,
        },
      });
      await audit(user.id, "relationship.create", "Relationship", relationship.id, { contactId, source: "contact-workspace" });
    } else {
      await prisma.relationship.update({
        where: { id: relationship.id },
        data: {
          stage: stage as never,
          nextAction: nextAction ?? relationship.nextAction,
          nextFollowUpAt: nextFollowUpAt ?? relationship.nextFollowUpAt,
        },
      });
      await audit(user.id, "relationship.stage", "Relationship", relationship.id, { contactId });
    }

    const campaignIds = ids(formData, "campaignIds");
    if (campaignIds.length) {
      await prisma.$transaction(
        campaignIds.map((campaignId) =>
          prisma.relationshipCampaign.upsert({
            where: { relationshipId_campaignId: { relationshipId: relationship!.id, campaignId } },
            update: {},
            create: { relationshipId: relationship!.id, campaignId, source: "CONTACT_WORKSPACE" },
          }),
        ),
      );
    }

    revalidatePath(contactPath(contactId));
    revalidatePath("/command-center/contacts");
    revalidatePath(orgPath(contact.organizationId));
    revalidatePath(`/command-center/relationships/${relationship.id}`);
    return { saved: "relationship" };
  });
}

export async function logContactCommunication(contactId: string, formData: FormData) {
  await runFormAction(contactPath(contactId), async () => {
    const user = await requireEditor();
    const contact = await prisma.contact.findUnique({ where: { id: contactId } });
    if (!contact?.organizationId) throw new Error("Contact must belong to an organization");

    const input = z
      .object({
        type: z.enum(["EMAIL", "DM", "CALL", "MEETING", "NOTE", "FOLLOW_UP", "LINKEDIN", "INTRODUCTION", "REFERRAL", "OTHER"]),
        direction: z.enum(["INBOUND", "OUTBOUND", "INTERNAL"]),
        summary: z.string().trim().min(1).max(5000),
        campaignId: optionalText,
        nextAction: optionalText,
        nextFollowUpAt: optionalText,
        stage: optionalText,
      })
      .parse({
        type: formData.get("type"),
        direction: formData.get("direction") || "OUTBOUND",
        summary: formData.get("summary"),
        campaignId: formData.get("campaignId"),
        nextAction: formData.get("nextAction"),
        nextFollowUpAt: formData.get("nextFollowUpAt"),
        stage: formData.get("stage"),
      });

    if (contact.doNotContact && input.direction === "OUTBOUND" && input.type !== "NOTE") {
      throw new Error("Contact is marked do-not-contact — outbound outreach is blocked");
    }

    let relationship = await primaryRelationshipForContact(contactId, contact.organizationId);
    if (!relationship) {
      const stage = input.stage || "IDENTIFIED";
      const nextFollowUpAt = parseCentralInput(input.nextFollowUpAt) ?? new Date(Date.now() + 7 * 86400000);
      const nextAction = input.nextAction || "Follow up";
      relationship = await prisma.relationship.create({
        data: {
          name: `${contact.name} · outreach`,
          organizationId: contact.organizationId,
          contactId,
          ownerId: user.id,
          stage: stage as never,
          nextAction,
          nextFollowUpAt,
        },
      });
    }

    const occurredAt = new Date();
    const nextFollowUpAt = parseCentralInput(input.nextFollowUpAt);
    await prisma.$transaction([
      prisma.relationshipActivity.create({
        data: {
          relationshipId: relationship.id,
          contactId,
          campaignId: input.campaignId || null,
          type: input.type,
          direction: input.direction,
          summary: input.summary,
          occurredAt,
        },
      }),
      prisma.relationship.update({
        where: { id: relationship.id },
        data: {
          lastOutreachAt: input.direction === "OUTBOUND" && input.type !== "NOTE" ? occurredAt : undefined,
          nextAction: input.nextAction ?? undefined,
          nextFollowUpAt: nextFollowUpAt ?? undefined,
          ...(input.stage ? { stage: input.stage as never } : {}),
        },
      }),
      ...(input.campaignId
        ? [
            prisma.relationshipCampaign.upsert({
              where: { relationshipId_campaignId: { relationshipId: relationship.id, campaignId: input.campaignId } },
              update: {},
              create: { relationshipId: relationship.id, campaignId: input.campaignId, source: "ACTIVITY" },
            }),
          ]
        : []),
    ]);

    await audit(user.id, "relationship.activity", "Relationship", relationship.id, { contactId, direction: input.direction });
    revalidatePath(contactPath(contactId));
    revalidatePath("/command-center/contacts");
    revalidatePath(orgPath(contact.organizationId));
    revalidatePath(`/command-center/relationships/${relationship.id}`);
    return { saved: "activity" };
  });
}

export async function previewContactDuplicatesAction(formData: FormData) {
  await requireEditor();
  const input = {
    name: String(formData.get("name") ?? ""),
    organizationId: String(formData.get("organizationId") ?? "") || null,
    email: String(formData.get("email") ?? "") || null,
    linkedInUrl: String(formData.get("linkedInUrl") ?? "") || null,
  };
  return warnContactDuplicates(prisma, input);
}

/** Convenience redirect used by org list search. */
export async function redirectToOrganization(formData: FormData) {
  const organizationId = String(formData.get("organizationId") ?? "").trim();
  if (!organizationId) redirect("/command-center/organizations");
  redirect(orgPath(organizationId));
}
