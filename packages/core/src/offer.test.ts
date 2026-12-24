import { describe, expect, it } from "vitest";
import {
  MEMBERSHIP_FIRST_PAYMENT,
  MEMBERSHIP_PRICE_LINE,
  introSchedulePhases,
  joinUrl,
  memberKind,
  monthlyRevenue,
} from "./offer";

describe("membership offer", () => {
  it("says the price in one line", () => {
    expect(MEMBERSHIP_PRICE_LINE).toBe(
      "$199.99 joining fee, which covers your first month, then $49.99 a month for 6 months, then $29.99 a month, plus GST",
    );
    expect(MEMBERSHIP_FIRST_PAYMENT).toBe(199.99);
  });
  it("fills in the account on the payment link", () => {
    const u = new URL(joinUrl("u1", "a@b.co"));
    expect(u.searchParams.get("client_reference_id")).toBe("u1");
    expect(u.searchParams.get("prefilled_email")).toBe("a@b.co");
  });
  it("schedules 6 months at the intro price, then the regular price", () => {
    const p = introSchedulePhases({
      priceIds: ["price_49"],
      startDate: 1000,
      introPriceId: "price_49",
      monthlyPriceId: "price_30",
    });
    expect(p).toEqual({
      freeUntil: null,
      intro: { price: "price_49", start_date: 1000, months: 6 },
      after: { price: "price_30" },
    });
    expect(
      introSchedulePhases({
        priceIds: ["price_30"],
        startDate: 1,
        introPriceId: "price_49",
        monthlyPriceId: "price_30",
      }),
    ).toBeNull();
  });
  it("keeps the first month free, then schedules 6 paid months from its end", () => {
    const sub = {
      priceIds: ["price_49"],
      startDate: 1000,
      trialEnd: 5000,
      introPriceId: "price_49",
      monthlyPriceId: "price_30",
    };
    expect(introSchedulePhases({ ...sub, now: 1010 })).toEqual({
      freeUntil: 5000,
      intro: { price: "price_49", start_date: 5000, months: 6 },
      after: { price: "price_30" },
    });
    expect(introSchedulePhases({ ...sub, now: 5000 })?.freeUntil).toBeNull();
  });
  it("adds up monthly revenue in dollars", () => {
    expect(monthlyRevenue([4900, 4900, 3000])).toBe(128);
    expect(monthlyRevenue([])).toBe(0);
  });
  it("sorts members into paying, complimentary and test", () => {
    expect(memberKind({ provider: "stripe" })).toBe("paying");
    expect(memberKind({ provider: "manual" })).toBe("complimentary");
    expect(memberKind({ provider: "manual", manual_kind: "complimentary" })).toBe(
      "complimentary",
    );
    expect(memberKind({ provider: "manual", manual_kind: "test" })).toBe("test");
    expect(memberKind({ provider: "manual", manual_kind: "paid" })).toBe("paying");
  });
});
