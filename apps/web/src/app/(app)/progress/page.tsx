import type { Metadata } from "next";
import Link from "next/link";
import {
  addDays,
  asUnits,
  displayWeight,
  lengthUnit,
  weekStart,
  weightUnit,
} from "@ck/core";
import { BarChart } from "@/components/app/charts";
import { Button, Flash } from "@/components/app/ui";
import { MealPlanCard } from "@/components/home/MealPlanCard";
import { BmiCard } from "@/components/progress/BmiCard";
import { CheckinTrends } from "@/components/progress/CheckinTrends";
import { MeasurementTrends } from "@/components/progress/MeasurementTrends";
import { WaterWeek } from "@/components/progress/WaterWeek";
import { WeightTrend } from "@/components/progress/WeightTrend";
import { getContext } from "@/lib/app";
import { mealPlanLocked } from "@/lib/viewer";
import { coachGate } from "@/lib/coach/access";
import { flags } from "@/lib/flags";
import { logMeasurements } from "../actions";

export const metadata: Metadata = { title: "Progress" };

const num = (v: string, label: string) => (
  <label className="text-xs font-semibold">
    {label}
    <input
      name={v}
      type="number"
      inputMode="decimal"
      step="0.1"
      min={1}
      max={299}
      className="mt-1 min-h-11 w-full rounded-2xl border-2 border-line bg-surface px-3 text-sm"
    />
  </label>
);

