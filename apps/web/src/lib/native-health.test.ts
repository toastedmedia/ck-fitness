import { afterEach, describe, expect, it, vi } from "vitest";

// Stand-in for a Capacitor plugin: a Proxy that answers EVERY property (including "then").
const calls: string[] = [];
const healthProxy = new Proxy(
  {},
  {
    get(_, prop) {
      if (prop === "isAvailable") return () => Promise.resolve({ available: true });
      if (prop === "requestAuthorization")
        return () => Promise.resolve({ completed: true });
      if (prop === "dailySteps")
        return () => Promise.resolve({ days: [{ date: "2026-11-29", steps: 4321 }] });
      if (prop === "latestWeight")
        return () => Promise.resolve({ kg: 68.2, date: "2026-11-28" });
      return () => {
        calls.push(String(prop));
        return new Promise(() => undefined);
      };
    },
  },
);

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => true },
  registerPlugin: () => healthProxy,
}));

const mem = new Map<string, string>();
vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 CKFitnessApp" });
vi.stubGlobal("window", {
  localStorage: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  },
});

afterEach(() => vi.unstubAllGlobals);

describe("Apple Health in the iPhone app", () => {
  it("reports off, connects, sends steps and weight, and never awaits the plugin itself", async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({ stepsUpdated: 1, todaySteps: 4321, weightAdded: true }),
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { connectHealth, healthState } = await import("./native-health");
    const race = <T>(p: Promise<T>) =>
      Promise.race([p, new Promise((r) => setTimeout(() => r("hung"), 1000))]);
    expect(await race(healthState())).toBe("off");
    const r = await race(connectHealth());
    expect(r).toEqual({ stepsUpdated: 1, todaySteps: 4321, weightAdded: true });
    expect(await race(healthState())).toBe("on");
    const sent = JSON.parse(
      (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string,
    );
    expect(sent).toEqual({
      days: [{ date: "2026-11-29", steps: 4321 }],
      weight: { kg: 68.2, date: "2026-11-28" },
    });
    expect(calls).not.toContain("then");
  });
});
