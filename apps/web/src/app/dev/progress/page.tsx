import { notFound } from "next/navigation";
import { buildWeek, type ActionStatus } from "@ck/core";
import { BmiCard } from "@/components/progress/BmiCard";
import { CheckinTrends } from "@/components/progress/CheckinTrends";
import { MeasurementTrends } from "@/components/progress/MeasurementTrends";
import { WaterWeek } from "@/components/progress/WaterWeek";
import { WeightTrend } from "@/components/progress/WeightTrend";
import { CommitmentEditor } from "@/components/week/CommitmentEditor";
import { MilestoneBadges } from "@/components/week/Milestones";
import { WeekStrip } from "@/components/week/WeekStrip";

export const dynamic = "force-dynamic";

/** Development-only preview of the Progress, My Week and BMI pieces with sample data. 404 in production. */
export default function DevProgress() {
  if (process.env.NODE_ENV === "production" && !process.env.CK_DEV_PREVIEW) notFound();
  const today = "2026-12-02";
  const actions: { id: string; scheduled_for: string; status: ActionStatus }[] = [
    { id: "a", scheduled_for: "2026-11-30", status: "completed" },
    { id: "b", scheduled_for: "2026-12-01", status: "planned" },
    { id: "c", scheduled_for: "2026-12-02", status: "planned" },
    { id: "d", scheduled_for: "2026-12-04", status: "planned" },
  ];
  const week = buildWeek("2026-11-30", today, actions);
  const weights = [
    88, 87.6, 87.9, 87.1, 86.8, 86.4, 86.9, 86.1, 85.7, 85.9, 85.2, 85,
  ].map((kg, i) => ({
    date: new Date(Date.UTC(2026, 8, 10 + i * 7)).toISOString().slice(0, 10),
    kg,
  }));
  return (
    <div data-design="v2" className="min-h-dvh bg-page pb-32">
      <main className="mx-auto flex max-w-xl flex-col gap-3 px-4 pt-6">
        <h1 className="text-xl font-bold text-brand">
          Preview: Home / My Week / Progress
        </h1>
        <WeekStrip
          week={week}
          completed={1}
          target={3}
          consistency={33}
          streak={4}
          todayHref="/home"
        />
        <BmiCard
          weightKg={85}
          heightCm={164.5}
          units="metric"
          compact
          coach
          firstName="Chanveer"
        />
        <WeightTrend
          points={weights}
          startKg={88}
          heightCm={164.5}
          units="metric"
          today={today}
        />
        <BmiCard
          weightKg={85}
          heightCm={164.5}
          units="metric"
          coach
          firstName="Chanveer"
        />
        <WaterWeek
          days={[
            "2026-11-26",
            "2026-11-27",
            "2026-11-28",
            "2026-11-29",
            "2026-11-30",
            "2026-12-01",
            "2026-12-02",
          ].map((date, i) => ({
            date,
            ml: [1800, 2400, 1200, 2600, 2000, 900, 2200][i],
          }))}
          target={2000}
        />
        <MeasurementTrends
          units="metric"
          rows={[
            { log_date: "2026-09-10", waist_cm: 96, hips_cm: 112, arm_cm: 34 },
            { log_date: "2026-10-10", waist_cm: 94, hips_cm: 111, arm_cm: 33.5 },
            { log_date: "2026-11-10", waist_cm: 92.5, hips_cm: 110, arm_cm: 33 },
          ]}
        />
        <CheckinTrends
          rows={[
            {
              week_start: "2026-11-09",
              energy: 2,
              sleep: 3,
              confidence: 2,
              soreness: 3,
              completed_workouts: 2,
              planned_workouts: 3,
            },
            {
              week_start: "2026-11-16",
              energy: 3,
              sleep: 3,
              confidence: 3,
              soreness: 2,
              completed_workouts: 3,
              planned_workouts: 3,
            },
            {
              week_start: "2026-11-23",
              energy: 4,
              sleep: 4,
              confidence: 4,
              soreness: 2,
              completed_workouts: 3,
              planned_workouts: 3,
            },
          ]}
        />
        <CommitmentEditor days={[0, 2, 4]} target={3} time="07:00" />
        <MilestoneBadges earned={["first_workout", "three_workouts"]} />
      </main>
    </div>
  );
}
