import Link from "next/link";
import { SubmitButton, Select } from "@/components/command-center/form-fields";
import { FormNotice } from "@/components/command-center/form-notice";
import { requireCommandCenterUser } from "@/lib/auth/session";
import { formatCentralDateTime } from "@/lib/growth/time";
import { prisma } from "@/lib/prisma";
import { BufferAdapter, supportedSchedulingTypes, type BufferChannel, type BufferOrganization, type BufferPost } from "@/lib/publishing/buffer/adapter";
import { BufferClient } from "@/lib/publishing/buffer/client";
import { getBufferAvailability } from "@/lib/publishing/buffer/config";
import { BUFFER_PILOT_CHANNELS, channelMappingErrors } from "@/lib/publishing/buffer/pilot";
import { mapBufferChannelAction, setPilotPublishingAction, unmapBufferChannelAction } from "@/lib/publishing/server-actions";

export const dynamic = "force-dynamic";

type Discovery = { organizations: Array<BufferOrganization & { channels: BufferChannel[] }>; recentPosts: Record<string, BufferPost[]>; error: string | null };

async function discover(channelIdsByOrg: Map<string, string[]>): Promise<Discovery> {
  try {
    const adapter = new BufferAdapter(new BufferClient());
    const { organizations } = await adapter.getOrganizations();
    const withChannels = await Promise.all(organizations.map(async (org) => ({ ...org, channels: await adapter.listChannels(org.id) })));
    const recentPosts: Record<string, BufferPost[]> = {};
    for (const [organizationId, channelIds] of channelIdsByOrg) {
      if (!channelIds.length) continue;
      const { posts } = await adapter.listPosts({ organizationId, channelIds, statuses: ["scheduled", "sending", "sent", "error"], first: 15 });
      for (const post of posts) (recentPosts[post.channelId] ??= []).push(post);
    }
    return { organizations: withChannels, recentPosts, error: null };
  } catch (error) {
    return { organizations: [], recentPosts: {}, error: error instanceof Error ? error.message : "Buffer request failed" };
  }
}

function Flag({ label, on, detail }: { label: string; on: boolean; detail: string }) {
  return <div className="rounded-xl border border-white/8 bg-[#101214] p-4">
    <p className="text-[10px] uppercase tracking-[.14em] text-[#747976]">{label}</p>
    <p className={`mt-2 text-sm ${on ? "text-[#87d2ac]" : "text-[#f0bd65]"}`}>{on ? "On" : "Off"}</p>
    <p className="mt-1 text-xs text-[#747976]">{detail}</p>
  </div>;
}

