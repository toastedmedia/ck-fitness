import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  clickUrl,
  verifyClick,
  verifyOpen,
  openUrl,
  personalJoinLink,
  verifyJoin,
  verifyResendWebhook,
} from "./tracking";

const C = "11111111-1111-1111-1111-111111111111";
const P = "22222222-2222-2222-2222-222222222222";

beforeAll(() => vi.stubEnv("CRON_SECRET", "test-secret"));
afterAll(() => vi.unstubAllEnvs());

describe("tracked links", () => {
  it("accepts our own links and refuses a changed destination", () => {
    const u = new URL(clickUrl("https://app.test", C, P, "https://a.test/x?y=1"));
    expect(verifyClick(u.searchParams)?.url).toBe("https://a.test/x?y=1");
    u.searchParams.set("u", "https://evil.test");
    expect(verifyClick(u.searchParams)).toBeNull();
    const o = new URL(openUrl("https://app.test", C, P));
    expect(verifyOpen(o.searchParams)).toEqual({ campaign: C, contact: P });
    o.searchParams.set("p", C);
    expect(verifyOpen(o.searchParams)).toBeNull();
  });
});

describe("Resend webhook signature", () => {
  it("checks the signature and the age", () => {
    const key = Buffer.from("super-secret-key").toString("base64");
    const body = '{"type":"email.delivered"}';
    const sig = createHmac("sha256", Buffer.from(key, "base64"))
      .update(`msg_1.1000.${body}`)
      .digest("base64");
    const h = { id: "msg_1", timestamp: "1000", signature: `v1,${sig}` };
    expect(verifyResendWebhook(`whsec_${key}`, h, body, 1100)).toBe(true);
    expect(verifyResendWebhook(`whsec_${key}`, h, body + " ", 1100)).toBe(false);
    expect(verifyResendWebhook(`whsec_${key}`, h, body, 2000)).toBe(false);
    expect(verifyResendWebhook("", h, body, 1100)).toBe(false);
  });
});

describe("join links in emails", () => {
  const LINK = "https://buy.stripe.com/28E3cve5Q2J76WXd2aawo0y";
  it("turns our payment link into a personal one and reads it back", () => {
    const u = new URL(
      personalJoinLink("https://app.test", `${LINK}?prefilled_promo_code=CKHALF`, {
        kind: "lead",
        id: P,
      }),
    );
    expect(u.pathname).toBe("/membership/join");
    expect(u.searchParams.get("code")).toBe("CKHALF");
    expect(verifyJoin(u.searchParams)).toEqual({ kind: "lead", id: P });
    u.searchParams.set("p", C);
    expect(verifyJoin(u.searchParams)).toBeNull();
    u.searchParams.set("p", P);
    u.searchParams.set("k", "member");
    expect(verifyJoin(u.searchParams)).toBeNull();
  });
  it("leaves every other address alone", () => {
    for (const url of ["/consult", "https://buy.stripe.com/other", ""])
      expect(personalJoinLink("https://app.test", url, { kind: "lead", id: P })).toBe(
        url,
      );
  });
});
