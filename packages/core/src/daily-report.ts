import { addDays } from "./dates";

/** The end-of-day report: one per Vancouver day, filled in from a 9 PM email. */
export const REPORT_NUMBERS = [
  { key: "contacted", label: "People contacted", hint: "Calls, WhatsApps and emails" },
  {
    key: "consults",
    label: "Consultations done",
    hint: "Calls or meetings that happened",
  },
  { key: "sales", label: "Sales closed", hint: "Paid today" },
  { key: "sessions", label: "Studio sessions", hint: "Sessions coached today" },
] as const;
export const REPORT_TEXTS = [
  { key: "done", label: "What got done", hint: "The main things finished today" },
  {
    key: "needs",
    label: "What needs attention",
    hint: "Anything stuck, or that you need help with",
  },
  {
    key: "tomorrow",
    label: "First thing tomorrow",
    hint: "The one or two things that matter",
  },
] as const;

export type ReportNumber = (typeof REPORT_NUMBERS)[number]["key"];
export type ReportText = (typeof REPORT_TEXTS)[number]["key"];
export type ReportNumbers = Record<ReportNumber, number>;
export interface DailyReport extends ReportNumbers, Record<ReportText, string> {
  /** Vancouver day (YYYY-MM-DD). */
  day: string;
  /** Who saved it last, and when. */
  by: string;
  at: string;
}

export const REPORT_TEXT_MAX = 2000;
/** How far back a missed day can still be filled in. */
export const REPORT_BACK_DAYS = 60;
const PREFIX = "daily_report:";
export const reportKey = (day: string) => `${PREFIX}${day}`;

const count = (v: unknown) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), 999) : 0;
};
const words = (v: unknown) =>
  (typeof v === "string" ? v : "")
    .replace(/\r\n/g, "\n")
    .trim()
    .slice(0, REPORT_TEXT_MAX);

/** A real day, not in the future and not too long ago. */
export function isReportDay(day: unknown, today: string): day is string {
  return (
    typeof day === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    !Number.isNaN(Date.parse(`${day}T00:00:00Z`)) &&
    addDays(day, 0) === day &&
    day <= today &&
    day >= addDays(today, -REPORT_BACK_DAYS)
  );
}

export function cleanReport(day: string, v: unknown): DailyReport {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return {
    day,
    contacted: count(o.contacted),
    consults: count(o.consults),
    sales: count(o.sales),
    sessions: count(o.sessions),
    done: words(o.done),
    needs: words(o.needs),
    tomorrow: words(o.tomorrow),
    by: words(o.by).slice(0, 120),
    at: typeof o.at === "string" ? o.at : "",
  };
}

/** Reports out of the settings rows they are kept in, newest day first. */
export function readReports(rows: { key: string; value: unknown }[]): DailyReport[] {
  return rows
    .filter((r) => r.key.startsWith(PREFIX))
    .map((r) => cleanReport(r.key.slice(PREFIX.length), r.value))
    .sort((a, b) => b.day.localeCompare(a.day));
}

/** Totals for the `days` days ending on `to`. */
export function reportTotals(reports: DailyReport[], to: string, days: number) {
  const from = addDays(to, 1 - days);
  const list = reports.filter((r) => r.day >= from && r.day <= to);
  const sum = (k: ReportNumber) => list.reduce((n, r) => n + r[k], 0);
  return {
    from,
    to,
    days,
    filled: list.length,
    contacted: sum("contacted"),
    consults: sum("consults"),
    sales: sum("sales"),
    sessions: sum("sessions"),
    list,
  };
}

// ---------------------------------------------------------------- the reminder email

export interface ReportReminder {
  on: boolean;
  /** Vancouver hour it goes out (0-23). */
  hour: number;
  to: string;
  /** Vancouver day it last went out (YYYY-MM-DD). */
  last_sent: string | null;
}
/** Used until someone saves other settings on the page. */
export const REPORT_REMINDER_DEFAULT: ReportReminder = {
  on: true,
  hour: 21,
  to: "chanveer5310@gmail.com",
  last_sent: null,
};

export function readReportReminder(v: unknown): ReportReminder {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const d = REPORT_REMINDER_DEFAULT;
  const hour = typeof o.hour === "number" ? o.hour : NaN;
  return {
    on: o.on !== false,
    hour: Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : d.hour,
    to: typeof o.to === "string" && o.to ? o.to : d.to,
    last_sent: typeof o.last_sent === "string" ? o.last_sent : null,
  };
}

/** Once a day, from the chosen Vancouver hour until midnight. */
export function reportReminderDue(
  s: ReportReminder,
  today: string,
  hourNow: number,
): boolean {
  return s.on && hourNow >= s.hour && s.last_sent !== today;
}

/** The words of the reminder. The day is in the link, so opening it after midnight still fills the right one. */
export function reportReminderEmail(day: string, dayName: string) {
  return {
    subject: `Your daily report for ${dayName}`,
    preheader: "Four numbers and three short answers. About two minutes.",
    heading: "How did today go?",
    body: [
      "Please fill in today's report before you finish. It takes about two minutes:",
      [
        "- People contacted, consultations, sales and studio sessions",
        "- What got done",
        "- What needs attention, or where you need help",
        "- The first thing for tomorrow",
      ].join("\n"),
      "Short answers are fine.",
    ].join("\n\n"),
    imageUrl: null,
    ctaLabel: "Fill in today's report",
    ctaUrl: `/admin/reports?day=${day}`,
  };
}
