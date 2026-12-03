"use client";

import Link from "next/link";
import { useState } from "react";
import {
  BMI_BANDS,
  bmiGaugePosition,
  bmiInsight,
  displayWeight,
  weightUnit,
  type BmiBand,
  type Units,
} from "@ck/core";
import { openCoach } from "@/components/coach/AskCoachBar";

const COLORS: Record<BmiBand, string> = {
  under: "#7aa7d9",
  healthy: "#3f9d6b",
  over: "#e3b341",
  obese1: "#e08a3c",
  obese2: "#d8613a",
  obese3: "#b8402f",
};
const MEANING: Record<BmiBand, string> = {
  under:
    "Below 18.5: lower than ideal for your height. Focus on eating enough and building muscle.",
  healthy: "18.5 to 24.9: the healthy range. Keep your strength, energy and habits.",
  over: "25 to 29.9: a little above the healthy range. Small steady changes bring it down.",
  obese1:
    "30 to 34.9: health risks start to rise. Losing 5% of your weight makes a real difference.",
  obese2:
    "35 to 39.9: higher health risk. Steady loss with your doctor's check-ups works best.",
  obese3:
    "40 and above: the highest risk. Gentle, steady steps with support from your doctor.",
};
// The gauge runs from BMI 15 to 45.
const SEGMENTS = BMI_BANDS.map((b) => ({
  ...b,
  start: bmiGaugePosition(Math.max(15, b.from)),
  end: bmiGaugePosition(Math.min(45, b.to)),
}));

/**
 * Her BMI, what it means for her height, a realistic first goal and what to do next.
 * compact (Home): the number, the scale and one line, with "What should I do?" to open the rest.
 */
