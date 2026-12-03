"use client";

import { useState } from "react";
import { TapChart } from "./TapChart";

const METRICS = [
  ["energy", "Energy", "#e3b341"],
  ["sleep", "Sleep", "#5a7fd6"],
  ["confidence", "Confidence", "#3f9d6b"],
  ["soreness", "Soreness", "#d8613a"],
] as const;

/** Weekly check-ins: switch between energy, sleep, confidence and soreness to see how they move. */
export function CheckinTrends({
  rows,
}: {
  rows: {
    week_start: string;
    energy: number | null;
    sleep: number | null;
    confidence: number | null;
    soreness: number | null;
    completed_workouts: number;
    planned_workouts: number;
  }[];
}) {
  const [m, setM] = useState<(typeof METRICS)[number][0]>("energy");
  const sorted = [...rows].sort((a, b) => a.week_start.localeCompare(b.week_start));
  const metric = METRICS.find((x) => x[0] === m)!;
  const points = sorted
    .filter((r) => r[m] != null)
    .map((r) => ({
      label: new Date(`${r.week_start}T12:00:00Z`).toLocaleDateString("en-CA", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      }),
      value: Number(r[m]),
    }));
  const last = sorted[sorted.length - 1];
  return (
    <section
      aria-label="Weekly check-ins"
      className="rounded-card border border-line bg-surface p-4"
    >
      <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-accent-strong">
        How your weeks feel
      </p>
      {sorted.length === 0 ? (
        <p className="mt-2 text-[12.5px] text-muted">
          Do your Monday check-in and you&apos;ll see your energy, sleep and confidence
          change week by week here.
        </p>
      ) : (
        <>
          <div
            className="mt-3 grid grid-cols-4 gap-1.5"
            role="tablist"
            aria-label="What to show"
          >
            {METRICS.map(([k, label, color]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={m === k}
                onClick={() => setM(k)}
                className={`min-h-9 rounded-full text-[11px] font-bold ${m === k ? "text-white" : "bg-page text-brand"}`}
                style={m === k ? { background: color } : undefined}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="mt-2">
            <TapChart
              label={`${metric[1]} by week`}
              unit="/5"
              points={points}
              color={metric[2]}
              min={1}
              max={5}
            />
          </div>
          {last ? (
            <p className="text-[12px] text-muted">
              Last week: {last.completed_workouts} of {last.planned_workouts} workouts,{" "}
              {metric[1].toLowerCase()} {last[m] ?? "–"}/5.
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
