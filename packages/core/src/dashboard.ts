/** Time ranges and buckets for the admin Today dashboard (Vancouver time). */
import { addDays, dayKey, dayOfWeek } from "./dates";
import { zonedTime } from "./booking";

export type DashRange = "today" | "7d" | "30d" | "q";
export const DASH_RANGES: { key: DashRange; label: string; prev: string }[] = [
  { key: "today", label: "Today", prev: "yesterday" },
  { key: "7d", label: "7 days", prev: "the 7 days before" },
  { key: "30d", label: "30 days", prev: "the 30 days before" },
  { key: "q", label: "Quarter", prev: "the quarter before" },
];
export function dashRange(v: string | undefined | null): DashRange {
  return DASH_RANGES.some((r) => r.key === v) ? (v as DashRange) : "7d";
}

export type Bucket = { label: string; start: Date; end: Date };
export type DashWindow = {
  range: DashRange;
  start: Date;
  end: Date;
  prevStart: Date;
  buckets: Bucket[];
  /** "hour", "day" or "week": what one chart point is. */
  unit: "hour" | "day" | "week";
  days: number;
};

const short = (key: string) =>
  new Date(`${key}T12:00:00Z`).toLocaleDateString("en-CA", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

/** The window for a range ending now: buckets run oldest first; the last one holds "now". */
export function dashWindow(range: DashRange, now: Date, tz: string): DashWindow {
  const today = dayKey(now, tz);
  const midnight = (k: string) => zonedTime(k, "00:00", tz);
  const buckets: Bucket[] = [];
  if (range === "today") {
    for (let h = 0; h < 24; h++) {
      const start = zonedTime(today, `${String(h).padStart(2, "0")}:00`, tz);
      const end =
        h === 23
          ? midnight(addDays(today, 1))
          : zonedTime(today, `${String(h + 1).padStart(2, "0")}:00`, tz);
      buckets.push({ label: `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`, start, end });
    }
    const start = midnight(today);
    return {
      range,
      start,
      end: midnight(addDays(today, 1)),
      prevStart: midnight(addDays(today, -1)),
      buckets,
      unit: "hour",
      days: 1,
    };
  }
  if (range === "q") {
    const thisMonday = addDays(today, -dayOfWeek(today));
    for (let w = 12; w >= 0; w--) {
      const k = addDays(thisMonday, -7 * w);
      buckets.push({
        label: `Wk of ${short(k)}`,
        start: midnight(k),
        end: midnight(addDays(k, 7)),
      });
    }
    const first = addDays(thisMonday, -84);
    return {
      range,
      start: midnight(first),
      end: midnight(addDays(thisMonday, 7)),
      prevStart: midnight(addDays(first, -91)),
      buckets,
      unit: "week",
      days: 91,
    };
  }
  const n = range === "7d" ? 7 : 30;
  for (let i = n - 1; i >= 0; i--) {
    const k = addDays(today, -i);
    buckets.push({ label: short(k), start: midnight(k), end: midnight(addDays(k, 1)) });
  }
  const first = addDays(today, -(n - 1));
  return {
    range,
    start: midnight(first),
    end: midnight(addDays(today, 1)),
    prevStart: midnight(addDays(first, -n)),
    buckets,
    unit: "day",
    days: n,
  };
}

/** How many timestamps fall in each bucket. */
export function bucketCounts(
  times: (string | null | undefined)[],
  buckets: Bucket[],
): number[] {
  const out = buckets.map(() => 0);
  for (const t of times) {
    if (!t) continue;
    const ms = new Date(t).getTime();
    const i = buckets.findIndex((b) => ms >= b.start.getTime() && ms < b.end.getTime());
    if (i >= 0) out[i]++;
  }
  return out;
}

/** How many timestamps fall in [from, to). */
export function countBetween(
  times: (string | null | undefined)[],
  from: Date,
  to: Date,
): number {
  const a = from.getTime(),
    b = to.getTime();
  return times.filter((t) => {
    if (!t) return false;
    const ms = new Date(t).getTime();
    return ms >= a && ms < b;
  }).length;
}

/** Whole-number % change, or null when there is nothing to compare with. */
export function pctChange(now: number, before: number): number | null {
  if (before <= 0) return null;
  return Math.round(((now - before) / before) * 100);
}

/** A share as a whole percent (0 when the base is empty). */
export function pct(part: number, whole: number): number {
  return whole > 0 ? Math.min(100, Math.round((part / whole) * 100)) : 0;
}
