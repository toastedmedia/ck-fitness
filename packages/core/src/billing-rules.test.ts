import { describe, expect, it } from "vitest";
import { renderCampaign } from "./campaigns";
import { EMAIL_LABELS, renderEmail, renderReceipt, type EmailKey } from "./emails";
import { outdatedSubscription, staffManaged, unpaidTooLong } from "./membership";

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

describe("staffManaged", () => {
  const manual = { provider: "manual", entitlement: "ck_member" };
  it("lets a payment take over access given by hand, but not Premium", () => {
    expect(staffManaged(manual, "active")).toBe(false);
    expect(staffManaged(manual, "canceled")).toBe(true);
    expect(staffManaged({ ...manual, entitlement: "ck_premium" }, "active")).toBe(true);
    expect(staffManaged({ provider: "stripe" }, "canceled")).toBe(false);
    expect(staffManaged(null, "active")).toBe(false);
  });
});

describe("membership emails", () => {
  const opts = { siteUrl: "https://app.test" };
  const receipt = {
    email: "p@example.com",
    amount: 24150,
    tax: 1150,
    currency: "cad",
    date: "June 1, 2026",
    invoiceUrl: "https://invoice.stripe.com/i/x",
    first: true,
    hasAccount: false,
  };
  it("tells a new buyer to sign up with the same email and get the app", () => {
    const e = renderReceipt(receipt, opts);
    expect(e.text).toContain("$241.50 CAD (including $11.50 CAD tax)");
    expect(e.text).toContain("same email, p@example.com");
    expect(e.html).toContain("https://app.test/signup");
    expect(e.html).toContain("apps.apple.com");
  });
  it("keeps a monthly receipt short", () => {
    const e = renderReceipt({ ...receipt, first: false }, opts);
    expect(e.subject).toContain("receipt");
    expect(e.html).not.toContain("apps.apple.com");
  });
  it("puts the WhatsApp button on every email", () => {
    for (const k of Object.keys(EMAIL_LABELS) as EmailKey[])
      expect(renderEmail(k, {}, opts).html).toContain("https://wa.me/16729622219");
    const c = renderCampaign(
      { subject: "s", preheader: "", heading: "", body: "b", ctaLabel: "", ctaUrl: "" },
      {},
      opts,
    );
    expect(c.html).toContain("https://wa.me/16729622219");
    expect(c.text).toContain("https://wa.me/16729622219");
    expect(renderReceipt(receipt, opts).html).toContain("https://wa.me/16729622219");
  });
});
