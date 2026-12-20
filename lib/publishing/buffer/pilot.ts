import type { PublishPlatform } from "../platform-rules";
import { channelPostingBlockers, supportedSchedulingTypes, type BufferChannel, type BufferService } from "./adapter";

export type BufferPilotChannel = {
  slotKey: string;
  brandKey: string;
  platform: PublishPlatform;
  service: BufferService;
  label: string;
};

/** The only registry slots that may be mapped to Buffer during the pilot. Adding a slot here is an owner decision. */
export const BUFFER_PILOT_CHANNELS: readonly BufferPilotChannel[] = [
  { slotKey: "exactstat:X", brandKey: "exactstat", platform: "X", service: "twitter", label: "ExactStat — X" },
  { slotKey: "team-m8tes:INSTAGRAM", brandKey: "team-m8tes", platform: "INSTAGRAM", service: "instagram", label: "Team-M8tes — Instagram" },
  { slotKey: "stadium-slop:TIKTOK", brandKey: "stadium-slop", platform: "TIKTOK", service: "tiktok", label: "Stadium Slop — TikTok" },
] as const;

export function pilotForSlot(slotKey: string | null | undefined) {
  return BUFFER_PILOT_CHANNELS.find((pilot) => pilot.slotKey === slotKey) ?? null;
}

function normalizeHandle(value: string | null | undefined) {
  return (value ?? "").trim().replace(/^@/, "").toLowerCase();
}

export type MappableAccount = { inventorySlotKey: string | null; platform: string; handle: string | null; brand: { key: string } };

/** Returns reasons a Buffer channel must not be mapped to a registry account. Empty means mappable. */
export function channelMappingErrors(account: MappableAccount, channel: BufferChannel): string[] {
  const errors: string[] = [];
  const pilot = pilotForSlot(account.inventorySlotKey);
  if (!pilot) return [`${account.inventorySlotKey ?? "This account"} is not a Buffer pilot channel`];
  if (account.brand.key !== pilot.brandKey || account.platform !== pilot.platform) errors.push("Registry account does not match the pilot slot");
  if (channel.service !== pilot.service) errors.push(`Buffer channel is ${channel.service}, expected ${pilot.service}`);
  const handle = normalizeHandle(account.handle);
  if (handle && handle !== normalizeHandle(channel.name)) errors.push(`Registry handle @${handle} does not match Buffer channel @${normalizeHandle(channel.name)}`);
  errors.push(...channelPostingBlockers({ isDisconnected: channel.isDisconnected, isLocked: channel.isLocked, isQueuePaused: false }));
  return errors;
}

export function channelSnapshot(channel: BufferChannel) {
  return {
    service: channel.service,
    type: channel.type,
    name: channel.name,
    displayName: channel.displayName,
    descriptor: channel.descriptor,
    externalLink: channel.externalLink,
    timezone: channel.timezone,
    isDisconnected: channel.isDisconnected,
    isLocked: channel.isLocked,
    isQueuePaused: channel.isQueuePaused,
    schedulingTypes: supportedSchedulingTypes(channel),
    defaultToReminders: channel.metadata?.defaultToReminders ?? null,
  };
}