export default async function BufferConnectionPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const [notice, user] = await Promise.all([searchParams, requireCommandCenterUser()]);
  const availability = getBufferAvailability();
  const isOwner = user.role === "OWNER";
  const accounts = await prisma.socialAccount.findMany({ where: { inventorySlotKey: { in: BUFFER_PILOT_CHANNELS.map((pilot) => pilot.slotKey) } }, include: { brand: { select: { key: true, name: true } } } });
  const bySlot = new Map(accounts.map((account) => [account.inventorySlotKey, account]));
  const channelIdsByOrg = new Map<string, string[]>();
  for (const account of accounts) {
    if (account.publisherOrganizationId && account.publisherExternalId) channelIdsByOrg.set(account.publisherOrganizationId, [...(channelIdsByOrg.get(account.publisherOrganizationId) ?? []), account.publisherExternalId]);
  }
  const discovery = availability.canConnect ? await discover(channelIdsByOrg) : null;
  const allChannels = discovery?.organizations.flatMap((org) => org.channels) ?? [];

  return <div className="max-w-5xl">
    <Link href="/command-center/social-accounts" className="text-xs text-[#b8d4c8]">← Social Account Registry</Link>
    <h1 className="mt-4 font-display text-3xl text-white">Buffer distribution</h1>
    <p className="mt-2 text-sm text-[#8f9391]">Pilot channels only. Mapping is an explicit Owner action per channel; no other Buffer channel is enabled automatically. Publishing needs approval plus a separate per-post Owner authorization.</p>
    <FormNotice saved={notice.saved} error={notice.error} />

    <section className="mt-6 grid gap-4 sm:grid-cols-3">
      <Flag label="API key" on={availability.hasKey} detail={availability.hasKey ? "BUFFER_API_KEY is set (value never displayed)" : "Set BUFFER_API_KEY in the server environment"} />
      <Flag label="Integration" on={availability.integrationEnabled} detail="BUFFER_INTEGRATION_ENABLED=true allows health checks, discovery, mapping and status sync" />
      <Flag label="Live publishing" on={availability.publishingEnabled} detail="BUFFER_PUBLISHING_ENABLED=true allows Owner-authorized submissions" />
    </section>
    {!availability.canConnect && <p className="mt-4 rounded-xl border border-[#f0bd65]/25 bg-[#f0bd65]/5 p-4 text-sm text-[#f0bd65]">{availability.disabledReason}</p>}

    {discovery && <section className="mt-6 rounded-2xl border border-white/8 bg-[#101214] p-6">
      <h2 className="text-sm font-semibold text-white">Health check</h2>
      {discovery.error ? <p className="mt-2 text-sm text-[#ec9a90]">Buffer request failed: {discovery.error}</p> : <div className="mt-3 space-y-2 text-sm text-[#d4d7d5]">
        <p className="text-[#87d2ac]">Connected. {discovery.organizations.length} organization(s), {allChannels.length} channel(s) visible to this key.</p>
        {discovery.organizations.map((org) => <p key={org.id} className="text-xs text-[#8f9391]">{org.name} · {org.channelCount} channels · scheduled-post limit {org.limits.scheduledPosts}</p>)}
      </div>}
    </section>}

    <section className="mt-6 space-y-4">
      {BUFFER_PILOT_CHANNELS.map((pilot) => {
        const account = bySlot.get(pilot.slotKey);
        const candidates = allChannels.filter((channel) => channel.service === pilot.service);
        const mapped = account?.publisherProvider === "BUFFER" && account.publisherExternalId && account.publisherVerifiedAt;
        const mappedChannel = mapped ? allChannels.find((channel) => channel.id === account?.publisherExternalId) : undefined;
        const posts = mapped && account?.publisherExternalId ? discovery?.recentPosts[account.publisherExternalId] ?? [] : [];
        return <div key={pilot.slotKey} className="rounded-2xl border border-white/8 bg-[#101214] p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white">{pilot.label}</h2>
              <p className="mt-1 text-xs text-[#747976]">Registry slot {pilot.slotKey} · Buffer service {pilot.service}</p>
            </div>
            <p className={`rounded-full px-3 py-1 text-xs ${mapped ? (account?.publishingEnabled ? "bg-[#87d2ac]/10 text-[#87d2ac]" : "bg-[#b8d4c8]/10 text-[#b8d4c8]") : "bg-[#f0bd65]/10 text-[#f0bd65]"}`}>{!account ? "No registry account" : mapped ? (account.publishingEnabled ? "Mapped · publishing enabled" : "Mapped · publishing off") : "Not mapped"}</p>
          </div>
          {!account && <p className="mt-3 text-sm text-[#f0bd65]">This environment has no {pilot.slotKey} registry row. Seed the Social Desk inventory before mapping.</p>}
          {account && mapped && <div className="mt-4 grid gap-2 text-xs text-[#8f9391] sm:grid-cols-2">
            <p>Buffer channel: <span className="text-white">{mappedChannel ? `@${mappedChannel.name}` : account.publisherExternalId}</span></p>
            <p>Verified: {formatCentralDateTime(account.publisherVerifiedAt)}</p>
            {mappedChannel && <p>Scheduling: {supportedSchedulingTypes(mappedChannel).join(" / ")} · timezone {mappedChannel.timezone}</p>}
            {mappedChannel && channelMappingErrors(account, mappedChannel).length > 0 && <p className="text-[#ec9a90] sm:col-span-2">Attention: {channelMappingErrors(account, mappedChannel).join("; ")}</p>}
            {mappedChannel?.isQueuePaused && <p className="text-[#f0bd65] sm:col-span-2">Buffer queue is paused for this channel.</p>}
            {discovery && !discovery.error && !mappedChannel && <p className="text-[#ec9a90] sm:col-span-2">The mapped channel is no longer visible to this Buffer key.</p>}
          </div>}
          {account && isOwner && availability.canConnect && !mapped && <form action={mapBufferChannelAction.bind(null, account.id)} className="mt-4 flex flex-wrap items-end gap-3">
            <div className="min-w-64"><Select label={`Buffer ${pilot.service} channel`} name="bufferChannelId" required defaultValue=""><option value="">Select…</option>{candidates.map((channel) => <option key={channel.id} value={channel.id}>@{channel.name}{channel.displayName ? ` (${channel.displayName})` : ""}{channel.isDisconnected ? " — disconnected" : ""}</option>)}</Select></div>
            <SubmitButton>Map and verify</SubmitButton>
            {!candidates.length && <p className="text-xs text-[#f0bd65]">No {pilot.service} channel is visible to this Buffer key.</p>}
          </form>}
          {account && isOwner && mapped && <div className="mt-4 flex flex-wrap gap-3">
            <form action={setPilotPublishingAction.bind(null, account.id)}><input type="hidden" name="enabled" value={account.publishingEnabled ? "false" : "true"} /><SubmitButton>{account.publishingEnabled ? "Disable pilot publishing" : "Enable pilot publishing"}</SubmitButton></form>
            <form action={unmapBufferChannelAction.bind(null, account.id)}><SubmitButton>Remove mapping</SubmitButton></form>
          </div>}
          {posts.length > 0 && <div className="mt-5 border-t border-white/6 pt-4">
            <p className="text-[10px] uppercase tracking-[.14em] text-[#747976]">Recent Buffer posts</p>
            <ul className="mt-2 space-y-2">{posts.map((post) => <li key={post.id} className="flex flex-wrap justify-between gap-2 text-xs text-[#d4d7d5]"><span className="max-w-xl truncate">{post.text || "(media only)"}</span><span className="text-[#8f9391]">{post.status}{post.dueAt ? ` · ${formatCentralDateTime(new Date(post.dueAt))}` : ""}{post.externalLink && <> · <a href={post.externalLink} target="_blank" rel="noreferrer" className="text-[#b8d4c8] underline">view</a></>}</span></li>)}</ul>
          </div>}
        </div>;
      })}
    </section>
    {!isOwner && <p className="mt-6 text-xs text-[#747976]">Only the Owner can map channels or enable pilot publishing.</p>}
  </div>;
}
