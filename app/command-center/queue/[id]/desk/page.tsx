import Link from "next/link";
import { notFound } from "next/navigation";
import { Field, Select, SubmitButton } from "@/components/command-center/form-fields";
import { FormNotice } from "@/components/command-center/form-notice";
import { regenerateExecutionAction } from "@/lib/ai-lab/actions";
import { requireCommandCenterUser } from "@/lib/auth/session";
import { updateContentDraft, updateDraftStatus } from "@/lib/command-center/actions";
import { isSchedulableDestination } from "@/lib/growth/manual-publication";
import { canEditGrowth } from "@/lib/growth/permissions";
import { formatCentralDateTime, toCentralInputValue } from "@/lib/growth/time";
import { prisma } from "@/lib/prisma";
import { getBufferAvailability } from "@/lib/publishing/buffer/config";
import { evaluatePublishReadiness, isProviderLocked, loadDraftForPublishing, mediaFactsOf } from "@/lib/publishing/buffer/store";
import { isPublishPlatform, PLATFORM_RULES, textLength, validateMediaForPlatform } from "@/lib/publishing/platform-rules";
import { authorizePublicationAction, cancelPublicationAction, detachMediaAction, reconcilePublicationAction, registerAndAttachMediaAction, syncMetricsAction } from "@/lib/publishing/server-actions";

export const dynamic = "force-dynamic";

const card = "rounded-2xl border border-white/8 bg-[#101214] p-6";
const actionClass = "rounded-lg border border-white/12 px-3 py-2 text-xs text-[#d4d7d5]";

function providerLabel(state: string | null | undefined) {
  switch (state) {
    case "SUBMITTING": return "Submitting to Buffer";
    case "SUBMISSION_UNKNOWN": return "Submission unconfirmed — check status, do not resubmit";
    case "DRAFT": return "Draft in Buffer";
    case "SCHEDULED": return "Scheduled in Buffer";
    case "SENDING": return "Buffer is sending";
    case "SENT": return "Sent by Buffer";
    case "ERROR": return "Buffer reported an error";
    case "DELETED": return "Cancelled in Buffer";
    default: return "Not submitted";
  }
}

