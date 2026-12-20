"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireCommandCenterUser } from "@/lib/auth/session";
import { runFormAction } from "@/lib/growth/form-action";
import { parseCentralInput } from "@/lib/growth/time";
import { prisma } from "@/lib/prisma";
import { BufferAdapter } from "@/lib/publishing/buffer/adapter";
import { BufferClient } from "@/lib/publishing/buffer/client";
import { requireBufferApiKey } from "@/lib/publishing/buffer/config";
import { authorizeAndSubmit, cancelSubmission, mapPilotChannel, reconcilePublication, setPilotPublishingEnabled, syncPublicationMetrics, unmapPilotChannel, type ScheduleChoice } from "@/lib/publishing/buffer/store";
import { attachMediaToDraft, detachMediaFromDraft, registerMediaFromUrl } from "@/lib/publishing/media-store";

const SOCIAL_ACCOUNTS_PATH = "/command-center/social-accounts/buffer";

async function requireOwner() {
  const user = await requireCommandCenterUser();
  if (user.role !== "OWNER") throw new Error("Only the Owner can change Buffer mappings or authorize publication during the pilot");
  return user;
}

async function requireEditor() {
  const user = await requireCommandCenterUser();
  if (!new Set(["OWNER", "ADMIN", "EDITOR"]).has(user.role)) throw new Error("Forbidden");
  return user;
}

function bufferAdapter() {
  return new BufferAdapter(new BufferClient({ apiKey: requireBufferApiKey() }));
}

function deskPath(draftId: string) {
  return `/command-center/queue/${draftId}/desk`;
}

function revalidateDesk(draftId: string) {
  revalidatePath(deskPath(draftId));
  revalidatePath("/command-center/queue");
}

export async function mapBufferChannelAction(socialAccountId: string, formData: FormData) {
  await runFormAction(SOCIAL_ACCOUNTS_PATH, async () => {
    const user = await requireOwner();
    const bufferChannelId = z.string().trim().min(1).max(100).parse(formData.get("bufferChannelId"));
    await mapPilotChannel(prisma, bufferAdapter(), { socialAccountId, bufferChannelId, actorId: user.id });
    revalidatePath(SOCIAL_ACCOUNTS_PATH);
    return { saved: "mapped" };
  });
}

export async function unmapBufferChannelAction(socialAccountId: string) {
  await runFormAction(SOCIAL_ACCOUNTS_PATH, async () => {
    const user = await requireOwner();
    await unmapPilotChannel(prisma, { socialAccountId, actorId: user.id });
    revalidatePath(SOCIAL_ACCOUNTS_PATH);
    return { saved: "unmapped" };
  });
}

export async function setPilotPublishingAction(socialAccountId: string, formData: FormData) {
  await runFormAction(SOCIAL_ACCOUNTS_PATH, async () => {
    const user = await requireOwner();
    const enabled = formData.get("enabled") === "true";
    await setPilotPublishingEnabled(prisma, { socialAccountId, enabled, actorId: user.id });
    revalidatePath(SOCIAL_ACCOUNTS_PATH);
    return { saved: enabled ? "enabled" : "disabled" };
  });
}

export async function registerAndAttachMediaAction(draftId: string, formData: FormData) {
  await runFormAction(deskPath(draftId), async () => {
    const user = await requireEditor();
    const input = z.object({ url: z.string().trim().url().max(2000), altText: z.string().trim().max(1000).optional(), title: z.string().trim().max(150).optional() }).parse({
      url: formData.get("url"),
      altText: String(formData.get("altText") ?? "") || undefined,
      title: String(formData.get("title") ?? "") || undefined,
    });
    const draft = await prisma.contentDraft.findUnique({ where: { id: draftId }, select: { brandAngle: { select: { brandId: true } } } });
    if (!draft) throw new Error("Content not found");
    const asset = await registerMediaFromUrl(prisma, { url: input.url, brandId: draft.brandAngle.brandId, altText: input.altText ?? null, title: input.title ?? null, rightsConfirmed: formData.get("rightsConfirmed") === "on", actorId: user.id });
    await attachMediaToDraft(prisma, { draftId, mediaAssetId: asset.id, actorId: user.id });
    revalidateDesk(draftId);
    return { saved: "media" };
  });
}

export async function detachMediaAction(draftId: string, mediaAssetId: string) {
  await runFormAction(deskPath(draftId), async () => {
    const user = await requireEditor();
    await detachMediaFromDraft(prisma, { draftId, mediaAssetId, actorId: user.id });
    revalidateDesk(draftId);
    return { saved: "media-removed" };
  });
}

function parseSchedule(formData: FormData): ScheduleChoice {
  const mode = z.enum(["queue", "schedule", "now"]).parse(formData.get("mode"));
  if (mode !== "schedule") return { mode };
  const dueAt = parseCentralInput(formData.get("dueAt"));
  if (!dueAt) throw new Error("Choose a scheduled time");
  return { mode, dueAt };
}

/** Owner-only, per-post live authorization. Approval alone never reaches this path. */
export async function authorizePublicationAction(draftId: string, formData: FormData) {
  await runFormAction(deskPath(draftId), async () => {
    const user = await requireOwner();
    if (formData.get("authorize") !== "on") throw new Error("Tick the authorization box to publish this exact content");
    if (String(formData.get("confirm") ?? "").trim() !== "PUBLISH") throw new Error("Type PUBLISH to confirm live publication");
    const result = await authorizeAndSubmit(prisma, bufferAdapter(), { draftId, actorId: user.id, schedule: parseSchedule(formData) });
    revalidateDesk(draftId);
    if (result.outcome === "FAILED") throw new Error(`Buffer rejected the post: ${result.error}. Nothing was published; fix the issue and authorize again.`);
    if (result.outcome === "UNKNOWN") throw new Error(`Buffer did not confirm the submission (${result.error}). Do not resubmit; use "Check Buffer status" to reconcile.`);
    return { saved: "submitted" };
  });
}

export async function reconcilePublicationAction(draftId: string, publicationId: string) {
  await runFormAction(deskPath(draftId), async () => {
    const user = await requireEditor();
    const outcome = await reconcilePublication(prisma, bufferAdapter(), { publicationId, actorId: user.id });
    revalidateDesk(draftId);
    return { saved: `status-${outcome.toLowerCase()}` };
  });
}

export async function syncMetricsAction(draftId: string, publicationId: string) {
  await runFormAction(deskPath(draftId), async () => {
    const user = await requireEditor();
    await syncPublicationMetrics(prisma, bufferAdapter(), { publicationId, actorId: user.id });
    revalidateDesk(draftId);
    return { saved: "metrics" };
  });
}

export async function cancelPublicationAction(draftId: string, publicationId: string) {
  await runFormAction(deskPath(draftId), async () => {
    const user = await requireOwner();
    await cancelSubmission(prisma, bufferAdapter(), { publicationId, actorId: user.id });
    revalidateDesk(draftId);
    return { saved: "cancelled" };
  });
}
