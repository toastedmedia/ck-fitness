import { describe, expect, it } from "vitest";
import {
  dailyAllowance,
  isTemporarySendError,
  matchesResult,
  parseDailyPlan,
  resultTotals,
  type EmailResult,
  sendingProblem,
  trackLinks,
} from "./drip";

describe("parseDailyPlan", () => {
  it("reads numbers and ignores junk", () => {
    expect(parseDailyPlan("30, 100,150 ; x, 0, -4, 99999")).toEqual([30, 100, 150, 2000]);
    expect(parseDailyPlan("")).toBeNull();
    expect(parseDailyPlan(undefined)).toBeNull();
  });
});

describe("dailyAllowance", () => {
  // June dates: Vancouver is UTC-7 under every time-zone database.
  const at = (day: string, hourUtc: number) =>
    new Date(`${day}T${String(hourUtc).padStart(2, "0")}:00:00Z`);
  const plan = [30, 100, 150];
  const many = (day: string, n: number) => Array(n).fill(`${day}T18:00:00Z`);
  it("sends only between 9 am and 7 pm", () => {
    expect(dailyAllowance(plan, [], at("2026-06-01", 15))).toBe(0); // 8 am
    expect(dailyAllowance(plan, [], at("2026-06-01", 16))).toBe(30); // 9 am
    expect(dailyAllowance(plan, [], new Date("2026-06-02T02:00:00Z"))).toBe(0); // 7 pm
  });
  it("counts what already went today and steps up on later days", () => {
    expect(dailyAllowance(plan, many("2026-06-01", 12), at("2026-06-01", 20))).toBe(18);
    expect(dailyAllowance(plan, many("2026-06-01", 30), at("2026-06-02", 17))).toBe(100);
    const two = [...many("2026-06-01", 30), ...many("2026-06-02", 100)];
    expect(dailyAllowance(plan, two, at("2026-06-03", 17))).toBe(150);
    expect(
      dailyAllowance(plan, [...two, ...many("2026-06-03", 150)], at("2026-06-09", 17)),
    ).toBe(150);
  });
});

describe("sendingProblem", () => {
  it("pauses on many bounces or spam reports, not on a stray one", () => {
    expect(sendingProblem({ sent: 100, bounced: 3, complained: 0 })).toBeNull();
    expect(sendingProblem({ sent: 10, bounced: 5, complained: 0 })).toBeNull();
    expect(sendingProblem({ sent: 100, bounced: 6, complained: 0 })).toContain("bounced");
    expect(sendingProblem({ sent: 300, bounced: 0, complained: 1 })).toBeNull();
    expect(sendingProblem({ sent: 300, bounced: 0, complained: 2 })).toContain("spam");
  });
});

describe("isTemporarySendError", () => {
  it("gives up only on a rejected message", () => {
    expect(isTemporarySendError(403)).toBe(true);
    expect(isTemporarySendError(429)).toBe(true);
    expect(isTemporarySendError(503)).toBe(true);
    expect(isTemporarySendError(422)).toBe(false);
  });
});

describe("trackLinks", () => {
  it("wraps links but never the unsubscribe link", () => {
    const wrap = (u: string) => `https://x.test/c?u=${encodeURIComponent(u)}&s=1`;
    const r = trackLinks(
      '<a href="https://a.test/p?x=1&amp;y=2">Go</a> <a href="https://app/api/email/unsubscribe?t=1">U</a>',
      "Go: https://a.test/p\nUnsubscribe: https://app/api/email/unsubscribe?t=1",
      wrap,
    );
    expect(r.html).toContain(
      'href="https://x.test/c?u=https%3A%2F%2Fa.test%2Fp%3Fx%3D1%26y%3D2&amp;s=1"',
    );
    expect(r.html).toContain('href="https://app/api/email/unsubscribe?t=1"');
    expect(r.text).toContain("Go: https://x.test/c?u=https%3A%2F%2Fa.test%2Fp&s=1");
    expect(r.text).toContain("Unsubscribe: https://app/api/email/unsubscribe?t=1");
  });
});

describe("email results", () => {
  const row = (over: Partial<EmailResult>): EmailResult => ({
    status: "sent",
    delivered: false,
    bounced: false,
    complained: false,
    opened: false,
    clicked: false,
    joined: false,
    app: false,
    push: false,
    member: null,
    ...over,
  });
  const rows = [
    row({ clicked: true, joined: true, app: true, member: "paid" }),
    row({ bounced: true }),
    row({ status: "pending", joined: true }),
    row({}),
  ];
  it("counts the funnel from sent emails only", () => {
    expect(resultTotals(rows)).toMatchObject({
      total: 4,
      waiting: 1,
      sent: 3,
      bounced: 1,
      opened: 1,
      clicked: 1,
      joined: 1,
      app: 1,
      paid: 1,
    });
  });
  it("filters people", () => {
    expect(rows.filter((r) => matchesResult(r, "quiet"))).toHaveLength(1);
    expect(rows.filter((r) => matchesResult(r, "problem"))).toHaveLength(1);
    expect(rows.filter((r) => matchesResult(r, "joined"))).toHaveLength(2);
  });
});
