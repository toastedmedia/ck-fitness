import { describe, expect, it } from "vitest";
import {
  bucketCounts,
  countBetween,
  dashRange,
  dashWindow,
  pct,
  pctChange,
} from "./dashboard";

const TZ = "America/Vancouver";
const now = new Date("2026-06-10T19:30:00Z"); // 12:30 PM in Vancouver (UTC-7)

describe("dashboard ranges", () => {
  it("falls back to 7 days", () => {
    expect(dashRange("q")).toBe("q");
    expect(dashRange("nope")).toBe("7d");
    expect(dashRange(undefined)).toBe("7d");
  });
  it("today has 24 hourly buckets from local midnight", () => {
    const w = dashWindow("today", now, TZ);
    expect(w.buckets).toHaveLength(24);
    expect(w.start.toISOString()).toBe("2026-06-10T07:00:00.000Z");
    expect(w.buckets[12].label).toBe("12 PM");
    expect(w.prevStart.toISOString()).toBe("2026-06-09T07:00:00.000Z");
  });
  it("7 days ends today and compares with the week before", () => {
    const w = dashWindow("7d", now, TZ);
    expect(w.buckets).toHaveLength(7);
    expect(w.start.toISOString()).toBe("2026-06-04T07:00:00.000Z");
    expect(w.prevStart.toISOString()).toBe("2026-05-28T07:00:00.000Z");
    expect(w.buckets[6].label).toBe("Jun 10");
  });
  it("quarter is 13 weeks starting on Mondays", () => {
    const w = dashWindow("q", now, TZ);
    expect(w.buckets).toHaveLength(13);
    expect(w.buckets[12].start.toISOString()).toBe("2026-06-08T07:00:00.000Z");
  });
  it("counts into buckets and windows", () => {
    const w = dashWindow("7d", now, TZ);
    const times = [
      "2026-06-10T08:00:00Z",
      "2026-06-10T18:00:00Z",
      "2026-06-04T07:00:00Z",
      "2026-06-03T12:00:00Z",
      null,
    ];
    expect(bucketCounts(times, w.buckets)).toEqual([1, 0, 0, 0, 0, 0, 2]);
    expect(countBetween(times, w.start, w.end)).toBe(3);
    expect(countBetween(times, w.prevStart, w.start)).toBe(1);
  });
  it("percentages", () => {
    expect(pctChange(12, 10)).toBe(20);
    expect(pctChange(5, 0)).toBeNull();
    expect(pct(3, 4)).toBe(75);
    expect(pct(1, 0)).toBe(0);
  });
});
