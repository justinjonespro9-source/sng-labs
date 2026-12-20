/** Server-side Buffer configuration. Every capability is off unless its flag is exactly "true". */
export type BufferAvailability = {
  hasKey: boolean;
  integrationEnabled: boolean;
  publishingEnabled: boolean;
  /** Read-only health, discovery, mapping, post retrieval and Buffer drafts. */
  canConnect: boolean;
  /** Queue or schedule approved, owner-authorized posts. */
  canPublish: boolean;
  disabledReason: string | null;
  publishingDisabledReason: string | null;
};

export function isExplicitlyEnabled(raw: string | undefined) {
  return raw?.trim().toLowerCase() === "true";
}

export function getBufferAvailability(env: Record<string, string | undefined> = process.env): BufferAvailability {
  const hasKey = Boolean(env.BUFFER_API_KEY?.trim());
  const integrationEnabled = isExplicitlyEnabled(env.BUFFER_INTEGRATION_ENABLED);
  const publishingEnabled = isExplicitlyEnabled(env.BUFFER_PUBLISHING_ENABLED);
  const canConnect = hasKey && integrationEnabled;
  const canPublish = canConnect && publishingEnabled;
  const disabledReason = !integrationEnabled
    ? "BUFFER_INTEGRATION_ENABLED is not true"
    : !hasKey
      ? "BUFFER_API_KEY is not configured on the server"
      : null;
  return {
    hasKey,
    integrationEnabled,
    publishingEnabled,
    canConnect,
    canPublish,
    disabledReason,
    publishingDisabledReason: disabledReason ?? (publishingEnabled ? null : "BUFFER_PUBLISHING_ENABLED is not true"),
  };
}

export function requireBufferApiKey(env: Record<string, string | undefined> = process.env) {
  const availability = getBufferAvailability(env);
  if (!availability.canConnect) throw new BufferDisabledError(availability.disabledReason ?? "Buffer is disabled");
  return env.BUFFER_API_KEY!.trim();
}

export class BufferDisabledError extends Error {
  constructor(message: string) {
    super(`Buffer integration is unavailable: ${message}`);
    this.name = "BufferDisabledError";
  }
}
