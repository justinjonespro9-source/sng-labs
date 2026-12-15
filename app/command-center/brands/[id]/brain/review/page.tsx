import Link from "next/link";
import { notFound } from "next/navigation";
import { FormNotice } from "@/components/command-center/form-notice";
import { buildBrandBrainApplyPreview } from "@/lib/command-center/brand-brain-apply";
import {
  applyApprovedBrandBrainAction,
  seedBrandBrainReviewAction,
  updateBrandBrainReviewDecisionAction,
} from "@/lib/command-center/brand-brain-review-actions";
import { brandBrainV2Proposals, isPriorityBrandKey } from "@/lib/command-center/brand-brain-v2-proposals";
import { requireCommandCenterUser } from "@/lib/auth/session";
import { canApplyBrandBrain, canEditGrowth } from "@/lib/growth/permissions";
import { prisma } from "@/lib/prisma";

const decisions = ["PENDING", "KEEP", "UPDATE", "REMOVE", "UNKNOWN", "APPROVED_FOR_WRITE", "REJECTED"] as const;

function decisionTone(decision: string) {
  if (decision === "APPLIED") return "text-[#87d2ac] border-[#87d2ac]/30";
  if (decision === "APPROVED_FOR_WRITE") return "text-[#f0bd65] border-[#f0bd65]/30";
  if (decision === "REJECTED") return "text-[#ec9a90] border-[#ec9a90]/30";
  return "text-[#b8d4c8] border-white/10";
}

