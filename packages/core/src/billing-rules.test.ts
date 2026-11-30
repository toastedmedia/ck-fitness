import { describe, expect, it } from "vitest";
import { outdatedSubscription, unpaidTooLong } from "./membership";

const start = new Date("2026-06-01T12:00:00Z").getTime() / 1000;
const day = (n: number) => new Date((start + n * 86_400) * 1000);

describe("unpaidTooLong", () => {
  it("allows 3 days for a failed renewal, then ends it", () => {
    const sub = { status: "past_due", period_start: start };
    expect(unpaidTooLong(sub, day(2))).toBe(false);
    expect(unpaidTooLong(sub, day(3))).toBe(false);
    expect(unpaidTooLong(sub, day(3.1))).toBe(true);
    expect(unpaidTooLong({ ...sub, status: "unpaid" }, day(4))).toBe(true);
  });
  it("never touches a paid or already cancelled subscription", () => {
    for (const status of ["active", "trialing", "canceled", "incomplete"])
      expect(unpaidTooLong({ status, period_start: start }, day(30))).toBe(false);
    expect(unpaidTooLong({ status: "past_due" }, day(30))).toBe(false);
  });
});

describe("outdatedSubscription", () => {
  const saved = { provider_subscription_id: "sub_new", status: "active" };
  it("ignores an old subscription ending after the member rejoined", () => {
    expect(
      outdatedSubscription(saved, {
        provider_subscription_id: "sub_old",
        status: "canceled",
      }),
    ).toBe(true);
  });
  it("accepts news about the same one, or a new paid one", () => {
    expect(
      outdatedSubscription(saved, {
        provider_subscription_id: "sub_new",
        status: "canceled",
      }),
    ).toBe(false);
    expect(
      outdatedSubscription(saved, {
        provider_subscription_id: "sub_2",
        status: "active",
      }),
    ).toBe(false);
    expect(
      outdatedSubscription(null, {
        provider_subscription_id: "sub_2",
        status: "canceled",
      }),
    ).toBe(false);
  });
});
