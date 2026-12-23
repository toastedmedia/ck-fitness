import { describe, expect, it } from "vitest";
import {
  cleanReport,
  isReportDay,
  readReportReminder,
  readReports,
  reportKey,
  reportReminderDue,
  reportReminderEmail,
  reportTotals,
} from "./daily-report";
import { renderCampaign } from "./campaigns";

const row = (day: string, value: object) => ({ key: reportKey(day), value });

describe("daily report", () => {
  it("cleans what was typed", () => {
    const r = cleanReport("2026-12-23", {
      contacted: "5",
      consults: -2,
      sales: "x",
      sessions: 1e9,
      done: "  Called leads\r\nPosted  ",
      needs: 7,
    });
    expect(r).toMatchObject({ contacted: 5, consults: 0, sales: 0, sessions: 999 });
    expect(r.done).toBe("Called leads\nPosted");
    expect(r.needs).toBe("");
  });

  it("only takes real days that have happened", () => {
    const today = "2026-12-23";
    expect(isReportDay("2026-12-23", today)).toBe(true);
    expect(isReportDay("2026-12-24", today)).toBe(false);
    expect(isReportDay("2026-11-31", today)).toBe(false);
    expect(isReportDay("2026-13-01", today)).toBe(false);
    expect(isReportDay("2026-01-01", today)).toBe(false);
    expect(isReportDay(undefined, today)).toBe(false);
  });

  it("adds up a week without the day before it", () => {
    const reports = readReports([
      row("2026-12-16", { sales: 9 }),
      row("2026-12-17", { sales: 1, contacted: 4 }),
      row("2026-12-23", { sales: 2, contacted: 5 }),
      { key: "something_else", value: { sales: 50 } },
    ]);
    expect(reports.map((r) => r.day)).toEqual(["2026-12-23", "2026-12-17", "2026-12-16"]);
    expect(reportTotals(reports, "2026-12-23", 7)).toMatchObject({
      from: "2026-12-17",
      filled: 2,
      sales: 3,
      contacted: 9,
    });
  });
});

describe("report reminder", () => {
  it("is on at 9 PM until someone changes it", () => {
    const s = readReportReminder(null);
    expect(s).toMatchObject({ on: true, hour: 21, last_sent: null });
    expect(reportReminderDue(s, "2026-12-23", 20)).toBe(false);
    expect(reportReminderDue(s, "2026-12-23", 21)).toBe(true);
  });
  it("goes out once a day and stays off when switched off", () => {
    const s = readReportReminder({ last_sent: "2026-12-23", hour: 18 });
    expect(reportReminderDue(s, "2026-12-23", 22)).toBe(false);
    expect(reportReminderDue(s, "2026-12-24", 18)).toBe(true);
    expect(reportReminderDue({ ...s, on: false }, "2026-12-24", 22)).toBe(false);
  });
  it("links to the day it asks about", () => {
    const mail = renderCampaign(
      reportReminderEmail("2026-12-23", "Wednesday, December 23"),
      {},
      { siteUrl: "https://app.test" },
    );
    expect(mail.html).toContain("https://app.test/admin/reports?day=2026-12-23");
    expect(mail.subject).toContain("Wednesday, December 23");
  });
});
