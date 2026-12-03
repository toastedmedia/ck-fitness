"use client";

import Link from "next/link";
import { useState } from "react";
import type { WeekDay } from "@ck/core";
import { Ring } from "./Ring";

const SHORT = ["M", "T", "W", "T", "F", "S", "S"];
const FULL = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
const DETAIL = {
  done: "Workout done. Lovely work.",
  planned: "Workout planned.",
  missed: "This workout was missed. You can move it to another day.",
  rescheduled: "This workout was moved to another day.",
  rest: "Rest day: recovery is part of the plan.",
} as const;

/**
 * This week, interactive: tap a day to see what it holds. A ring for the weekly target, the streak,
 * and the day's next step (today's workout, or move a missed one).
 */
export function WeekStrip({
  week,
  completed,
  target,
  consistency,
  streak,
  todayHref,
  showLink = true,
}: {
  week: WeekDay[];
  completed: number;
  target: number;
  consistency: number;
  streak: number;
  todayHref?: string | null;
  showLink?: boolean;
}) {
  const todayIdx = Math.max(
    0,
    week.findIndex((d) => d.isToday),
  );
  const [sel, setSel] = useState(todayIdx);
  const day = week[sel];
  const left = Math.max(0, target - completed);
  return (
    <section
      aria-label="This week"
      className="rounded-card border border-line bg-surface p-4"
    >
      <div className="flex items-center gap-4">
        <Ring
          value={target ? completed / target : 0}
          label={`${completed} of ${target} workouts done this week`}
        >
          <span className="leading-none">
            <b className="block text-lg tabular-nums text-brand">
              {completed}/{target}
            </b>
            <span className="text-[9.5px] text-muted">workouts</span>
          </span>
        </Ring>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold text-brand">
            {left === 0 ? "Weekly goal reached!" : `${left} to go this week`}
          </p>
          <p className="text-[12px] text-muted">
            Consistency {consistency}%{streak >= 2 ? ` · 🔥 ${streak}-day streak` : ""}
          </p>
          {showLink ? (
            <Link
              href="/accountability"
              className="mt-1 inline-flex min-h-8 items-center text-[11.5px] font-bold text-brand underline underline-offset-4"
            >
              My week
            </Link>
          ) : null}
        </div>
      </div>

      <ol
        className="mt-4 grid grid-cols-7 gap-1"
        role="tablist"
        aria-label="Days this week"
      >
        {week.map((d, i) => (
          <li key={d.date} className="flex justify-center">
            <button
              type="button"
              role="tab"
              aria-selected={sel === i}
              aria-label={`${FULL[d.dow]}${d.isToday ? " (today)" : ""}: ${d.state}`}
              onClick={() => setSel(i)}
              className={`flex w-full flex-col items-center gap-1 rounded-2xl py-1.5 text-[10.5px] transition-colors ${sel === i ? "bg-brand text-white" : "text-muted"}`}
            >
              {SHORT[d.dow]}
              <span
                className={`grid size-7 place-items-center rounded-full border-2 text-[11px] font-bold ${
                  d.state === "done"
                    ? "border-[#3f9d6b] bg-[#3f9d6b] text-white"
                    : d.state === "planned"
                      ? sel === i
                        ? "border-white"
                        : "border-brand"
                      : d.state === "missed"
                        ? "border-dashed border-[#d8613a] text-[#d8613a]"
                        : sel === i
                          ? "border-white/40"
                          : "border-line"
                }`}
              >
                {d.state === "done"
                  ? "✓"
                  : d.state === "missed"
                    ? "!"
                    : d.state === "planned"
                      ? "•"
                      : ""}
              </span>
            </button>
          </li>
        ))}
      </ol>
      <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-page px-3 py-2.5">
        <p className="text-[12.5px] leading-snug">
          <b className="text-brand">
            {FULL[day.dow]}
            {day.isToday ? " (today)" : ""}:
          </b>{" "}
          {DETAIL[day.state]}
        </p>
        {day.isToday && day.state === "planned" && todayHref ? (
          <Link
            href={todayHref}
            className="inline-flex min-h-9 shrink-0 items-center rounded-full bg-brand px-3 text-[11.5px] font-bold text-white"
          >
            Start
          </Link>
        ) : day.state === "missed" ? (
          <Link
            href="/accountability#missed"
            className="inline-flex min-h-9 shrink-0 items-center rounded-full border-2 border-brand px-3 text-[11.5px] font-bold text-brand"
          >
            Move it
          </Link>
        ) : null}
      </div>
    </section>
  );
}
