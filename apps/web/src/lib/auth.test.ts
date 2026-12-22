import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: vi.fn() }));

const { safeNext } = await import("./auth");

describe("safeNext", () => {
  it("keeps paths inside the app", () => {
    expect(safeNext("/admin")).toBe("/admin");
    expect(safeNext("/programs/x?y=1")).toBe("/programs/x?y=1");
  });
  it("refuses links that leave the app", () => {
    for (const bad of ["//evil.com", "/\\evil.com", "/\\/evil.com", "https://evil.com"])
      expect(safeNext(bad)).toBe("/home");
    expect(safeNext("/\tevil")).toBe("/home");
    expect(safeNext(null, "/onboarding")).toBe("/onboarding");
  });
});