export function BmiCard({
  weightKg,
  heightCm,
  units,
  compact = false,
  coach = false,
  firstName,
}: {
  weightKg: number | null;
  heightCm: number | null;
  units: Units;
  compact?: boolean;
  coach?: boolean;
  firstName?: string;
}) {
  const info = weightKg && heightCm ? bmiInsight(weightKg, heightCm) : null;
  const [picked, setPicked] = useState<BmiBand | null>(null);
  const [more, setMore] = useState(!compact);
  const u = weightUnit(units);
  const w = (kg: number) => displayWeight(kg, units);

  if (!info)
    return (
      <section className="rounded-card border border-line bg-surface p-4">
        <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-accent-strong">
          BMI
        </p>
        <p className="mt-1 text-sm text-muted">
          {heightCm
            ? "Log your weight to see your BMI and what it means for you."
            : "Add your height and a weigh-in to see your BMI."}
        </p>
        <Link
          href="/home?log=weight#weight"
          className="mt-2 inline-flex min-h-10 items-center rounded-full bg-brand px-4 text-xs font-bold text-white"
        >
          Log weight
        </Link>
      </section>
    );

  const shown = picked ?? info.band;
  const color = COLORS[info.band];
  return (
    <section
      aria-label="Your BMI"
      className="rounded-card border border-line bg-surface p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-accent-strong">
            Your BMI
          </p>
          <p className="mt-0.5 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold tabular-nums text-brand">
              {info.bmi}
            </span>
            <span
              className="rounded-full px-2.5 py-0.5 text-[11px] font-bold text-white"
              style={{ background: color }}
            >
              {info.label}
            </span>
          </p>
        </div>
        <div className="text-right text-[11px] leading-tight text-muted">
          Healthy for your height
          <b className="block text-[13px] text-brand tabular-nums">
            {w(info.healthyKg.low)}–{w(info.healthyKg.high)} {u}
          </b>
        </div>
      </div>

      {/* The scale: tap a colour to see what that range means. */}
      <div className="relative mt-4 pt-3">
        <span
          aria-hidden="true"
          className="absolute top-0 -translate-x-1/2 text-[11px] font-bold text-brand"
          style={{ left: `${bmiGaugePosition(info.bmi) * 100}%` }}
        >
          ▼
        </span>
        <div
          className="flex h-3 overflow-hidden rounded-full"
          role="group"
          aria-label="BMI ranges"
        >
          {SEGMENTS.map((s) => (
            <button
              key={s.key}
              type="button"
              aria-label={`${s.label}: ${MEANING[s.key]}`}
              aria-pressed={shown === s.key}
              onClick={() => setPicked(picked === s.key ? null : s.key)}
              className={`h-full transition-opacity ${shown === s.key ? "opacity-100" : "opacity-45"}`}
              style={{ width: `${(s.end - s.start) * 100}%`, background: COLORS[s.key] }}
            />
          ))}
        </div>
        <div className="relative mt-1 h-3 text-[9.5px] text-muted">
          {[18.5, 25, 30, 35, 40].map((t) => (
            <span
              key={t}
              className="absolute -translate-x-1/2 tabular-nums"
              style={{ left: `${bmiGaugePosition(t) * 100}%` }}
            >
              {t}
            </span>
          ))}
        </div>
      </div>
      <p className="mt-2 rounded-2xl bg-page px-3 py-2 text-[12.5px] leading-snug">
        <b style={{ color: COLORS[shown] }}>
          {BMI_BANDS.find((b) => b.key === shown)!.label}.
        </b>{" "}
        {picked ? MEANING[picked] : info.summary}
      </p>

      {info.band !== "healthy" ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="rounded-2xl border border-line p-3">
            <p className="text-[10.5px] text-muted">First goal</p>
            <p className="text-lg font-extrabold tabular-nums text-brand">
              {info.toHealthyKg > 0 ? "−" : "+"}
              {w(info.firstGoalKg!)} {u}
            </p>
            <p className="text-[10.5px] text-muted">about {info.firstGoalWeeks} weeks</p>
          </div>
          <div className="rounded-2xl border border-line p-3">
            <p className="text-[10.5px] text-muted">To the healthy range</p>
            <p className="text-lg font-extrabold tabular-nums text-brand">
              {info.toHealthyKg > 0 ? "−" : "+"}
              {w(Math.abs(info.toHealthyKg))} {u}
            </p>
            <p className="text-[10.5px] text-muted">one step at a time</p>
          </div>
        </div>
      ) : null}

      {compact && !more ? (
        <button
          type="button"
          onClick={() => setMore(true)}
          className="mt-3 inline-flex min-h-10 items-center text-[12px] font-bold text-brand underline underline-offset-4"
        >
          What should I do?
        </button>
      ) : (
        <div className="mt-3">
          <p className="text-[12px] font-bold text-brand">
            {firstName ? `${firstName}, here's` : "Here's"} what to do next
          </p>
          <ol className="mt-1.5 flex flex-col gap-1.5">
            {info.steps.map((s, i) => (
              <li key={s} className="flex gap-2 text-[12.5px] leading-snug">
                <span
                  aria-hidden="true"
                  className="grid size-5 shrink-0 place-items-center rounded-full bg-brand text-[10px] font-bold text-white"
                >
                  {i + 1}
                </span>
                {s}
              </li>
            ))}
          </ol>
          {info.southAsianNote ? (
            <p className="mt-2 text-[11px] leading-snug text-muted">
              For South Asian women, health risks start at a lower BMI (about 23), so
              keeping an eye on your waist matters too.
            </p>
          ) : null}
          <p className="mt-2 text-[10.5px] leading-snug text-muted">
            BMI is a rough guide: it does not see muscle or where weight sits. Your waist,
            strength and energy tell the rest of the story.
          </p>
          {coach ? (
            <button
              type="button"
              onClick={() =>
                openCoach(
                  `My BMI is ${info.bmi} (${info.label}). What does it mean for me, and what should I do this week?`,
                )
              }
              className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-full bg-brand px-4 text-xs font-bold text-white"
            >
              Ask Coach about my BMI
            </button>
          ) : null}
        </div>
      )}
    </section>
  );
}
