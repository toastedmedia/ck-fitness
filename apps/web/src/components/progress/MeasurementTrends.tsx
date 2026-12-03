"use client";

import { useState } from "react";
import { displayLength, lengthUnit, type Units } from "@ck/core";
import { TapChart } from "./TapChart";

const PARTS = [
  ["waist_cm", "Waist"],
  ["hips_cm", "Hips"],
  ["bust_cm", "Bust"],
  ["thigh_cm", "Thigh"],
  ["arm_cm", "Arm"],
] as const;

const fmtDay = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-CA", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

/** Measurements: pick a body part to see its trend and change since the first log. */
export function MeasurementTrends({
  rows,
  units,
  children,
}: {
  rows: Record<string, number | string | null>[];
  units: Units;
  children?: React.ReactNode;
}) {
  const sorted = [...rows].sort((a, b) =>
    String(a.log_date).localeCompare(String(b.log_date)),
  );
  const available = PARTS.filter(([k]) => sorted.some((r) => r[k] != null));
  const [part, setPart] = useState<string>(available[0]?.[0] ?? "waist_cm");
  const u = lengthUnit(units);
  const series = sorted
    .filter((r) => r[part] != null)
    .map((r) => ({
      label: fmtDay(String(r.log_date)),
      value: displayLength(Number(r[part]), units),
    }));
  const change =
    series.length >= 2
      ? Math.round((series[series.length - 1].value - series[0].value) * 10) / 10
      : null;
  return (
    <section
      aria-label="Measurements"
      className="rounded-card border border-line bg-surface p-4"
    >
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-accent-strong">
          Measurements
        </p>
        <span className="text-[10.5px] text-muted">
          {sorted.length
            ? `Last logged ${fmtDay(String(sorted[sorted.length - 1].log_date))}`
            : "None yet"}
        </span>
      </div>
      {available.length ? (
        <>
          <div
            className="mt-3 flex gap-1.5 overflow-x-auto"
            role="tablist"
            aria-label="Body part"
          >
            {available.map(([k, label]) => {
              const last = [...sorted].reverse().find((r) => r[k] != null)?.[k];
              return (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={part === k}
                  onClick={() => setPart(k)}
                  className={`shrink-0 rounded-2xl px-3 py-2 text-left ${part === k ? "bg-brand text-white" : "bg-page text-brand"}`}
                >
                  <span className="block text-[10px] opacity-80">{label}</span>
                  <b className="text-sm tabular-nums">
                    {last != null ? displayLength(Number(last), units) : "–"}
                  </b>
                </button>
              );
            })}
          </div>
          <div className="mt-2">
            <TapChart
              label="Measurement over time"
              unit={` ${u}`}
              points={series}
              color="#8a6bb8"
            />
          </div>
          {change !== null ? (
            <p className="text-[12px]">
              <b className={change < 0 ? "text-[#3f9d6b]" : "text-brand"}>
                {change > 0 ? "+" : change < 0 ? "−" : ""}
                {Math.abs(change)} {u}
              </b>{" "}
              since your first measurement.
              {change < 0 && part === "waist_cm"
                ? " Inches off your waist is real progress, whatever the scale says."
                : ""}
            </p>
          ) : null}
        </>
      ) : (
        <p className="mt-2 text-[12.5px] text-muted">
          Measure once a month: tape snug, not tight, same spot each time. Inches often
          move before the scale does.
        </p>
      )}
      {children}
    </section>
  );
}