export default async function SocialDeskDraftPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const [{ id }, notice, user] = await Promise.all([params, searchParams, requireCommandCenterUser()]);
  const draft = await loadDraftForPublishing(prisma, id);
  if (!draft) notFound();
  const brand = draft.brandAngle.brand;
  const [destinations, approvalHistory] = await Promise.all([
    prisma.socialAccount.findMany({ where: { brandId: brand.id, lifecycleStatus: { in: ["KNOWN", "ACTIVE"] } }, orderBy: [{ platform: "asc" }] }),
    prisma.approval.findMany({ where: { draftId: draft.id }, include: { reviewer: { select: { name: true, email: true } } }, orderBy: { createdAt: "desc" }, take: 5 }),
  ]);
  const availability = getBufferAvailability();
  const readiness = await evaluatePublishReadiness(prisma, draft, availability);
  const publication = draft.publication;
  const locked = isProviderLocked(publication);
  const editable = canEditGrowth(user.role) && !locked && !["PUBLISHED", "ARCHIVED"].includes(draft.status);
  const isOwner = user.role === "OWNER";
  const platform = readiness.platform ?? (draft.socialAccount && isPublishPlatform(draft.socialAccount.platform) ? draft.socialAccount.platform : null);
  const rule = platform ? PLATFORM_RULES[platform] : null;
  const length = platform ? textLength(platform, readiness.text) : readiness.text.length;
  const latestApproval = approvalHistory[0];
  const metrics = Array.isArray(publication?.metrics) ? (publication?.metrics as Array<{ name: string; value: number; unit: string }>) : [];
  const returnTo = `/command-center/queue/${draft.id}/desk`;
  const bufferDestinations = destinations.filter((account) => account.publisherProvider === "BUFFER" && account.publisherVerifiedAt);
  const selectableDestinations = destinations.filter((account) => isSchedulableDestination(account, brand.id));
  const currentDestinationSelectable = selectableDestinations.some((account) => account.id === draft.socialAccountId);

  return <div className="max-w-5xl">
    <div className="flex flex-wrap gap-4 text-xs text-[#b8d4c8]">
      <Link href="/command-center/queue">← Content Queue</Link>
      <Link href={`/command-center/queue/${draft.id}/edit`}>Full editor</Link>
      <Link href={`/command-center/queue/${draft.id}/publish`}>Manual publishing</Link>
      <Link href="/command-center/social-accounts/buffer">Buffer channels</Link>
    </div>
    <p className="mt-5 text-[10px] uppercase tracking-[.16em] text-[#747976]">{brand.name} · {draft.status.replaceAll("_", " ")}</p>
    <h1 className="mt-2 font-display text-3xl text-white">Social Desk</h1>
    <p className="mt-2 text-sm text-[#8f9391]">Generate → attach media → review → approve → Owner authorizes → Buffer → published → engagement. Approval alone never publishes; any change after approval requires re-approval.</p>
    <FormNotice saved={notice.saved} error={notice.error} />

    <section className="mt-6 grid gap-4 sm:grid-cols-3">
      <div className="rounded-xl border border-white/8 bg-[#101214] p-4"><p className="text-[10px] uppercase tracking-[.14em] text-[#747976]">Approval</p><p className={`mt-2 text-sm ${readiness.approvalCurrent ? "text-[#87d2ac]" : "text-[#f0bd65]"}`}>{readiness.approvalCurrent ? "Approved — matches current content" : latestApproval?.decision === "APPROVED" ? "Stale — content changed after approval" : latestApproval ? latestApproval.decision.replaceAll("_", " ") : "Not reviewed"}</p><p className="mt-1 text-xs text-[#747976]">{latestApproval ? `${latestApproval.reviewer.name ?? latestApproval.reviewer.email ?? "Reviewer"} · ${formatCentralDateTime(latestApproval.createdAt)}` : "—"}</p></div>
      <div className="rounded-xl border border-white/8 bg-[#101214] p-4"><p className="text-[10px] uppercase tracking-[.14em] text-[#747976]">Publishing</p><p className="mt-2 text-sm text-white">{publication?.status === "PUBLISHED" ? "Published" : providerLabel(publication?.providerState)}</p><p className="mt-1 text-xs text-[#747976]">{publication?.scheduledFor ? `Due ${formatCentralDateTime(publication.scheduledFor)}` : publication?.provider === "BUFFER" ? `Attempt ${publication.attemptCount}` : "Live publishing needs Owner authorization"}</p></div>
      <div className="rounded-xl border border-white/8 bg-[#101214] p-4"><p className="text-[10px] uppercase tracking-[.14em] text-[#747976]">Destination</p><p className="mt-2 text-sm text-white">{draft.socialAccount ? `${draft.socialAccount.platform} ${draft.socialAccount.handle ?? ""}` : "None selected"}</p><p className="mt-1 text-xs text-[#747976]">{draft.socialAccount?.publisherVerifiedAt ? (draft.socialAccount.publishingEnabled ? "Buffer mapped · pilot publishing on" : "Buffer mapped · pilot publishing off") : "Not mapped to Buffer"}</p></div>
    </section>

    <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
      <section className={card}>
        <div className="flex items-center justify-between"><h2 className="text-sm font-semibold text-white">{rule ? `${rule.label} preview` : "Preview"}</h2>{rule && <span className={`text-xs ${length > rule.maxTextLength ? "text-[#ec9a90]" : "text-[#8f9391]"}`}>{length}/{rule.maxTextLength}{rule.weightedText ? " weighted" : ""}</span>}</div>
        <div className="mt-4 rounded-xl border border-white/10 bg-[#080a0b] p-4">
          <p className="text-xs font-semibold text-white">{brand.name} <span className="font-normal text-[#747976]">{draft.socialAccount?.handle ?? ""}</span></p>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#e4e6e5]">{readiness.text || <span className="text-[#747976]">(no caption)</span>}</p>
          {draft.media.length > 0 && <div className={`mt-3 grid gap-2 ${draft.media.length > 1 ? "grid-cols-2" : ""}`}>{draft.media.map(({ mediaAsset }) => mediaAsset.kind === "VIDEO"
            ? <video key={mediaAsset.id} src={mediaAsset.sourceUrl} controls preload="metadata" className="max-h-80 w-full rounded-lg bg-black" />
            // eslint-disable-next-line @next/next/no-img-element
            : <img key={mediaAsset.id} src={mediaAsset.sourceUrl} alt={mediaAsset.altText ?? ""} className="max-h-80 w-full rounded-lg object-cover" />)}</div>}
        </div>
        {rule && <p className="mt-3 text-xs text-[#747976]">{rule.generationGuidance}</p>}
        {draft.callToAction && <p className="mt-2 text-xs text-[#8f9391]">Planning CTA (not sent unless it is in the caption): {draft.callToAction}</p>}
        {draft.visualBrief && <p className="mt-1 text-xs text-[#747976]">Visual brief: {draft.visualBrief}</p>}

        {editable && <form action={updateContentDraft.bind(null, draft.id)} className="mt-5 space-y-3 border-t border-white/6 pt-5">
          <input type="hidden" name="returnTo" value={returnTo} />
          <input type="hidden" name="brandId" value={brand.id} />
          <input type="hidden" name="objective" value={draft.objective} />
          <input type="hidden" name="hook" value={draft.hook} />
          <input type="hidden" name="rationale" value={draft.rationale} />
          <input type="hidden" name="callToAction" value={draft.callToAction ?? ""} />
          <input type="hidden" name="visualBrief" value={draft.visualBrief ?? ""} />
          <input type="hidden" name="scheduledFor" value={toCentralInputValue(draft.scheduledFor)} />
          <label className="block text-xs text-[#8f9391]">Caption (exact text sent to Buffer)<textarea name="body" required rows={Math.min(14, Math.max(5, draft.body.split("\n").length + 2))} defaultValue={draft.body} className="mt-1 w-full rounded-lg border border-white/10 bg-[#080a0b] p-3 text-sm leading-6 text-white" /></label>
          <Select label="Destination" name="socialAccountId" defaultValue={currentDestinationSelectable ? draft.socialAccountId ?? "" : ""}><option value="">None</option>{selectableDestinations.map((account) => <option key={account.id} value={account.id}>{account.platform} {account.handle ?? account.displayName ?? ""}{account.publisherVerifiedAt ? " · Buffer" : ""}</option>)}</Select>
          {draft.socialAccountId && !currentDestinationSelectable && <p className="text-xs text-[#f0bd65]">The current destination is not connected or verified; saving clears it.</p>}
          {!bufferDestinations.length && <p className="text-xs text-[#f0bd65]">No Buffer-mapped destination for {brand.name} yet.</p>}
          <div className="flex items-center gap-3"><SubmitButton>Save caption & destination</SubmitButton>{["APPROVED", "READY"].includes(draft.status) && <span className="text-xs text-[#f0bd65]">Saving a change sends this back to review.</span>}</div>
        </form>}
        {locked && <p className="mt-4 text-xs text-[#f0bd65]">Editing is locked while Buffer holds this post. Cancel the Buffer post to make changes.</p>}
      </section>

      <div className="space-y-6">
        <section className={card}>
          <h2 className="text-sm font-semibold text-white">Media</h2>
          <ul className="mt-3 space-y-3">{draft.media.map(({ mediaAsset }) => {
            const errors = platform ? validateMediaForPlatform(platform, mediaFactsOf(mediaAsset)) : [];
            return <li key={mediaAsset.id} className="rounded-xl border border-white/8 p-3 text-xs">
              <p className="truncate text-white">{mediaAsset.fileName}</p>
              <p className="mt-1 text-[#8f9391]">{mediaAsset.mimeType} · {mediaAsset.width ?? "?"}×{mediaAsset.height ?? "?"}{mediaAsset.durationMs ? ` · ${(mediaAsset.durationMs / 1000).toFixed(1)}s` : ""}{mediaAsset.byteSize ? ` · ${(mediaAsset.byteSize / 1024 / 1024).toFixed(1)}MB` : ""}</p>
              {mediaAsset.altText && <p className="mt-1 text-[#747976]">Alt: {mediaAsset.altText}</p>}
              {errors.map((error) => <p key={error} className="mt-1 text-[#ec9a90]">{error}</p>)}
              {editable && <form action={detachMediaAction.bind(null, draft.id, mediaAsset.id)} className="mt-2"><button className="text-[#ec9a90] underline">Remove</button></form>}
            </li>;
          })}{!draft.media.length && <li className="text-xs text-[#747976]">No media attached.{rule?.requiresMedia ? ` ${rule.label} requires an image or video.` : ""}</li>}</ul>
          {editable && <form action={registerAndAttachMediaAction.bind(null, draft.id)} className="mt-4 space-y-3 border-t border-white/6 pt-4">
            <Field label="Public https image or video URL" name="url" type="url" required placeholder="https://…" />
            <Field label="Alt text (required for images on X/Instagram)" name="altText" />
            <Field label="Video title (optional)" name="title" />
            <label className="flex items-start gap-2 text-xs text-[#8f9391]"><input type="checkbox" name="rightsConfirmed" required className="mt-0.5" />{brand.name} owns or is licensed to publish this file.</label>
            <SubmitButton>Validate & attach</SubmitButton>
            <p className="text-[11px] text-[#747976]">The server downloads the file to check format, dimensions, duration and size. Buffer fetches it from this URL when the post is authorized.</p>
          </form>}
        </section>

        <section className={card}>
          <h2 className="text-sm font-semibold text-white">Review</h2>
          {canEditGrowth(user.role) && <div className="mt-3 flex flex-wrap gap-2">
            {(draft.status === "DRAFT" || draft.status === "REVISION_REQUESTED") && <form action={updateDraftStatus.bind(null, draft.id)}><input type="hidden" name="status" value="NEEDS_REVIEW" /><button className={actionClass}>Send to review</button></form>}
            {draft.status === "NEEDS_REVIEW" && <>
              <form action={updateDraftStatus.bind(null, draft.id)}><input type="hidden" name="status" value="APPROVED" /><button className="rounded-lg bg-[#b8d4c8] px-3 py-2 text-xs font-semibold text-[#07100c]">Approve this exact content</button></form>
              <details className="w-full rounded-lg border border-[#f0bd65]/30 px-3 py-2 text-xs text-[#f0bd65]"><summary className="cursor-pointer">Request revision</summary><form action={updateDraftStatus.bind(null, draft.id)} className="mt-2 space-y-2"><input type="hidden" name="status" value="REVISION_REQUESTED" /><textarea name="comment" required rows={3} className="w-full rounded-lg border border-white/10 bg-[#080a0b] p-2 text-xs text-white" /><button className={actionClass}>Send notes</button></form></details>
              <details className="w-full rounded-lg border border-[#ec7f72]/30 px-3 py-2 text-xs text-[#ec7f72]"><summary className="cursor-pointer">Reject</summary><form action={updateDraftStatus.bind(null, draft.id)} className="mt-2 space-y-2"><input type="hidden" name="status" value="REJECTED" /><textarea name="comment" rows={2} placeholder="Optional reason" className="w-full rounded-lg border border-white/10 bg-[#080a0b] p-2 text-xs text-white" /><button className={actionClass}>Confirm reject</button></form></details>
            </>}
            {draft.generationRun && !locked && draft.status !== "PUBLISHED" && <form action={regenerateExecutionAction.bind(null, draft.generationRun.id)}><button className={actionClass}>Regenerate with AI Lab</button></form>}
          </div>}
          <ul className="mt-4 space-y-1 text-[11px] text-[#747976]">{approvalHistory.map((item) => <li key={item.id}>{item.decision.replaceAll("_", " ")} · {item.reviewer.name ?? item.reviewer.email} · {formatCentralDateTime(item.createdAt)}{item.comment ? ` — ${item.comment}` : ""}</li>)}</ul>
        </section>
      </div>
    </div>

    <section className={`mt-6 ${card}`}>
      <h2 className="text-sm font-semibold text-white">Publication gate</h2>
      {readiness.blocks.length ? <ul className="mt-3 space-y-1 text-xs text-[#f0bd65]">{readiness.blocks.map((block) => <li key={block}>• {block}</li>)}</ul> : <p className="mt-3 text-xs text-[#87d2ac]">All checks pass for this exact content.</p>}
      {readiness.warnings.length > 0 && <ul className="mt-2 space-y-1 text-xs text-[#8f9391]">{readiness.warnings.map((warning) => <li key={warning}>⚠ {warning}</li>)}</ul>}
      {isOwner && readiness.blocks.length === 0 && <form action={authorizePublicationAction.bind(null, draft.id)} className="mt-5 grid gap-4 rounded-xl border border-[#b8d4c8]/25 p-4 sm:grid-cols-2">
        <Select label="When" name="mode" defaultValue="schedule"><option value="schedule">Schedule for a specific time</option><option value="queue">Add to Buffer queue (next slot)</option><option value="now">Publish now</option></Select>
        <Field label="Scheduled time (CT, for scheduled posts)" name="dueAt" type="datetime-local" />
        <label className="flex items-start gap-2 text-xs text-[#d4d7d5] sm:col-span-2"><input type="checkbox" name="authorize" className="mt-0.5" />I authorize live publication of exactly this approved content to {draft.socialAccount?.platform} {draft.socialAccount?.handle ?? ""} via Buffer.</label>
        <Field label='Type "PUBLISH" to confirm' name="confirm" autoComplete="off" />
        <div className="self-end"><SubmitButton>Authorize & send to Buffer</SubmitButton></div>
      </form>}
      {!isOwner && readiness.blocks.length === 0 && <p className="mt-3 text-xs text-[#747976]">Ready for Owner authorization.</p>}
    </section>

    {publication?.provider === "BUFFER" && <section className={`mt-6 ${card}`}>
      <h2 className="text-sm font-semibold text-white">Buffer status</h2>
      <dl className="mt-3 grid gap-2 text-xs text-[#d4d7d5] sm:grid-cols-3">
        <div><dt className="text-[#747976]">State</dt><dd>{providerLabel(publication.providerState)}{publication.providerStatusRaw ? ` (${publication.providerStatusRaw})` : ""}</dd></div>
        <div><dt className="text-[#747976]">Authorized</dt><dd>{formatCentralDateTime(publication.authorizedAt)}</dd></div>
        <div><dt className="text-[#747976]">Last checked</dt><dd>{formatCentralDateTime(publication.lastSyncedAt)}</dd></div>
        {publication.providerSchedulingType === "notification" && <div className="sm:col-span-3 text-[#f0bd65]">Notification post: Buffer reminds the account owner to post from the mobile app. It counts as published only after it is marked published in Buffer.</div>}
        {publication.lastProviderError && <div className="sm:col-span-3 text-[#ec9a90]">Last error: {publication.lastProviderError}</div>}
        {publication.publishedAt && <div><dt className="text-[#747976]">Published</dt><dd>{formatCentralDateTime(publication.publishedAt)}</dd></div>}
        {publication.platformUrl && <div className="sm:col-span-2"><dt className="text-[#747976]">Live post</dt><dd><a href={publication.platformUrl} target="_blank" rel="noreferrer" className="break-all text-[#b8d4c8] underline">{publication.platformUrl}</a></dd></div>}
      </dl>
      {canEditGrowth(user.role) && availability.canConnect && <div className="mt-4 flex flex-wrap gap-2">
        <form action={reconcilePublicationAction.bind(null, draft.id, publication.id)}><button className={actionClass}>Check Buffer status</button></form>
        {publication.status === "PUBLISHED" && <form action={syncMetricsAction.bind(null, draft.id, publication.id)}><button className={actionClass}>Refresh engagement</button></form>}
        {isOwner && ["DRAFT", "SCHEDULED", "ERROR"].includes(publication.providerState ?? "") && publication.status !== "PUBLISHED" && <form action={cancelPublicationAction.bind(null, draft.id, publication.id)}><button className="rounded-lg border border-[#ec7f72]/30 px-3 py-2 text-xs text-[#ec7f72]">Cancel Buffer post</button></form>}
      </div>}
      {metrics.length > 0 && <div className="mt-4 grid gap-2 sm:grid-cols-4">{metrics.map((metric) => <div key={metric.name} className="rounded-lg border border-white/8 p-3"><p className="text-[10px] uppercase tracking-[.12em] text-[#747976]">{metric.name}</p><p className="mt-1 text-lg text-white">{metric.unit === "percentage" ? `${metric.value}%` : metric.value.toLocaleString()}</p></div>)}<p className="text-[11px] text-[#747976] sm:col-span-4">Buffer metrics as of {formatCentralDateTime(publication.metricsUpdatedAt)}. Scorecards still use reviewed measurements.</p></div>}
    </section>}
  </div>;
}
