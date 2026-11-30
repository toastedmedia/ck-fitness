import { describe, expect, it } from "vitest";
import { cleanSteps, skipStep } from "./leads";

describe("follow-up email steps", () => {
  it("keeps only known skip rules", () => {
    const [a, b] = cleanSteps([
      { subject: "s", body: "b", skip_if: "member" },
      { subject: "s", body: "b", skip_if: "x" as never },
    ]);
    expect(a!.skip_if).toBe("member");
    expect(b!.skip_if).toBeUndefined();
  });
  it("leaves out people who already did it", () => {
    const joinedFree = { joined: true, member: false };
    expect(skipStep("joined", joinedFree)).toBe(true);
    expect(skipStep("member", joinedFree)).toBe(false);
    expect(skipStep("member", { joined: true, member: true })).toBe(true);
    expect(skipStep(undefined, { joined: true, member: true })).toBe(false);
  });
});