export default async function BrandBrainReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const [{ id }, query, user] = await Promise.all([params, searchParams, requireCommandCenterUser()]);
  const brand = await prisma.brand.findUnique({
    where: { id },
    include: { brainFieldReviews: { orderBy: { fieldKey: "asc" } } },
  });
  if (!brand) notFound();
  const editable = canEditGrowth(user.role);
  const canApply = canApplyBrandBrain(user.role);
  const priority = isPriorityBrandKey(brand.key);
  const proposalCount = priority && isPriorityBrandKey(brand.key) ? brandBrainV2Proposals[brand.key].length : 0;
  const pendingCount = brand.brainFieldReviews.filter((row) => row.decision === "PENDING").length;
  const approvedCount = brand.brainFieldReviews.filter((row) => row.decision === "APPROVED_FOR_WRITE").length;
  const appliedCount = brand.brainFieldReviews.filter((row) => row.decision === "APPLIED" || row.appliedAt).length;
  const applyPreview = buildBrandBrainApplyPreview({
    brand,
    reviews: brand.brainFieldReviews.filter((row) => row.decision === "APPROVED_FOR_WRITE" || row.decision === "APPLIED" || row.appliedAt),
  });

  return (
    <div className="max-w-5xl">
      <Link href={`/command-center/brands/${brand.id}`} className="text-xs text-[#b8d4c8]">
        ← {brand.name} Brand Brain
      </Link>
      <div className="mt-5">
        <p className="text-[10px] uppercase tracking-[.16em] text-[#747976]">Brand Brain V2 owner review</p>
        <h1 className="mt-2 font-display text-3xl text-white">{brand.name}</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-[#8f9391]">
          Compare existing V1 values with proposals. Decisions are recorded for owner review only.{" "}
          <strong className="text-[#d4d7d5]">No decision writes Brand Brain fields.</strong> States:{" "}
          <span className="text-[#d4d7d5]">Pending review</span> → <span className="text-[#f0bd65]">Approved for write</span> →{" "}
          <span className="text-[#87d2ac]">Applied</span> (explicit apply only).
        </p>
      </div>
      <FormNotice saved={query.saved} error={query.error} />

      {!priority ? (
        <p className="mt-8 rounded-2xl border border-dashed border-white/10 p-8 text-sm text-[#8f9391]">
          Deferred / non-priority brands are excluded from V2 proposal seeding. Profiles remain intact.
        </p>
      ) : (
        <>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <p className="text-xs text-[#747976]">
              {brand.brainFieldReviews.length} review rows · {proposalCount} proposal fields · pending {pendingCount} · approved-for-write{" "}
              {approvedCount} · applied {appliedCount} · Brand Brain v{brand.brandBrainVersion ?? "—"}
            </p>
            {editable && (
              <form action={seedBrandBrainReviewAction.bind(null, brand.id)}>
                <button className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white">
                  {brand.brainFieldReviews.length ? "Refresh proposal rows (skip APPLIED)" : "Load Phase 1C/1D proposals into review"}
                </button>
              </form>
            )}
            <Link href={`/command-center/brands/${brand.id}/reality`} className="text-xs text-[#b8d4c8]">
              Product Reality →
            </Link>
            <Link href={`/command-center/brands/${brand.id}/growth`} className="text-xs text-[#b8d4c8]">
              Growth Brief →
            </Link>
          </div>

          {canApply && (
            <section className="mt-6 rounded-2xl border border-[#f0bd65]/25 bg-[#14110c] p-6">
              <p className="text-[10px] uppercase tracking-[.14em] text-[#f0bd65]">Explicit Brand Brain apply</p>
              <h2 className="mt-2 font-display text-xl text-white">Before / after preview</h2>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-[#8f9391]">
                Applies only <strong className="text-[#d4d7d5]">APPROVED_FOR_WRITE</strong> rows that are not stale. Pending, rejected, unknown, and
                already-applied rows stay unchanged. This never runs automatically when a decision is saved.
              </p>
              <div className="mt-4 space-y-3">
                {applyPreview.rows
                  .filter((row) => row.decision === "APPROVED_FOR_WRITE")
                  .map((row) => (
                    <article key={row.reviewId} className="rounded-xl border border-white/8 bg-[#101214] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm text-white">
                          {row.label} <span className="text-[#747976]">({row.fieldKey})</span>
                        </p>
                        <span className={`rounded-full border px-2.5 py-1 text-[10px] ${row.applyable ? "border-[#87d2ac]/30 text-[#87d2ac]" : "border-[#ec9a90]/30 text-[#ec9a90]"}`}>
                          {row.applyable ? "Ready" : row.blockReason}
                        </span>
                      </div>
                      <div className="mt-3 grid gap-3 lg:grid-cols-2">
                        <div>
                          <p className="text-[10px] uppercase tracking-[.12em] text-[#747976]">Before (current Brand)</p>
                          <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-[#d4d7d5]">{row.before || "—"}</p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase tracking-[.12em] text-[#747976]">After (proposed)</p>
                          <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-[#d4d7d5]">{row.after || "—"}</p>
                        </div>
                      </div>
                      {row.staleDetail && <p className="mt-2 whitespace-pre-wrap text-xs text-[#f0bd65]">{row.staleDetail}</p>}
                    </article>
                  ))}
                {!applyPreview.rows.some((row) => row.decision === "APPROVED_FOR_WRITE") && (
                  <p className="text-sm text-[#8f9391]">No APPROVED_FOR_WRITE rows yet. Mark decisions first; apply remains optional and explicit.</p>
                )}
              </div>
              {applyPreview.applyableCount > 0 && (
                <form action={applyApprovedBrandBrainAction.bind(null, brand.id)} className="mt-5 space-y-3">
                  {applyPreview.rows
                    .filter((row) => row.applyable)
                    .map((row) => (
                      <input key={row.reviewId} type="hidden" name="reviewId" value={row.reviewId} />
                    ))}
                  <label className="block text-xs text-[#747976]">
                    Type APPLY to confirm writing {applyPreview.applyableCount} field(s) onto Brand Brain v{(brand.brandBrainVersion ?? 0) + 1}
                    <input
                      name="confirmApply"
                      placeholder="APPLY"
                      className="mt-1 block w-full max-w-xs rounded-lg border border-white/10 bg-[#080a0b] px-3 py-2 text-sm text-white"
                      autoComplete="off"
                    />
                  </label>
                  <button className="rounded-lg bg-[#b8d4c8] px-4 py-2 text-xs font-semibold text-[#07100d]">Apply approved fields now</button>
                </form>
              )}
            </section>
          )}

          <section className="mt-6 space-y-4">
            {brand.brainFieldReviews.map((row) => (
              <article key={row.id} className="rounded-2xl border border-white/8 bg-[#101214] p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-[.14em] text-[#747976]">{row.fieldKey}</p>
                    <h2 className="mt-1 font-display text-lg text-white">{row.fieldKey}</h2>
                  </div>
                  <span className={`rounded-full border px-2.5 py-1 text-[10px] ${decisionTone(row.decision)}`}>{row.decision}</span>
                </div>
                <div className="mt-4 grid gap-4 lg:grid-cols-2">
                  <div>
                    <p className="text-[10px] uppercase tracking-[.12em] text-[#747976]">Existing</p>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#d4d7d5]">{row.existingValue || "—"}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-[.12em] text-[#747976]">Proposed</p>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#d4d7d5]">{row.proposedValue || "—"}</p>
                  </div>
                </div>
                <p className="mt-4 text-xs leading-5 text-[#8f9391]">
                  <span className="text-[#747976]">Reason:</span> {row.reason || "—"}
                </p>
                <p className="mt-2 text-xs leading-5 text-[#f0bd65]">
                  <span className="text-[#747976]">Verification:</span> {row.verificationDependency || "—"}
                </p>
                {row.appliedAt && (
                  <p className="mt-2 text-xs text-[#87d2ac]">
                    Applied {row.appliedAt.toISOString()} · Brand Brain v{row.appliedBrandVersion ?? "—"}
                  </p>
                )}
                {editable && row.decision !== "APPLIED" && !row.appliedAt && (
                  <form action={updateBrandBrainReviewDecisionAction.bind(null, row.id)} className="mt-4 flex flex-wrap items-end gap-2">
                    <label className="text-xs text-[#747976]">
                      Decision
                      <select name="decision" defaultValue={row.decision} className="mt-1 block rounded-lg border border-white/10 bg-[#080a0b] px-3 py-2 text-sm text-white">
                        {decisions.map((decision) => (
                          <option key={decision} value={decision}>
                            {decision}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white">Save decision</button>
                  </form>
                )}
              </article>
            ))}
            {!brand.brainFieldReviews.length && (
              <p className="rounded-2xl border border-dashed border-white/10 p-10 text-center text-sm text-[#8f9391]">
                No review rows yet. Load proposals to begin owner review without changing Brand Brain.
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
