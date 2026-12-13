import Link from "next/link";
import { PageHeader } from "@/components/command-center/page-header";
import { operationalBrandWhere } from "@/lib/command-center/operational-brands";
import { prisma } from "@/lib/prisma";

export default async function AccountHealthPage() {
  const [observations, accounts] = await Promise.all([
    prisma.socialConnectionHealthObservation.findMany({
      where: { resolvedAt: null, socialAccount: { brand: operationalBrandWhere } },
      include: { socialAccount: { include: { brand: true } } },
      orderBy: { observedAt: "desc" },
    }),
    prisma.socialAccount.findMany({
      where: { brand: operationalBrandWhere, existenceStatus: { not: "ARCHIVED" } },
      select: { id: true, connectionStatus: true, publishingEnabled: true, metadataVerifiedAt: true, inventorySlotKey: true },
    }),
  ]);

  const connected = accounts.filter((account) => account.connectionStatus === "CONNECTED").length;
  const manuallyVerified = accounts.filter((account) => Boolean(account.metadataVerifiedAt)).length;
  const slotted = accounts.filter((account) => Boolean(account.inventorySlotKey)).length;

  return (
    <div>
      <PageHeader title="Account Health" description="Objective authorization, permission, API, and webhook health only. Audience performance is intentionally separate. Manual identity verification is not the same as a verified provider connection." />

      <section className="mt-6 grid gap-3 sm:grid-cols-3">
        {[
          ["Registered destinations", String(slotted)],
          ["Provider-connected", String(connected)],
          ["Manually verified identity", String(manuallyVerified)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-white/8 bg-[#101214] p-4">
            <p className="text-[10px] uppercase tracking-[.14em] text-[#747976]">{label}</p>
            <p className="mt-2 font-display text-2xl text-white">{value}</p>
          </div>
        ))}
      </section>

      <section className="mt-8 space-y-3">
        {observations.map((item) => (
          <article key={item.id} className="rounded-2xl border border-white/8 bg-[#101214] p-5">
            <div className="flex flex-wrap justify-between gap-3">
              <div>
                <p className="text-sm text-white">{item.socialAccount.brand.name} · {item.socialAccount.platform}</p>
                <p className="mt-2 text-xs text-[#929795]">{item.summary}</p>
              </div>
              <span className="text-xs text-amber-200">{item.state.replaceAll("_", " ")}</span>
            </div>
            <p className="mt-3 text-[11px] text-[#666b68]">{item.code} · observed {item.observedAt.toLocaleString()}</p>
          </article>
        ))}
        {!observations.length && (
          <div className="rounded-2xl border border-dashed border-white/10 p-10 text-center">
            {connected === 0 ? (
              <>
                <p className="text-sm text-white">No provider-connected accounts yet</p>
                <p className="mt-2 text-xs leading-5 text-[#8f9391]">An empty health queue does not mean connections are healthy. Register destinations in Social Accounts, then connect providers in a later phase. Manual verification alone is not a live publisher connection.</p>
                <Link href="/command-center/social-accounts" className="mt-4 inline-flex text-xs text-[#b8d4c8]">Open Social Accounts →</Link>
              </>
            ) : (
              <>
                <p className="text-sm text-white">No open connection-health actions</p>
                <p className="mt-2 text-xs leading-5 text-[#8f9391]">{connected} provider-connected account{connected === 1 ? "" : "s"} currently have no unresolved health observations.</p>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