export default async function ProgressPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const { supabase, user, today, goals, profile } = await getContext();
  const units = asUnits(profile?.units);
  const since = addDays(weekStart(today), -28);
  const [ob, weighs, meas, acts, water, checkins, coach] = await Promise.all([
    supabase
      .from("onboarding_profiles")
      .select("height_cm,starting_weight_kg")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("weigh_ins")
      .select("log_date,weight_kg")
      .eq("user_id", user.id)
      .order("log_date")
      .limit(400),
    supabase
      .from("body_measurements")
      .select("*")
      .eq("user_id", user.id)
      .order("log_date", { ascending: false })
      .limit(12),
    supabase
      .from("scheduled_actions")
      .select("scheduled_for")
      .eq("user_id", user.id)
      .eq("action_type", "workout")
      .eq("status", "completed")
      .gte("scheduled_for", since),
    supabase
      .from("habit_logs")
      .select("log_date,value")
      .eq("user_id", user.id)
      .eq("habit_type", "water_ml")
      .gte("log_date", addDays(today, -6)),
    supabase
      .from("weekly_checkins")
      .select(
        "week_start,planned_workouts,completed_workouts,energy,sleep,soreness,confidence",
      )
      .eq("user_id", user.id)
      .order("week_start", { ascending: false })
      .limit(8),
    coachGate(),
  ]);

  const w = ((weighs.data ?? []) as { log_date: string; weight_kg: number }[]).map(
    (p) => ({
      date: p.log_date,
      kg: Number(p.weight_kg),
    }),
  );
  const heightCm = Number(ob.data?.height_cm ?? 0) || null;
  const startKg = Number(ob.data?.starting_weight_kg ?? 0) || (w[0]?.kg ?? null);
  const latestKg = w.length ? w[w.length - 1].kg : null;

  const counts = new Map<string, number>();
  for (const a of (acts.data ?? []) as { scheduled_for: string }[]) {
    const k = weekStart(a.scheduled_for);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const thisWeek = weekStart(today);
  const bars = Array.from({ length: 5 }, (_, i) => {
    const k = addDays(thisWeek, (i - 4) * 7);
    return { x: k.slice(5), y: counts.get(k) ?? 0, highlight: k === thisWeek };
  });
  const totalWorkouts = bars.reduce((a, b) => a + b.y, 0);
  const best = Math.max(...bars.map((b) => b.y));

  const perDay = new Map<string, number>();
  for (const r of (water.data ?? []) as { log_date: string; value: number }[])
    perDay.set(r.log_date, (perDay.get(r.log_date) ?? 0) + Number(r.value));
  const waterDays = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(today, i - 6);
    return { date: d, ml: perDay.get(d) ?? 0 };
  });

  const change = latestKg != null && startKg != null ? latestKg - startKg : null;
  const name = profile?.first_name ?? "";

  return (
    <>
      <h1 className="sr-only">Progress</h1>
      {sp.saved ? <Flash>Saved. Nice work.</Flash> : null}
      {sp.error ? <Flash tone="error">Enter at least one measurement.</Flash> : null}

      <section className="rounded-card bg-brand p-4 text-white">
        <p className="text-[12px] opacity-80">
          {name ? `${name}, your` : "Your"} progress
        </p>
        <div className="mt-2 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-white/10 p-2.5">
            <b className="block text-xl tabular-nums">
              {change != null
                ? `${change > 0 ? "+" : change < 0 ? "−" : ""}${displayWeight(Math.abs(change), units)}`
                : "–"}
            </b>
            <span className="text-[10px] opacity-80">
              {weightUnit(units)} since start
            </span>
          </div>
          <div className="rounded-2xl bg-white/10 p-2.5">
            <b className="block text-xl tabular-nums">{totalWorkouts}</b>
            <span className="text-[10px] opacity-80">workouts in 5 weeks</span>
          </div>
          <div className="rounded-2xl bg-white/10 p-2.5">
            <b className="block text-xl tabular-nums">
              {waterDays.filter((d) => d.ml >= goals.waterTargetMl).length}/7
            </b>
            <span className="text-[10px] opacity-80">water days</span>
          </div>
        </div>
      </section>

      <WeightTrend
        points={w}
        startKg={startKg}
        heightCm={heightCm}
        units={units}
        today={today}
      />

      <BmiCard
        weightKg={latestKg ?? startKg}
        heightCm={heightCm}
        units={units}
        coach={coach.access === "open"}
        firstName={name || undefined}
      />

      <section
        aria-label="Workouts per week"
        className="rounded-card border border-line bg-surface p-4"
      >
        <div className="flex items-center justify-between">
          <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-accent-strong">
            Workouts per week
          </p>
          <span className="text-[11.5px] font-bold text-brand">
            {best > 0 ? `Best week: ${best}` : "Your first week starts now"}
          </span>
        </div>
        <div className="mt-2">
          <BarChart label="Workouts completed in the last five weeks" bars={bars} />
        </div>
      </section>

      <WaterWeek days={waterDays} target={goals.waterTargetMl} />

      <MeasurementTrends
        rows={(meas.data ?? []) as Record<string, number | string | null>[]}
        units={units}
      >
        <details className="mt-3">
          <summary className="flex min-h-10 cursor-pointer items-center text-[12px] font-bold text-brand underline underline-offset-4">
            Log measurements ({lengthUnit(units)})
          </summary>
          <form action={logMeasurements} className="mt-2 grid grid-cols-2 gap-2">
            {num("waist", "Waist")}
            {num("hips", "Hips")}
            {num("bust", "Bust or chest")}
            {num("thigh", "Thigh")}
            {num("arm", "Arm")}
            <div className="col-span-2">
              <Button variant="primary" className="w-full">
                Save measurements
              </Button>
            </div>
          </form>
        </details>
      </MeasurementTrends>

      <CheckinTrends
        rows={(checkins.data ?? []) as Parameters<typeof CheckinTrends>[0]["rows"]}
      />

      {flags.progressPhotos ? (
        <Link
          href="/progress/photos"
          className="flex items-center gap-3 rounded-card border border-line bg-surface p-4"
        >
          <span
            aria-hidden="true"
            className="grid size-11 place-items-center rounded-full bg-page text-xl"
          >
            📸
          </span>
          <span className="min-w-0 flex-1">
            <b className="block text-[14px] text-brand">Progress photos</b>
            <span className="text-[12px] text-muted">
              Same pose, same light, every 4 weeks. The camera sees what the scale
              can&apos;t.
            </span>
          </span>
          <span aria-hidden="true" className="text-muted">
            ›
          </span>
        </Link>
      ) : null}

      <MealPlanCard title={null} locked={await mealPlanLocked()} />
    </>
  );
}
