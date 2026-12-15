"use server";

import type { ProductReadiness } from "@prisma/client";
import { requireCommandCenterUser } from "@/lib/auth/session";
import { runFormAction } from "@/lib/growth/form-action";
import { assertCanEditGrowth } from "@/lib/growth/permissions";
import { parseCentralInput } from "@/lib/growth/time";
import { prisma } from "@/lib/prisma";
import { approveProductReality, archiveProductRealityDraft, createProductRealityDraft, updateProductRealityDraft } from "./store";
import { parseDestinationsText, type ProductRealityContent } from "./types";
import { revalidatePath } from "next/cache";

async function requireEditor() {
  const user = await requireCommandCenterUser();
  assertCanEditGrowth(user.role);
  return user;
}

function lines(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").split("\n").map((value) => value.trim()).filter(Boolean);
}

function str(formData: FormData, key: string) {
  const value = String(formData.get(key) ?? "").trim();
  return value || null;
}

function realityContent(formData: FormData): ProductRealityContent {
  const readiness = String(formData.get("readiness") ?? "DEVELOPMENT") as ProductReadiness;
  return {
    readiness,
    verifiedCapabilities: lines(formData, "verifiedCapabilities"),
    knownLimitations: lines(formData, "knownLimitations"),
    proposedFutureCapabilities: lines(formData, "proposedFutureCapabilities"),
    unverifiedClaims: lines(formData, "unverifiedClaims"),
    publicParticipationAvailable: formData.get("publicParticipationAvailable") === "on",
    publicParticipationNotes: str(formData, "publicParticipationNotes"),
    verifiedDestinations: parseDestinationsText(String(formData.get("verifiedDestinations") ?? "")),
    approvedCtas: lines(formData, "approvedCtas"),
    trustedDataSources: lines(formData, "trustedDataSources"),
    verifiedAt: parseCentralInput(formData.get("verifiedAt")),
    notes: str(formData, "notes"),
  };
}

function revalidate(brandId: string) {
  revalidatePath(`/command-center/brands/${brandId}`);
  revalidatePath(`/command-center/brands/${brandId}/reality`);
  revalidatePath(`/command-center/brands/${brandId}/brain/review`);
}

export async function createProductRealityAction(brandId: string, formData: FormData) {
  const returnTo = `/command-center/brands/${brandId}/reality`;
  await runFormAction(returnTo, async () => {
    const user = await requireEditor();
    const brand = await prisma.brand.findUnique({ where: { id: brandId }, select: { id: true } });
    if (!brand) throw new Error("Brand not found");
    const row = await createProductRealityDraft(prisma, { brandId, actorId: user.id, content: realityContent(formData) });
    revalidate(brandId);
    return { redirectTo: `${returnTo}?reality=${row.id}`, saved: "draft" };
  });
}

export async function updateProductRealityAction(realityId: string, formData: FormData) {
  const current = await prisma.brandProductReality.findUnique({ where: { id: realityId }, select: { brandId: true } });
  const returnTo = current ? `/command-center/brands/${current.brandId}/reality?reality=${realityId}` : "/command-center/brands";
  await runFormAction(returnTo, async () => {
    const user = await requireEditor();
    if (!current) throw new Error("Product Reality not found");
    await updateProductRealityDraft(prisma, { realityId, actorId: user.id, content: realityContent(formData) });
    revalidate(current.brandId);
  });
}

export async function approveProductRealityAction(realityId: string) {
  const current = await prisma.brandProductReality.findUnique({ where: { id: realityId }, select: { brandId: true } });
  const returnTo = current ? `/command-center/brands/${current.brandId}/reality?reality=${realityId}` : "/command-center/brands";
  await runFormAction(returnTo, async () => {
    const user = await requireEditor();
    await approveProductReality(prisma, { realityId, actorId: user.id });
    if (current) revalidate(current.brandId);
    return { saved: "approved" };
  });
}

export async function archiveProductRealityAction(realityId: string) {
  const current = await prisma.brandProductReality.findUnique({ where: { id: realityId }, select: { brandId: true } });
  const returnTo = current ? `/command-center/brands/${current.brandId}/reality` : "/command-center/brands";
  await runFormAction(returnTo, async () => {
    const user = await requireEditor();
    await archiveProductRealityDraft(prisma, { realityId, actorId: user.id });
    if (current) revalidate(current.brandId);
  });
}

export async function reviseProductRealityAction(realityId: string) {
  const source = await prisma.brandProductReality.findUnique({ where: { id: realityId } });
  const returnTo = source ? `/command-center/brands/${source.brandId}/reality` : "/command-center/brands";
  await runFormAction(returnTo, async () => {
    const user = await requireEditor();
    if (!source) throw new Error("Product Reality not found");
    const row = await createProductRealityDraft(prisma, {
      brandId: source.brandId,
      actorId: user.id,
      content: {
        readiness: source.readiness,
        verifiedCapabilities: source.verifiedCapabilities,
        knownLimitations: source.knownLimitations,
        proposedFutureCapabilities: source.proposedFutureCapabilities,
        unverifiedClaims: source.unverifiedClaims,
        publicParticipationAvailable: source.publicParticipationAvailable,
        publicParticipationNotes: source.publicParticipationNotes,
        verifiedDestinations: Array.isArray(source.verifiedDestinations) ? source.verifiedDestinations as never : [],
        approvedCtas: source.approvedCtas,
        trustedDataSources: source.trustedDataSources,
        verifiedAt: source.verifiedAt,
        notes: source.notes,
      },
    });
    revalidate(source.brandId);
    return { redirectTo: `${returnTo}?reality=${row.id}`, saved: "draft" };
  });
}
