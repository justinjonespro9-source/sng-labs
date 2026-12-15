import { describe, expect, it } from "vitest";
import { resolveCommandCenterRuntimeEnvironment } from "./runtime-environment";

describe("resolveCommandCenterRuntimeEnvironment", () => {
  it("labels localhost as LOCAL", () => {
    const result = resolveCommandCenterRuntimeEnvironment({
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://u:p@127.0.0.1:5432/sng_growth_os_dev",
    });
    expect(result.label).toBe("LOCAL");
    expect(result.hostClass).toBe("local");
  });

  it("labels Production Neon host as PRODUCTION even without VERCEL_ENV", () => {
    const result = resolveCommandCenterRuntimeEnvironment({
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://u:p@ep-snowy-star-awqzs6ol-pooler.c-12.us-east-1.aws.neon.tech/neondb",
    });
    expect(result.label).toBe("PRODUCTION");
    expect(result.hostClass).toBe("neon-production");
  });

  it("labels other Neon hosts as PREVIEW", () => {
    const result = resolveCommandCenterRuntimeEnvironment({
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://u:p@ep-red-boat-awdjiz5k.us-east-1.aws.neon.tech/neondb",
    });
    expect(result.label).toBe("PREVIEW");
  });

  it("warns when explicit LOCAL points at Production host", () => {
    const result = resolveCommandCenterRuntimeEnvironment({
      NODE_ENV: "test",
      COMMAND_CENTER_RUNTIME_ENV: "local",
      DATABASE_URL: "postgresql://u:p@ep-snowy-star-awqzs6ol.c-12.us-east-1.aws.neon.tech/neondb",
    });
    expect(result.label).toBe("LOCAL");
    expect(result.mismatchWarning).toBe(true);
  });
});
