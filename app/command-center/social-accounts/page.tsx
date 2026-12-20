import Link from "next/link";
import { PageHeader } from "@/components/command-center/page-header";
import { Field, Select, SubmitButton } from "@/components/command-center/form-fields";
import { createSocialAccountFromRegistry } from "@/lib/command-center/actions";
import { brandSortForSocialDesk, operationalBrandWhere } from "@/lib/command-center/operational-brands";
import { buildPortfolioMatrix, connectionLabel, countRegistry, existenceLabel, platformGlyph } from "@/lib/social-desk/registry";
import { prisma } from "@/lib/prisma";

type Search = {
  q?: string;
  brand?: string;
  platform?: string;
  priority?: string;
  existence?: string;
  connection?: string;
  view?: string;
  add?: string;
};

export default async function SocialAccountsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const filters = await searchParams;
  const view = filters.view === "list" ? "list" : "matrix";
  const showAdd = filters.add === "1";

  const [brands, accounts] = await Promise.all([
    prisma.brand.findMany({ where: operationalBrandWhere, select: { id: true, key: true, name: true, socialDeskPriority: true, kind: true } }),
    prisma.socialAccount.findMany({
      where: { brand: operationalBrandWhere },
      include: { brand: { select: { id: true, key: true, name: true, socialDeskPriority: true } } },
      orderBy: [{ brand: { name: "asc" } }, { platform: "asc" }],
    }),
  ]);

  const sortedBrands = [...brands].sort(brandSortForSocialDesk);
  const defaultBrandId = sortedBrands.find((brand) => brand.socialDeskPriority !== "DEFERRED")?.id || sortedBrands[0]?.id || "";
  const matrix = buildPortfolioMatrix(accounts);
  const counts = countRegistry(accounts);

  const filtered = accounts.filter((account) => {
    if (filters.brand && account.brandId !== filters.brand) return false;
    if (filters.platform && account.platform !== filters.platform) return false;
    if (filters.priority && account.brand.socialDeskPriority !== filters.priority) return false;
    if (filters.existence && account.existenceStatus !== filters.existence) return false;
    if (filters.connection && account.connectionStatus !== filters.connection) return false;
    if (filters.q) {
      const q = filters.q.toLowerCase();
      const hay = [account.brand.name, account.platform, account.handle, account.displayName, account.profileUrl, account.inventorySlotKey].filter(Boolean).join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const grouped = sortedBrands
    .map((brand) => ({ brand, rows: filtered.filter((account) => account.brandId === brand.id) }))
    .filter((group) => group.rows.length > 0);

  const summary = [
    ["Total destinations", String(counts.observed.slottedDestinations)],
    ["Priority destinations", String(counts.observed.prioritySlotted)],
    ["Existing priority", String(counts.observed.priorityExisting)],
    ["Priority needs creation", String(counts.observed.priorityNeedsCreation)],
    ["Deferred destinations", String(counts.observed.deferredSlotted)],
    ["Deferred needs creation", String(counts.observed.deferredNeedsCreation)],
    ["Verified publisher connections", String(counts.observed.verifiedPublisherConnections)],
    ["Verified Discord connections", String(counts.observed.verifiedDiscordConnections)],
    ["Publishing enabled", String(counts.observed.publishingEnabled)],
  ];

  return (
    <div>
      <PageHeader
        title="Social Accounts"
        description="Canonical portfolio registry. Existence, manual identity verification, provider authorization, and publishing permission remain separate. Buffer publishing is limited to three Owner-mapped pilot channels with per-post authorization."
      >
        <div className="flex flex-wrap gap-2">
          <Link href="/command-center/social-accounts/buffer" className="rounded-lg border border-white/10 px-3 py-2 text-xs text-[#8f9391]">Buffer pilot</Link>
          <Link href="/command-center/social-accounts" className={`rounded-lg border px-3 py-2 text-xs ${view === "matrix" && !showAdd ? "border-[#b8d4c8]/40 text-[#b8d4c8]" : "border-white/10 text-[#8f9391]"}`}>Portfolio Matrix</Link>
          <Link href="/command-center/social-accounts?view=list" className={`rounded-lg border px-3 py-2 text-xs ${view === "list" && !showAdd ? "border-[#b8d4c8]/40 text-[#b8d4c8]" : "border-white/10 text-[#8f9391]"}`}>Account Management</Link>
          <Link href="/command-center/social-accounts?view=list&add=1" className="rounded-lg bg-[#b8d4c8] px-3 py-2 text-xs font-semibold text-[#07100c]">Add destination</Link>
        </div>
      </PageHeader>

      <section className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {summary.map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-white/8 bg-[#101214] p-4">
            <p className="text-[10px] uppercase tracking-[.14em] text-[#747976]">{label}</p>
            <p className="mt-2 font-display text-2xl text-white">{value}</p>
          </div>
        ))}
      </section>
      <p className="mt-3 text-xs text-[#747976]">Registered destination counts are database-derived from inventory slots. They do not imply verified publisher connections or publishing readiness.</p>

      {showAdd ? (
        <section className="mt-8 rounded-2xl border border-white/8 bg-[#101214] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg text-white">Add destination</h2>
              <p className="mt-1 text-xs text-[#747976]">Creates an inventory row only. No secrets, webhook URLs, or live connections.</p>
            </div>
            <Link href="/command-center/social-accounts?view=list" className="text-xs text-[#b8d4c8]">Cancel</Link>
          </div>
          {!sortedBrands.length ? (
            <p className="mt-4 text-xs text-[#f0bd65]">No operational brands available.</p>
          ) : (
            <form action={createSocialAccountFromRegistry} className="mt-4 grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="returnTo" value="/command-center/social-accounts?view=list" />
              <Select label="Brand" name="brandId" defaultValue={defaultBrandId} required>
                {sortedBrands.map((item) => <option key={item.id} value={item.id}>{item.name}{item.socialDeskPriority === "DEFERRED" ? " (deferred)" : ""}</option>)}
              </Select>
              <Select label="Platform" name="platform" required>
                {["X", "INSTAGRAM", "TIKTOK", "YOUTUBE", "DISCORD", "FACEBOOK", "LINKEDIN", "THREADS", "OTHER"].map((platform) => <option key={platform} value={platform}>{platform}</option>)}
              </Select>
              <Select label="Existence" name="existenceStatus" defaultValue="NEEDS_CREATION">
                <option value="NEEDS_CREATION">Needs creation</option>
                <option value="EXISTING">Existing</option>
              </Select>
              <Select label="Account type" name="accountType" defaultValue="UNKNOWN">
                <option value="UNKNOWN">Unknown</option>
                <option value="PROFILE">Profile</option>
                <option value="PAGE">Page</option>
                <option value="PROFESSIONAL_ACCOUNT">Professional</option>
                <option value="WEBHOOK_DESTINATION">Webhook destination</option>
                <option value="OTHER">Other</option>
              </Select>
              <Field label="Handle (optional)" name="handle" placeholder="@handle — only if known" />
              <Field label="Display name (optional)" name="displayName" />
              <Field label="Profile URL (optional)" name="profileUrl" placeholder="https://…" />
              <div className="sm:col-span-2"><SubmitButton>Add destination</SubmitButton></div>
            </form>
          )}
        </section>
      ) : null}

      {view === "matrix" && !showAdd ? (
        <section className="mt-8 overflow-x-auto rounded-2xl border border-white/8 bg-[#101214] p-4 sm:p-6">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-lg text-white">Portfolio Matrix</h2>
              <p className="mt-1 text-xs text-[#747976]">Blank cells are unplanned. Registered cells open account details.</p>
            </div>
            <p className="text-xs text-[#8f9391]">Registered slots: {counts.observed.slottedDestinations}</p>
          </div>
          <table className="min-w-[920px] w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-[#747976]">
                <th className="py-2 pr-3 font-medium">Brand</th>
                {matrix.platforms.map((platform) => (
                  <th key={platform} className="px-2 py-2 font-medium">
                    <span className="mr-1 inline-flex h-5 w-5 items-center justify-center rounded border border-white/10 text-[10px] text-[#b8d4c8]">{platformGlyph(platform)}</span>
                    {platform}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrix.rows.map((row) => (
                <tr key={row.brandKey} className="border-b border-white/5 align-top">
                  <td className="py-3 pr-3">
                    <p className="text-sm text-white">{row.brandName}</p>
                    <p className={`mt-1 text-[10px] uppercase tracking-[.12em] ${row.priority === "DEFERRED" ? "text-[#f0bd65]" : "text-[#b8d4c8]"}`}>{row.priority}</p>
                  </td>
                  {matrix.platforms.map((platform) => {
                    const cell = row.cells[platform];
                    if (cell.kind === "empty") return <td key={platform} className="px-2 py-3 text-[#3f4441]">—</td>;
                    const tone = cell.existenceStatus === "NEEDS_CREATION" ? "border-[#f0bd65]/30 text-[#f0bd65]" : "border-[#87d2ac]/25 text-[#87d2ac]";
                    return (
                      <td key={platform} className="px-2 py-3">
                        <Link href={`/command-center/social-accounts/${cell.accountId}`} className={`inline-flex min-w-[7.5rem] flex-col gap-1 rounded-lg border px-2 py-1.5 ${tone}`}>
                          <span className="flex items-center gap-1"><span className="text-[10px] text-[#8f9391]">{platformGlyph(platform)}</span>{cell.existenceStatus === "NEEDS_CREATION" ? "Needs creation" : "Existing"}</span>
                          <span className="text-[10px] text-[#8f9391]">{cell.connectionStatus === "CONNECTED" ? "Connected" : "Not connected"}{cell.publishingEnabled ? " · Pub on" : ""}</span>
                        </Link>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {view === "list" && !showAdd ? (
        <>
          <section className="mt-8 rounded-2xl border border-white/8 bg-[#101214] p-6">
            <h2 className="font-display text-lg text-white">Filters</h2>
            <form className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
              <input type="hidden" name="view" value="list" />
              <Field label="Search" name="q" defaultValue={filters.q || ""} placeholder="Brand, handle, platform…" />
              <Select label="Brand" name="brand" defaultValue={filters.brand || ""}>
                <option value="">All brands</option>
                {sortedBrands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
              </Select>
              <Select label="Platform" name="platform" defaultValue={filters.platform || ""}>
                <option value="">All platforms</option>
                {["X", "INSTAGRAM", "TIKTOK", "YOUTUBE", "DISCORD", "FACEBOOK", "LINKEDIN"].map((platform) => <option key={platform} value={platform}>{platform}</option>)}
              </Select>
              <Select label="Priority" name="priority" defaultValue={filters.priority || ""}>
                <option value="">All</option>
                <option value="PRIORITY">Priority</option>
                <option value="DEFERRED">Deferred</option>
              </Select>
              <Select label="Existence" name="existence" defaultValue={filters.existence || ""}>
                <option value="">All</option>
                <option value="EXISTING">Existing</option>
                <option value="NEEDS_CREATION">Needs creation</option>
                <option value="ARCHIVED">Archived</option>
              </Select>
              <Select label="Connection" name="connection" defaultValue={filters.connection || ""}>
                <option value="">All</option>
                <option value="NOT_CONNECTED">Not connected</option>
                <option value="CONNECTED">Connected</option>
                <option value="REAUTHORIZATION_REQUIRED">Reauthorization required</option>
                <option value="CONNECTION_ERROR">Connection error</option>
                <option value="NEEDS_ATTENTION">Needs attention</option>
                <option value="DISABLED">Disabled</option>
              </Select>
              <div className="sm:col-span-2 xl:col-span-6"><SubmitButton>Apply filters</SubmitButton></div>
            </form>
          </section>

          <section className="mt-6 overflow-x-auto rounded-2xl border border-white/8 bg-[#101214]">
            <table className="min-w-[960px] w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[#747976]">
                  <th className="px-4 py-3 font-medium">Brand</th>
                  <th className="px-3 py-3 font-medium">Platform</th>
                  <th className="px-3 py-3 font-medium">Handle</th>
                  <th className="px-3 py-3 font-medium">Existence</th>
                  <th className="px-3 py-3 font-medium">Connection</th>
                  <th className="px-3 py-3 font-medium">Publisher</th>
                  <th className="px-3 py-3 font-medium">Publishing</th>
                </tr>
              </thead>
              <tbody>
                {grouped.map(({ brand, rows }) => rows.map((account, index) => (
                  <tr key={account.id} className="border-b border-white/5 hover:bg-white/[.02]">
                    <td className="px-4 py-3 text-sm text-white">
                      {index === 0 ? <>{brand.name}<span className={`ml-2 text-[10px] uppercase tracking-[.12em] ${brand.socialDeskPriority === "DEFERRED" ? "text-[#f0bd65]" : "text-[#b8d4c8]"}`}>{brand.socialDeskPriority}</span></> : <span className="text-[#3f4441]">↳</span>}
                    </td>
                    <td className="px-3 py-3"><Link href={`/command-center/social-accounts/${account.id}`} className="inline-flex items-center gap-2 text-[#b8d4c8]"><span className="inline-flex h-5 w-5 items-center justify-center rounded border border-white/10 text-[10px]">{platformGlyph(account.platform)}</span>{account.platform}</Link></td>
                    <td className="px-3 py-3 text-[#8f9391]">{account.handle || "—"}</td>
                    <td className="px-3 py-3 text-[#d4d7d5]">{existenceLabel(account.existenceStatus)}</td>
                    <td className="px-3 py-3 text-[#d4d7d5]">{connectionLabel(account.connectionStatus)}</td>
                    <td className="px-3 py-3 text-[#8f9391]">{account.publisherProvider}</td>
                    <td className="px-3 py-3 text-[#d4d7d5]">{account.publishingEnabled ? "On" : "Off"}</td>
                  </tr>
                )))}
              </tbody>
            </table>
            {!filtered.length && <p className="p-10 text-center text-sm text-[#8f9391]">No accounts match these filters.</p>}
          </section>
        </>
      ) : null}
    </div>
  );
}
