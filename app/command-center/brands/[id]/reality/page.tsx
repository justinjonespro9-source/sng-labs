import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/command-center/confirm-button";
import { FormNotice } from "@/components/command-center/form-notice";
import { ProductRealityForm } from "@/components/command-center/product-reality-form";
import { requireCommandCenterUser } from "@/lib/auth/session";
import { canEditGrowth } from "@/lib/growth/permissions";
import { formatCentralDate, formatCentralDateTime } from "@/lib/growth/time";
import { approveProductRealityAction, archiveProductRealityAction, createProductRealityAction, reviseProductRealityAction, updateProductRealityAction } from "@/lib/product-reality/server-actions";
import { destinationsToText, parseDestinations, productReadinessLabels } from "@/lib/product-reality/types";
import { prisma } from "@/lib/prisma";

const statusTone: Record<string, string> = { CURRENT: "text-[#87d2ac] border-[#87d2ac]/30", DRAFT: "text-[#f0bd65] border-[#f0bd65]/30", SUPERSEDED: "text-[#8f9391] border-white/10", ARCHIVED: "text-[#666] border-white/10" };

export default async function BrandProductRealityPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ reality?: string; saved?: string; error?: string }> }) {
  const [{ id }, query, user] = await Promise.all([params, searchParams, requireCommandCenterUser()]);
  const brand = await prisma.brand.findUnique({
    where: { id },
    include: { productRealities: { include: { createdBy: true, approvedBy: true }, orderBy: { revision: "desc" } } },
  });
  if (!brand) notFound();
  const editable = canEditGrowth(user.role);
  const current = brand.productRealities.find((row) => row.status === "CURRENT") ?? null;
  const selected = query.reality ? brand.productRealities.find((row) => row.id === query.reality) ?? null : brand.productRealities.find((row) => row.status === "DRAFT") ?? null;
  const shown = selected ?? current;

  return (
    <div className="max-w-5xl">
      <Link href={`/command-center/brands/${brand.id}`} className="text-xs text-[#b8d4c8]">← {brand.name} Brand Brain</Link>
      <div className="mt-5">
        <p className="text-[10px] uppercase tracking-[.16em] text-[#747976]">Product Reality</p>
        <h1 className="mt-2 font-display text-3xl text-white">{brand.name}</h1>
        <p className="mt-2 max-w-3xl text-sm text-[#8f9391]">Verified capabilities, limitations, destinations and CTAs. Only an approved CURRENT revision is treated as marketing fact. DRAFT never drives public CTAs. A website URL alone does not establish availability.</p>
      </div>
      <FormNotice saved={query.saved} error={query.error} />

      <section className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-white/8 bg-[#101214] p-5">
          <p className="text-[10px] uppercase tracking-[.14em] text-[#747976]">CURRENT (verified)</p>
          {current ? (
            <>
              <p className="mt-2 text-lg text-white">{productReadinessLabels[current.readiness]} · r{current.revision}</p>
              <p className="mt-1 text-xs text-[#747976]">Verified {formatCentralDate(current.verifiedAt)} · approved {formatCentralDateTime(current.approvedAt)}</p>
            </>
          ) : (
            <p className="mt-2 text-sm text-[#747976]">No CURRENT Product Reality. Generation will not treat destinations or participation as verified.</p>
          )}
        </div>
        <div className="rounded-2xl border border-white/8 bg-[#101214] p-5">
          <p className="text-[10px] uppercase tracking-[.14em] text-[#747976]">Draft status</p>
          <p className="mt-2 text-sm text-[#d4d7d5]">{brand.productRealities.some((row) => row.status === "DRAFT") ? "A DRAFT exists for owner editing. It is not verified fact until approved." : "No open draft."}</p>
        </div>
      </section>

      {shown && (
        <section className="mt-6 rounded-2xl border border-white/8 bg-[#101214] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-xl text-white">Revision {shown.revision} <span className={`ml-2 rounded-full border px-2 py-0.5 align-middle text-[10px] ${statusTone[shown.status]}`}>{shown.status}</span></h2>
            <div className="flex flex-wrap gap-2">
              {editable && shown.status !== "DRAFT" && <form action={reviseProductRealityAction.bind(null, shown.id)}><button className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white">Start new revision from r{shown.revision}</button></form>}
              {editable && shown.status === "DRAFT" && (
                <>
                  <form action={approveProductRealityAction.bind(null, shown.id)}><ConfirmButton confirmation="Approve as CURRENT Product Reality? Only then will generation treat these capabilities/destinations as verified." className="rounded-lg bg-[#b8d4c8] px-3 py-2 text-xs font-semibold text-[#07100c]">Approve as CURRENT</ConfirmButton></form>
                  <form action={archiveProductRealityAction.bind(null, shown.id)}><ConfirmButton confirmation="Archive this draft?" className="rounded-lg border border-white/10 px-3 py-2 text-xs text-[#8f9391]">Archive draft</ConfirmButton></form>
                </>
              )}
            </div>
          </div>
          <dl className="mt-5 grid gap-4 sm:grid-cols-2">
            <div><dt className="text-[10px] uppercase tracking-[.12em] text-[#747976]">Readiness</dt><dd className="mt-1 text-sm text-white">{productReadinessLabels[shown.readiness]}</dd></div>
            <div><dt className="text-[10px] uppercase tracking-[.12em] text-[#747976]">Public participation</dt><dd className="mt-1 text-sm text-white">{shown.publicParticipationAvailable ? "Available" : "Not available"}</dd></div>
            <div><dt className="text-[10px] uppercase tracking-[.12em] text-[#747976]">Verified capabilities</dt><dd className="mt-1 whitespace-pre-wrap text-sm text-[#d4d7d5]">{shown.verifiedCapabilities.join("\n") || "—"}</dd></div>
            <div><dt className="text-[10px] uppercase tracking-[.12em] text-[#747976]">Known limitations</dt><dd className="mt-1 whitespace-pre-wrap text-sm text-[#d4d7d5]">{shown.knownLimitations.join("\n") || "—"}</dd></div>
            <div><dt className="text-[10px] uppercase tracking-[.12em] text-[#747976]">Proposed future (not verified)</dt><dd className="mt-1 whitespace-pre-wrap text-sm text-[#f0bd65]">{shown.proposedFutureCapabilities.join("\n") || "—"}</dd></div>
            <div><dt className="text-[10px] uppercase tracking-[.12em] text-[#747976]">Unverified / unknown</dt><dd className="mt-1 whitespace-pre-wrap text-sm text-[#f0bd65]">{shown.unverifiedClaims.join("\n") || "—"}</dd></div>
            <div className="sm:col-span-2"><dt className="text-[10px] uppercase tracking-[.12em] text-[#747976]">Verified destinations</dt><dd className="mt-1 whitespace-pre-wrap text-sm text-[#d4d7d5]">{destinationsToText(parseDestinations(shown.verifiedDestinations)) || "—"}</dd></div>
            <div><dt className="text-[10px] uppercase tracking-[.12em] text-[#747976]">Approved CTAs</dt><dd className="mt-1 whitespace-pre-wrap text-sm text-[#d4d7d5]">{shown.approvedCtas.join("\n") || "—"}</dd></div>
            <div><dt className="text-[10px] uppercase tracking-[.12em] text-[#747976]">Trusted sources</dt><dd className="mt-1 whitespace-pre-wrap text-sm text-[#d4d7d5]">{shown.trustedDataSources.join("\n") || "—"}</dd></div>
          </dl>
          {editable && shown.status === "DRAFT" && (
            <details className="mt-6 rounded-xl border border-white/8 p-4" open>
              <summary className="cursor-pointer text-xs text-[#b8d4c8]">Edit draft</summary>
              <div className="mt-4"><ProductRealityForm action={updateProductRealityAction.bind(null, shown.id)} reality={shown} submitLabel="Save draft" /></div>
            </details>
          )}
        </section>
      )}

      {editable && !brand.productRealities.some((row) => row.status === "DRAFT") && (
        <details className="mt-6 rounded-2xl border border-white/8 bg-[#101214] p-6" open={!brand.productRealities.length}>
          <summary className="cursor-pointer font-display text-lg text-white">+ New Product Reality draft</summary>
          <div className="mt-5"><ProductRealityForm action={createProductRealityAction.bind(null, brand.id)} submitLabel="Save draft" /></div>
        </details>
      )}

      <section className="mt-8">
        <h2 className="font-display text-lg text-white">Revision history</h2>
        <ul className="mt-3 space-y-2">
          {brand.productRealities.map((row) => (
            <li key={row.id}>
              <Link href={`/command-center/brands/${brand.id}/reality?reality=${row.id}`} className={`block rounded-xl border bg-[#101214] p-3 text-sm hover:border-[#b8d4c8]/30 ${row.id === shown?.id ? "border-[#b8d4c8]/40" : "border-white/8"}`}>
                <span className="text-white">r{row.revision} · {productReadinessLabels[row.readiness]}</span>
                <span className={`ml-1 rounded-full border px-2 py-0.5 text-[10px] ${statusTone[row.status]}`}>{row.status}</span>
                <small className="mt-1 block text-[#747976]">Created {formatCentralDateTime(row.createdAt)}{row.approvedAt ? ` · approved ${formatCentralDateTime(row.approvedAt)}` : ""}</small>
              </Link>
            </li>
          ))}
          {!brand.productRealities.length && <li className="text-sm text-[#777b78]">No Product Reality records yet.</li>}
        </ul>
      </section>
    </div>
  );
}
