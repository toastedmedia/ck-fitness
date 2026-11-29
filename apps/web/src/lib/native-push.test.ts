import { describe, expect, it, vi } from "vitest";

// A stand-in for a Capacitor plugin: a Proxy that answers EVERY property (including "then") with a
// function, exactly like registerPlugin() does. Awaiting it directly would hang forever.
const calls: string[] = [];
const pluginProxy = new Proxy(
  {},
  {
    get(_, prop) {
      if (prop === "checkPermissions")
        return () => Promise.resolve({ receive: "prompt" });
      if (prop === "requestPermissions")
        return () => Promise.resolve({ receive: "granted" });
      if (prop === "addListener")
        return () => Promise.resolve({ remove: () => undefined });
      return (...args: unknown[]) => {
        calls.push(String(prop));
        void args;
        return new Promise(() => undefined); // never settles, like an unknown native method
      };
    },
  },
);

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => true },
}));
vi.mock("@capacitor/push-notifications", () => ({ PushNotifications: pluginProxy }));

describe("native push in the iPhone app", () => {
  it("never awaits the plugin itself, so it reports a state instead of hanging", async () => {
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 CKFitnessApp" });
    const { nativePushState } = await import("./native-push");
    const state = await Promise.race([
      nativePushState(),
      new Promise((r) => setTimeout(() => r("hung"), 1000)),
    ]);
    expect(state).toBe("prompt");
    expect(calls).not.toContain("then");
  });
});
