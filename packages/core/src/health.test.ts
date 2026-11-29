import { describe, expect, it } from "vitest";
import {
  cleanHealthSteps,
  cleanHealthWeight,
  healthSyncStart,
  stepUpdates,
} from "./health";

const today = "2026-11-29";

describe("cleanHealthSteps", () => {
  it("keeps days in the last week, rounds and caps them", () => {
    expect(
      cleanHealthSteps(
        [
          { date: "2026-11-29", steps: 4321.6 },
          { date: "2026-11-23", steps: 250000 },
          { date: "2026-11-22", steps: 9000 }, // 7 days back: outside the window
          { date: "2026-11-30", steps: 10 }, // future
          { date: "nope", steps: 5 },
          { date: "2026-11-28", steps: -3 },
        ],
        today,
      ),
    ).toEqual([
      { date: "2026-11-23", steps: 100000 },
      { date: "2026-11-29", steps: 4322 },
    ]);
  });
  it("keeps one value per day and ignores junk", () => {
    expect(
      cleanHealthSteps(
        [
          { date: today, steps: 10 },
          { date: today, steps: 30 },
        ],
        today,
      ),
    ).toEqual([{ date: today, steps: 30 }]);
    expect(cleanHealthSteps("x", today)).toEqual([]);
  });
});

describe("stepUpdates", () => {
  it("only raises numbers, never lowers what she typed, skips zero days", () => {
    expect(
      stepUpdates({ "2026-11-28": 8000, "2026-11-29": 1000 }, [
        { date: "2026-11-27", steps: 0 },
        { date: "2026-11-28", steps: 6000 },
        { date: "2026-11-29", steps: 4000 },
      ]),
    ).toEqual([{ date: "2026-11-29", steps: 4000 }]);
  });
});

describe("cleanHealthWeight", () => {
  it("accepts a recent believable weight, rounded to 0.1 kg", () => {
    expect(cleanHealthWeight({ date: "2026-11-20", kg: 68.26 }, today)).toEqual({
      date: "2026-11-20",
      kg: 68.3,
    });
  });
  it("rejects old, future or impossible weights", () => {
    expect(cleanHealthWeight({ date: "2026-10-01", kg: 68 }, today)).toBeNull();
    expect(cleanHealthWeight({ date: "2026-12-01", kg: 68 }, today)).toBeNull();
    expect(cleanHealthWeight({ date: today, kg: 12 }, today)).toBeNull();
    expect(cleanHealthWeight(null, today)).toBeNull();
  });
});

describe("healthSyncStart", () => {
  it("covers today and the 6 days before", () => {
    expect(healthSyncStart(today)).toBe("2026-11-23");
  });
});
