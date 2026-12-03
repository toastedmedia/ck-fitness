"use client";

import { useState } from "react";

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Water for the last 7 days: tap a bar to see that day. */
export function WaterWeek({
  days,
  target,
}: {
  days: { date: string; ml: number }[];
  target: number;
}) {
  const [sel, setSel] = useState(days.length - 1);
  const hit = days.filter((d) => d.ml >= target).length;
  const max = Math.max(target, ...days.map((d) => d.ml));
  const d = days[sel];
  const avg =
    Math.round(days.reduce((a, x) => a + x.ml, 0) / Math.max(1, days.length) / 100) / 10;
  return (
    <section
      aria-label="Water"
      className="rounded-card border border-line bg-surface p-4"
    >
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-accent-strong">
          Water
        </p>
        <span className="text-[11.5px] font-bold text-brand">
          {hit} of 7 days on target
        </span>
      </div>
      <div className="relative mt-3 flex h-28 items-end gap-2">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[#5aa9e6]"
          style={{ bottom: `${(target / max) * 100}%` }}
        />
        {days.map((x, i) => (
          <button
            key={x.date}
            type="button"
            aria-label={`${x.date}: ${(x.ml / 1000).toFixed(1)} litres`}
            aria-pressed={sel === i}
            onClick={() => setSel(i)}
            className="flex h-full flex-1 flex-col items-center justify-end gap-1"
          >
            <span
              className={`w-full rounded-t-lg transition-all ${x.ml >= target ? "bg-[#5aa9e6]" : "bg-[#5aa9e6]/40"} ${sel === i ? "ring-2 ring-brand ring-offset-1" : ""}`}
              style={{ height: `${Math.max(4, (x.ml / max) * 100)}%` }}
            />
          </button>
        ))}
      </div>
      <div className="mt-1 flex gap-2">
        {days.map((x) => (
          <span key={x.date} className="flex-1 text-center text-[9.5px] text-muted">
            {DOW[new Date(`${x.date}T12:00:00Z`).getUTCDay()]}
          </span>
        ))}
      </div>
      <p className="mt-2 rounded-2xl bg-page px-3 py-2 text-[12.5px]">
        <b className="text-brand">{(d.ml / 1000).toFixed(1)} L</b> on{" "}
        {DOW[new Date(`${d.date}T12:00:00Z`).getUTCDay()]}
        {d.ml >= target
          ? " · target reached 💧"
          : ` · ${((target - d.ml) / 1000).toFixed(1)} L short of your goal`}
        <span className="block text-[11px] text-muted">
          Average {avg} L a day this week.
        </span>
      </p>
    </section>
  );
}
