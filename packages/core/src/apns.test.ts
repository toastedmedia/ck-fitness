import { describe, expect, it } from "vitest";
import { apnsPayload, isApnsToken, isDeadApnsToken, safePushLink } from "./apns";

describe("isApnsToken", () => {
  it("accepts a 64-character hex token", () => {
    expect(isApnsToken("a1".repeat(32))).toBe(true);
  });
  it("rejects short, non-hex and non-string values", () => {
    expect(isApnsToken("abc")).toBe(false);
    expect(isApnsToken("z".repeat(64))).toBe(false);
    expect(isApnsToken(42)).toBe(false);
    expect(isApnsToken(undefined)).toBe(false);
  });
});

describe("safePushLink", () => {
  it("keeps in-app paths", () => {
    expect(safePushLink("/accountability/checkin?week=last")).toBe(
      "/accountability/checkin?week=last",
    );
  });
  it("falls back to notifications for outside or missing links", () => {
    expect(safePushLink("https://evil.example")).toBe("/notifications");
    expect(safePushLink("//evil.example")).toBe("/notifications");
    expect(safePushLink(undefined)).toBe("/notifications");
  });
});

describe("apnsPayload", () => {
  it("builds an alert with sound and a safe link", () => {
    expect(apnsPayload({ title: "Hi", body: "Time to train", link: "/home" })).toEqual({
      aps: { alert: { title: "Hi", body: "Time to train" }, sound: "default" },
      link: "/home",
    });
  });
  it("trims very long text", () => {
    const p = apnsPayload({ title: "t".repeat(500), body: "b".repeat(1000) });
    expect(p.aps.alert.title.length).toBe(120);
    expect(p.aps.alert.body.length).toBe(400);
    expect(p.link).toBe("/notifications");
  });
});

describe("isDeadApnsToken", () => {
  it("forgets tokens Apple says are gone", () => {
    expect(isDeadApnsToken(410)).toBe(true);
    expect(isDeadApnsToken(400, "BadDeviceToken")).toBe(true);
    expect(isDeadApnsToken(400, "DeviceTokenNotForTopic")).toBe(true);
  });
  it("keeps tokens on temporary problems", () => {
    expect(isDeadApnsToken(429, "TooManyRequests")).toBe(false);
    expect(isDeadApnsToken(500)).toBe(false);
    expect(isDeadApnsToken(403, "ExpiredProviderToken")).toBe(false);
  });
});
