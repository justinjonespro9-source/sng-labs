import { describe, expect, it } from "vitest";
import { summarizePlan, type TransferAction } from "./intelligence-transfer";

describe("intelligence transfer planning helpers", () => {
  it("summarizes create/update/skip/conflict counts", () => {
    const actions: TransferAction[] = [
      { entity: "Brand", key: "exactstat", op: "update", reason: "changed" },
      { entity: "Brand", key: "sng-labs", op: "skip", reason: "same" },
      { entity: "SocialAccount", key: "exactstat:X", op: "create", reason: "missing" },
      { entity: "BrandProductReality", key: "current", op: "conflict", reason: "differs" },
    ];
    const plan = summarizePlan(actions, true);
    expect(plan.dryRun).toBe(true);
    expect(plan.creates).toBe(1);
    expect(plan.updates).toBe(1);
    expect(plan.skips).toBe(1);
    expect(plan.conflicts).toBe(1);
  });
});
