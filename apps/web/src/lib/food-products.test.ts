import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// No service key in tests: the cache is unavailable, exactly like a project without migration 0030.
vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabase: () => {
    throw new Error("no service key");
  },
}));

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

describe("lookupProduct", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());

  it("asks Open Food Facts v2 with our User-Agent and reads the product", async () => {
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(() =>
      json({
        status: 1,
        product: {
          product_name: "Greek yogurt",
          brands: "Oikos",
          nutriments: { "energy-kcal_100g": 59, proteins_100g: 10.3 },
          nova_group: 1,
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { lookupProduct, OFF_USER_AGENT } = await import("./food-products");
    const r = await lookupProduct("0068200010304");
    expect(r.status).toBe("found");
    expect(r.status === "found" && r.product.name).toBe("Greek yogurt");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(
      /^https:\/\/world\.openfoodfacts\.org\/api\/v2\/product\/0068200010304\?fields=/,
    );
    expect((init.headers as Record<string, string>)["user-agent"]).toBe(OFF_USER_AGENT);
    expect(OFF_USER_AGENT).toBe("ChardikalaFitness/1.0 (support@chardikalafitness.com)");
  });

  it("reports unknown products, bad barcodes and outages without throwing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => json({ status: 0, status_verbose: "product not found" })),
    );
    const { lookupProduct } = await import("./food-products");
    expect(await lookupProduct("12345678")).toEqual({
      status: "not_found",
      barcode: "12345678",
    });
    expect(await lookupProduct("abc")).toEqual({ status: "invalid" });
    vi.stubGlobal(
      "fetch",
      vi.fn(() => json({}, 503)),
    );
    expect(await lookupProduct("12345678")).toEqual({ status: "unavailable" });
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new Error("offline"))),
    );
    expect(await lookupProduct("12345678")).toEqual({ status: "unavailable" });
  });

  it("does not call Open Food Facts once the member's daily limit is reached", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { lookupProduct } = await import("./food-products");
    expect(await lookupProduct("12345678", { allowNetwork: false })).toEqual({
      status: "limit",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
