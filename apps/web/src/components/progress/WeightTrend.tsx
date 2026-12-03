"use client";

import { useState } from "react";
import { calcBmi, displayWeight, weightUnit, type Units } from "@ck/core";
import { TapChart } from "./TapChart";

const RANGES = [
  ["1M", 31],
  ["3M", 92],
  ["All", 100000],
] as const;

const fmtDay = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-CA", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

/** Weight over time with 1 month / 3 months / all tabs, and the numbers that matter. */
export function WeightTrend({
  points,
  startKg,
  heightCm,
  units,
  today,
}: {
  points: { date: string; kg: number }[];
  startKg: number | null;
  heightCm: number | null;
  units: Units;
  today: string;
}) {
  const [range, setRange] = useState<(typeof RANGES)[number][0]>("3M");
  const days = RANGES.find((r) => r[0] === range)![1];
  const cutoff = new Date(Date.parse(`${today}T00:00:00Z`) - days * 86400_000)
    .toISOString()
    .slice(0, 10);
  const shown = points.filter((p) => p.date >= cutoff);
  const u = weightUnit(units);
  const w = (kg: number) => displayWeight(kg, units);
  const latest = points.length ? points[points.length - 1].kg : null;
  const first = shown.length ? shown[0].kg : null;
  const rangeChange = latest != null && first != null ? latest - first : null;
  const sinceStart = latest != null && startKg ? latest - startKg : null;
  const lowest = shown.length ? Math.min(...shown.map((p) => p.kg)) : null;
  const healthy =
    heightCm != null
      ? {
          from: w(18.5 * (heightCm / 100) ** 2),
          to: w(24.9 * (heightCm / 100) ** 2),
          label: "healthy range",
        }
      : undefined;
  const sign = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "");
  return (
    <section
      aria-label="Weight"
      className="rounded-card border border-line bg-surface p-4"
    >
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-accent-strong">
          Weight
        </p>
        <div
          className="flex gap-1 rounded-full bg-page p-1"
          role="tablist"
          aria-label="Time range"
        >
          {RANGES.map(([k]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={range === k}
              onClick={() => setRange(k)}
              className={`min-h-7 rounded-full px-3 text-[11px] font-bold ${range === k ? "bg-brand text-white" : "text-brand"}`}
            >
              {k}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-2xl bg-page p-2">
          <p className="text-[10px] text-muted">Now</p>
          <p className="text-base font-extrabold tabular-nums text-brand">
            {latest != null ? `${w(latest)}` : "–"}
            <span className="text-[10px] font-semibold text-muted"> {u}</span>
          </p>
        </div>
        <div className="rounded-2xl bg-page p-2">
          <p className="text-[10px] text-muted">This range</p>
          <p
            className={`text-base font-extrabold tabular-nums ${rangeChange != null && rangeChange < 0 ? "text-[#3f9d6b]" : "text-brand"}`}
          >
            {rangeChange != null
              ? `${sign(rangeChange)}${w(Math.abs(rangeChange))}`
              : "–"}
          </p>
        </div>
        <div className="rounded-2xl bg-page p-2">
          <p className="text-[10px] text-muted">Since you started</p>
          <p
            className={`text-base font-extrabold tabular-nums ${sinceStart != null && sinceStart < 0 ? "text-[#3f9d6b]" : "text-brand"}`}
          >
            {sinceStart != null ? `${sign(sinceStart)}${w(Math.abs(sinceStart))}` : "–"}
          </p>
        </div>
      </div>
      <div className="mt-2">
        <TapChart
          label="Your weight over time"
          unit={` ${u}`}
          points={shown.map((p) => ({ label: fmtDay(p.date), value: w(p.kg) }))}
          band={healthy}
        />
      </div>
      <p className="mt-1 text-[11px] text-muted">
        {lowest != null && shown.length > 1
          ? `Lowest in this range: ${w(lowest)} ${u}. `
          : ""}
        {latest != null && heightCm && healthy
          ? `BMI now ${calcBmi(latest, heightCm)}; a healthy weight for your height is ${healthy.from}–${healthy.to} ${u}. `
          : ""}
        Weigh in about once a week, same time of day; daily ups and downs are normal.
      </p>
    </section>
  );
}
