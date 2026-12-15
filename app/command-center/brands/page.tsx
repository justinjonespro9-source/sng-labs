import Link from "next/link";
import { PageHeader } from "@/components/command-center/page-header";
import { hasConfiguredBrandBrain } from "@/lib/command-center/brand-brain";
import { crmBrandSelectorWhere } from "@/lib/command-center/crm-brands";
import { brandSortForSocialDesk } from "@/lib/command-center/operational-brands";
import { prisma } from "@/lib/prisma";

export default async function BrandsPage() {
  const brands = await prisma.brand.findMany({
    where: crmBrandSelectorWhere,
    include: { socialAccounts: true, teams: true },
  });
  const ordered = [...brands].sort(brandSortForSocialDesk);
  const priority = ordered.filter((brand) => brand.socialDeskPriority !== "DEFERRED");
  const deferred = ordered.filter((brand) => brand.socialDeskPriority === "DEFERRED");

  return (
    <div>
      <PageHeader title="Brand Brain" description="The editable strategic context behind every future recommendation and draft. Priority brands appear first; deferred brands remain available but are excluded from default AI generation." />
      {ordered.length ? (
        <>
          <BrandSection title="Priority brands" brands={priority} />
          {deferred.length ? <BrandSection title="Deferred brands" brands={deferred} /> : null}
        </>
      ) : (
        <section className="mt-8 rounded-2xl border border-dashed border-white/10 p-12 text-center">
          <p className="text-sm text-white">No brand profiles found</p>
          <p className="mt-2 text-xs text-[#777b78]">Run the safe Command Center seed to create the editable starting profiles.</p>
        </section>
      )}
    </div>
  );
}

function BrandSection({ title, brands }: { title: string; brands: Array<{ id: string; name: string; kind: string; description: string; socialDeskPriority: string; brandBrainVersion: number | null; brandBrainConfiguredAt: Date | null; contentPillars: string[]; objectives: string[]; socialAccounts: unknown[]; teams: unknown[] }> }) {
  if (!brands.length) return null;
  return (
    <section className="mt-8">
      <div className="mb-4 flex items-end justify-between">
        <h2 className="font-display text-lg text-white">{title}</h2>
        <span className="text-xs text-[#747976]">{brands.length}</span>
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        {brands.map((brand) => {
          const configured = hasConfiguredBrandBrain(brand);
          return (
            <Link key={brand.id} href={`/command-center/brands/${brand.id}`} className="group rounded-2xl border border-white/8 bg-[#101214] p-6 hover:border-[#b8d4c8]/30">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[10px] uppercase tracking-[.16em] text-[#747976]">{brand.kind === "CORPORATE" ? "Corporate / founder voice" : "Product voice"} · {brand.socialDeskPriority}</p>
                  <h3 className="mt-2 font-display text-xl text-white">{brand.name}</h3>
                  <p className="mt-3 line-clamp-2 text-sm leading-6 text-[#929795]">{brand.description}</p>
                </div>
                <span className={`rounded-full border px-2.5 py-1 text-[10px] ${configured ? "border-[#87d2ac]/30 text-[#87d2ac]" : "border-white/10 text-[#777b78]"}`}>{configured ? `Brain v${brand.brandBrainVersion}` : "Not configured"}</span>
              </div>
              <div className="mt-6 grid grid-cols-3 gap-3 border-t border-white/7 pt-4 text-xs text-[#777b78]">
                <span>{brand.contentPillars.length || brand.objectives.length} pillars</span>
                <span>{brand.socialAccounts.length} channels</span>
                <span>{brand.teams.length} teams</span>
              </div>
              <p className="mt-4 text-xs font-medium text-[#b8d4c8] group-hover:text-white">Open profile →</p>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
