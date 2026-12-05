/**
 * Daily sending ("a little each day") and email tracking rules for lead emails. Pure functions.
 */
import { dayKey, hourIn } from "./dates";

export const SEND_TZ = "America/Vancouver";
/** Daily sending only happens between these hours (Vancouver). */
export const SEND_FROM_HOUR = 9;
export const SEND_UNTIL_HOUR = 19;
export const DEFAULT_DAILY_PLAN = "30, 100, 150, 200, 250, 300";

/** "30, 100, 150" -> [30, 100, 150]. Null when there is nothing usable. */
export function parseDailyPlan(input: unknown): number[] | null {
  const parts = Array.isArray(input) ? input : String(input ?? "").split(/[,;\s]+/);
  const plan = parts
    .map((p) => Math.floor(Number(p)))
    .filter((n) => Number.isFinite(n) && n >= 1)
    .map((n) => Math.min(n, 2000))
    .slice(0, 60);
  return plan.length ? plan : null;
}

/**
 * How many may go out right now. Each day that already had sends moves one step along the plan (the
 * last number repeats). Nothing outside sending hours.
 */
export function dailyAllowance(plan: number[], sentAt: string[], now: Date): number {
  if (!plan.length) return 0;
  const hour = hourIn(now, SEND_TZ);
  if (hour < SEND_FROM_HOUR || hour >= SEND_UNTIL_HOUR) return 0;
  const today = dayKey(now, SEND_TZ);
  const earlier = new Set<string>();
  let todayCount = 0;
  for (const iso of sentAt) {
    const day = dayKey(new Date(iso), SEND_TZ);
    if (day === today) todayCount++;
    else if (day < today) earlier.add(day);
  }
  return Math.max(0, plan[Math.min(earlier.size, plan.length - 1)]! - todayCount);
}

/** A reason to stop sending automatically, or null. Protects the sender's reputation. */
export function sendingProblem(c: {
  sent: number;
  bounced: number;
  complained: number;
}): string | null {
  if (c.sent >= 20 && c.bounced / c.sent > 0.05)
    return `Paused: ${c.bounced} of ${c.sent} emails bounced (more than 5%). Check the list before resuming.`;
  if (c.complained >= 2 && c.complained / Math.max(1, c.sent) > 0.002)
    return `Paused: ${c.complained} people marked the email as spam. Check who it goes to before resuming.`;
  return null;
}

/**
 * Only a rejected message (bad address or content) is given up on. Limits, outages and account
 * problems stay in the queue and are tried again.
 */
export function isTemporarySendError(status: number): boolean {
  return status !== 400 && status !== 422;
}

/**
 * Sends every web link in an email through our counter. The unsubscribe link is never touched.
 * `wrap` receives the real address and returns the tracked one.
 */
export function trackLinks(
  html: string,
  text: string,
  wrap: (url: string) => string,
): { html: string; text: string } {
  const skip = (u: string) => u.includes("/api/email/");
  const unescape = (u: string) => u.replace(/&amp;/g, "&");
  return {
    html: html.replace(/<a href="(https:\/\/[^"]+)"/g, (all, u: string) =>
      skip(u) ? all : `<a href="${wrap(unescape(u)).replace(/&/g, "&amp;")}"`,
    ),
    // Punctuation that ends a sentence is not part of the address.
    text: text.replace(/https:\/\/[^\s<>")]*[^\s<>").,;:!?]/g, (u) =>
      skip(u) ? u : wrap(u),
    ),
  };
}

export interface EmailResult {
  status: "pending" | "sent" | "failed" | "skipped";
  delivered: boolean;
  bounced: boolean;
  complained: boolean;
  opened: boolean;
  clicked: boolean;
  /** Has an app account. */
  joined: boolean;
  /** Has signed in on the phone app. */
  app: boolean;
  /** Has app notifications on. */
  push: boolean;
  /** "paid" = pays through Stripe; "given" = access switched on by the team. */
  member: "paid" | "given" | null;
}

export const RESULT_FILTERS = [
  { key: "all", label: "Everyone" },
  { key: "waiting", label: "Waiting to send" },
  { key: "problem", label: "Bounced or not sent" },
  { key: "not_opened", label: "Didn't open" },
  { key: "opened_no_click", label: "Opened, didn't click" },
  { key: "clicked", label: "Clicked" },
  { key: "clicked_no_join", label: "Clicked, didn't join" },
  { key: "quiet", label: "Sent, not joined" },
  { key: "joined", label: "Joined" },
  { key: "app", label: "Using the app" },
  { key: "members", label: "Members" },
] as const;
export type ResultFilter = (typeof RESULT_FILTERS)[number]["key"];

export function matchesResult(r: EmailResult, filter: ResultFilter): boolean {
  switch (filter) {
    case "waiting":
      return r.status === "pending";
    case "problem":
      return r.bounced || r.complained || r.status === "failed" || r.status === "skipped";
    case "not_opened":
      return r.status === "sent" && !r.opened && !r.clicked && !r.joined && !r.bounced;
    case "opened_no_click":
      return r.status === "sent" && r.opened && !r.clicked && !r.joined && !r.bounced;
    case "clicked":
      return r.clicked;
    case "clicked_no_join":
      return r.clicked && !r.joined;
    case "quiet":
      return r.status === "sent" && !r.joined && !r.bounced;
    case "joined":
      return r.joined;
    case "app":
      return r.app;
    case "members":
      return r.member !== null;
    default:
      return true;
  }
}

/** Counts for the results panel. "Joined" and later steps count only people the email was sent to. */
export function resultTotals(rows: EmailResult[]) {
  const sent = rows.filter((r) => r.status === "sent");
  const n = (f: (r: EmailResult) => boolean) => sent.filter(f).length;
  return {
    total: rows.length,
    waiting: rows.filter((r) => r.status === "pending").length,
    sent: sent.length,
    delivered: n((r) => r.delivered),
    bounced: n((r) => r.bounced),
    complained: n((r) => r.complained),
    opened: n((r) => r.opened || r.clicked),
    clicked: n((r) => r.clicked),
    joined: n((r) => r.joined),
    app: n((r) => r.app),
    push: n((r) => r.push),
    paid: n((r) => r.member === "paid"),
    given: n((r) => r.member === "given"),
  };
}
