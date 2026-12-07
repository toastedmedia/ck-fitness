import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./supabase/admin", () => ({ createAdminSupabase: () => ({}) }));

describe("feature switches", () => {
  it("uses saved true/false values and keeps the code defaults for the rest", async () => {
    const { mergeSwitches, SWITCH_DEFAULTS } = await import("./switches");
    expect(mergeSwitches(null)).toEqual(SWITCH_DEFAULTS);
    expect(mergeSwitches({ community: true })).toEqual({
      ...SWITCH_DEFAULTS,
      community: true,
    });
    expect(mergeSwitches({ nutrition: false, newDesign: "yes", other: true })).toEqual({
      ...SWITCH_DEFAULTS,
      nutrition: false,
    });
  });
});
