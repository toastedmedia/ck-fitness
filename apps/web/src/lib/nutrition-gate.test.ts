import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const notFound = vi.fn(() => {
  throw new Error("NOT_FOUND");
});
vi.mock("next/navigation", () => ({ notFound: () => notFound() }));

const state = {
  flag: false,
  entitlement: "free" as "free" | "ck_member" | "ck_premium",
  roles: [] as string[],
  native: false,
  email: "member@example.com",
};
// The Calorie tracker switch (Admin -> Settings -> Feature switches).
vi.mock("@/lib/switches", () => ({
  getSwitches: async () => ({ community: false, nutrition: state.flag, newDesign: true }),
}));
vi.mock("@/lib/app", () => ({
  getContext: async () => ({
    today: "2026-10-16",
    tz: "America/Vancouver",
    user: { email: state.email },
  }),
}));
// The tester list is a staff-only setting, so the server reads it with its own key.
vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabase: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { value: ["tester@example.com"] } }),
        }),
      }),
    }),
  }),
}));
vi.mock("@/lib/viewer", () => ({
  getViewer: async () => ({
    viewer: { entitlement: state.entitlement, staffRoles: state.roles },
  }),
}));
vi.mock("@/lib/native", () => ({ isNativeApp: async () => state.native }));

const gate = async () => (await import("./nutrition")).nutritionGate();

describe("nutritionGate", () => {
  beforeEach(() => {
    vi.resetModules();
    notFound.mockClear();
    Object.assign(state, {
      flag: false,
      entitlement: "free",
      roles: [],
      native: false,
      email: "member@example.com",
    });
  });

  it("is invisible while the feature flag is off, even for paid members", async () => {
    state.entitlement = "ck_member";
    await expect(gate()).rejects.toThrow("NOT_FOUND");
  });
  it("lets owners and admins test it while the flag is off", async () => {
    state.roles = ["owner"];
    expect((await gate()).allowed).toBe(true);
    state.roles = ["coach"];
    await expect(gate()).rejects.toThrow("NOT_FOUND");
  });
  it("shows owners and admins the Nutrition card on Home while it is off for members", async () => {
    const access = async () => {
      const { getContext } = await import("@/lib/app");
      const { nutritionAccess } = await import("./nutrition");
      return nutritionAccess(await getContext());
    };
    state.roles = ["admin"];
    expect(await access()).toMatchObject({ on: true, allowed: true });
    state.roles = [];
    expect(await access()).toMatchObject({ on: false, allowed: false });
  });
  it("keeps free members out once the flag is on", async () => {
    state.flag = true;
    expect((await gate()).allowed).toBe(false);
  });
  it("lets paid members in once the flag is on", async () => {
    state.flag = true;
    state.entitlement = "ck_member";
    expect((await gate()).allowed).toBe(true);
    state.entitlement = "ck_premium";
    expect((await gate()).allowed).toBe(true);
  });
  it("shows Nutrition to the tester list before the flag is on, even without a membership", async () => {
    state.email = "Tester@Example.com";
    const g = await gate();
    expect(g.allowed).toBe(true);
    expect(g.tester).toBe(true);
    state.email = "someone@example.com";
    await expect(gate()).rejects.toThrow("NOT_FOUND");
  });
  it("tells pages when they run inside the store app", async () => {
    state.flag = true;
    state.native = true;
    expect((await gate()).native).toBe(true);
  });
});
