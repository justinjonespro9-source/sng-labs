import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/command-center/page-header";
import { Field, Select, SubmitButton, TextArea } from "@/components/command-center/form-fields";
import { updateSocialAccountRegistry } from "@/lib/command-center/actions";
import { connectionLabel, existenceLabel } from "@/lib/social-desk/registry";
import { prisma } from "@/lib/prisma";

export default async function SocialAccountDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const account = await prisma.socialAccount.findUnique({
    where: { id },
    include: {
      brand: { select: { id: true, key: true, name: true, socialDeskPriority: true } },
      publications: { where: { status: "PUBLISHED" }, orderBy: { publishedAt: "desc" }, take: 5, select: { id: true, publishedAt: true, platformUrl: true, method: true } },
    },
  });
  if (!account) notFound();

  const latestPublication = account.publications[0] ?? null;

  return (
    <div>
      <PageHeader
        eyebrow="Social Accounts"
        title={`${account.brand.name} · ${account.platform}`}
        description="Registry metadata only. Phase 1 does not connect Buffer, OAuth, or Discord webhooks. Do not store passwords, tokens, or webhook URLs here."
      >
        <Link href="/command-center/social-accounts?view=list" className="rounded-lg border border-white/10 px-3 py-2 text-xs text-[#b8d4c8]">Back to registry</Link>
      </PageHeader>

      <section className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Brand priority", account.brand.socialDeskPriority],
          ["Existence", existenceLabel(account.existenceStatus)],
          ["Connection", connectionLabel(account.connectionStatus)],
          ["Publishing", account.publishingEnabled ? "Enabled" : "Disabled"],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-white/8 bg-[#101214] p-4">
            <p className="text-[10px] uppercase tracking-[.14em] text-[#747976]">{label}</p>
            <p className="mt-2 text-sm text-white">{value}</p>
          </div>
        ))}
      </section>

      <section className="mt-8 rounded-2xl border border-white/8 bg-[#101214] p-6">
        <h2 className="font-display text-lg text-white">Edit metadata</h2>
        <p className="mt-1 text-xs text-[#747976]">Owner-entered handles and URLs are preserved by inventory seed. Enabling publishing for external providers is blocked until a live Phase 2+ connection exists.</p>
        <form action={updateSocialAccountRegistry.bind(null, account.id)} className="mt-5 grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="returnTo" value={`/command-center/social-accounts/${account.id}`} />
          <Field label="Display name" name="displayName" defaultValue={account.displayName || ""} />
          <Field label="Handle" name="handle" defaultValue={account.handle || ""} placeholder="Only if known — do not invent" />
          <Field label="Profile URL" name="profileUrl" defaultValue={account.profileUrl || ""} placeholder="https://…" />
          <Field label="Ownership email reference" name="ownershipEmailRef" defaultValue={account.ownershipEmailRef || ""} placeholder="Label only — not a password" />
          <Select label="Existence" name="existenceStatus" defaultValue={account.existenceStatus}>
            <option value="EXISTING">Existing</option>
            <option value="NEEDS_CREATION">Needs creation</option>
            <option value="ARCHIVED">Archived</option>
          </Select>
          <Select label="Connection status" name="connectionStatus" defaultValue={account.connectionStatus}>
            <option value="NOT_CONNECTED">Not connected</option>
            <option value="NEEDS_ATTENTION">Needs attention</option>
            <option value="REAUTHORIZATION_REQUIRED">Reauthorization required</option>
            <option value="CONNECTION_ERROR">Connection error</option>
            <option value="DISABLED">Disabled</option>
            {account.connectionStatus === "CONNECTED" ? <option value="CONNECTED">Connected</option> : null}
          </Select>
          <Select label="Intended publishing method" name="intendedPublishingMethod" defaultValue={account.intendedPublishingMethod}>
            <option value="MANUAL">Manual</option>
            <option value="EXTERNAL_PROVIDER">External publishing provider</option>
            <option value="DISCORD_WEBHOOK">Direct Discord webhook</option>
          </Select>
          <Select label="Publisher mapping target" name="publisherProvider" defaultValue={account.publisherProvider}>
            <option value="NONE">None</option>
            <option value="BUFFER">Buffer</option>
            <option value="PUBLER">Publer</option>
            <option value="DISCORD_WEBHOOK">Discord webhook</option>
          </Select>
          <Field label="Publisher external ID" name="publisherExternalId" defaultValue={account.publisherExternalId || ""} placeholder="Buffer channel ID later — optional" />
          <label className="flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2.5 text-xs text-[#b8bcba]">
            <input type="checkbox" name="publishingEnabled" value="true" defaultChecked={account.publishingEnabled} />
            Publishing enabled (manual inventory flag only in Phase 1)
          </label>
          <TextArea label="Ownership notes" name="ownershipNotes" defaultValue={account.ownershipNotes || ""} rows={3} />
          <TextArea label="Inventory notes" name="inventoryNotes" defaultValue={account.inventoryNotes || ""} rows={3} />
          <div className="sm:col-span-2"><SubmitButton>Save account</SubmitButton></div>
        </form>
      </section>

      <section className="mt-8 rounded-2xl border border-white/8 bg-[#101214] p-6">
        <h2 className="font-display text-lg text-white">Publication readiness</h2>
        <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
          <div><dt className="text-[#747976]">Inventory slot</dt><dd className="mt-1 text-[#d4d7d5]">{account.inventorySlotKey || "Ad-hoc (not a seeded matrix slot)"}</dd></div>
          <div><dt className="text-[#747976]">Native external account ID</dt><dd className="mt-1 text-[#d4d7d5]">{account.externalAccountId || "Not set"}</dd></div>
          <div><dt className="text-[#747976]">Last identity verification</dt><dd className="mt-1 text-[#d4d7d5]">{account.metadataVerifiedAt?.toLocaleString() || "Not verified"}</dd></div>
          <div><dt className="text-[#747976]">Last successful publication</dt><dd className="mt-1 text-[#d4d7d5]">{account.lastSuccessfulPublicationAt?.toLocaleString() || latestPublication?.publishedAt?.toLocaleString() || "None recorded"}</dd></div>
          <div><dt className="text-[#747976]">Brand page</dt><dd className="mt-1"><Link href={`/command-center/brands/${account.brandId}`} className="text-[#b8d4c8]">Open brand</Link></dd></div>
        </dl>
        {account.brand.socialDeskPriority === "DEFERRED" && (
          <p className="mt-4 rounded-xl border border-[#f0bd65]/25 bg-[#f0bd65]/5 p-3 text-xs text-[#e2c58f]">Deferred brand: excluded from default AI Lab generation and blocked from enabling publishing in this registry.</p>
        )}
      </section>
    </div>
  );
}
