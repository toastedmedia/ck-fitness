import { describe, expect, it } from "vitest";
import {
  DEFAULT_BOOKING_SETTINGS,
  cutRange,
  dayCells,
  mergeRanges,
  zonedTime,
} from "./booking";

const TZ = "America/Vancouver";
// 2026-10-07 is a Wednesday (weekday 2), before BC's clock change, so every tz database agrees.
const day = "2026-10-07";
const at = (hhmm: string) => zonedTime(day, hhmm, TZ).toISOString();

describe("Block time day view", () => {
  const base = {
    day,
    settings: { ...DEFAULT_BOOKING_SETTINGS, slotMinutes: 15, minNoticeMinutes: 0 },
    availability: [{ weekday: 2, start: "08:00", end: "09:00" }],
    blocks: [{ starts_at: at("08:15"), ends_at: at("08:30") }],
    google: [{ starts_at: at("08:30"), ends_at: at("08:45") }],
    bookings: [{ starts_at: at("08:45"), ends_at: at("09:00"), name: "Harpreet" }],
    now: new Date("2026-10-01T00:00:00Z"),
  };
  it("gives every slot with its state", () => {
    const cells = dayCells(base);
    expect(cells.map((c) => [c.label, c.state, c.who ?? ""])).toEqual([
      ["8:00 AM", "free", ""],
      ["8:15 AM", "blocked", ""],
      ["8:30 AM", "google", ""],
      ["8:45 AM", "booked", "Harpreet"],
    ]);
  });
  it("marks slots inside the notice period as past", () => {
    const cells = dayCells({ ...base, now: new Date(at("08:10")) });
    expect(cells[0].state).toBe("past");
  });
  it("merges touching slots into one block", () => {
    expect(
      mergeRanges([
        { start: at("08:15"), end: at("08:30") },
        { start: at("08:00"), end: at("08:15") },
        { start: at("09:00"), end: at("09:15") },
      ]),
    ).toEqual([
      { start: at("08:00"), end: at("08:30") },
      { start: at("09:00"), end: at("09:15") },
    ]);
  });
  it("opens a time inside a longer block, keeping the rest", () => {
    const block = { starts_at: at("08:00"), ends_at: at("12:00") };
    expect(cutRange(block, [{ start: at("09:00"), end: at("09:15") }])).toEqual([
      { starts_at: at("08:00"), ends_at: at("09:00") },
      { starts_at: at("09:15"), ends_at: at("12:00") },
    ]);
    expect(cutRange(block, [{ start: at("07:00"), end: at("13:00") }])).toEqual([]);
  });
});
