import type { Metadata } from "next";
import Link from "next/link";
import {
  addDays,
  buildWeek,
  streakDays,
  weekProgress,
  weekStart,
  MILESTONE_COPY,
  type ActionStatus,
  type MilestoneType,
} from "@ck/core";
import { ActionButton } from "@/components/app/ActionButton";
import { Cap, Card, Flash } from "@/components/app/ui";
import { CommitmentEditor } from "@/components/week/CommitmentEditor";
import { MilestoneBadges } from "@/components/week/Milestones";
import { WeekStrip } from "@/components/week/WeekStrip";
import { getTodayWorkout } from "@/lib/programs";
import { NutritionWeekCard } from "@/components/nutrition/NutritionCards";
import { nutritionSnapshot } from "@/lib/nutrition-summary";
import { MealPlanCard } from "@/components/home/MealPlanCard";
import { getContext } from "@/lib/app";
import { mealPlanLocked } from "@/lib/viewer";
import { activeDays } from "@/lib/milestones";
import { AccountabilityInsights } from "@/components/accountability/Insights";
import { ensurePlan, ensureWeekPlanned } from "@/lib/plan";
import { recoverWorkout } from "../actions";

export const metadata: Metadata = { title: "Accountability" };

const NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default async function AccountabilityPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await getContext();
  const { supabase, user, today } = ctx;
  const plan = await ensurePlan(ctx);
  await ensureWeekPlanned(ctx, plan);
  const start = weekStart(today);
  const [acts, checkin, milestones, active, todayWorkout] = await Promise.all([
    supabase
      .from("scheduled_actions")
      .select("id,scheduled_for,status")
      .eq("user_id", user.id)
      .eq("action_type", "workout")
      .gte("scheduled_for", start)
      .lte("scheduled_for", addDays(start, 6)),
    supabase
      .from("weekly_checkins")
      .select("id")
      .eq("user_id", user.id)
      .eq("week_start", start)
      .maybeSingle(),
    supabase
      .from("milestones")
      .select("milestone_type")
      .eq("user_id", user.id)
      .order("achieved_at"),
    activeDays(ctx),
    getTodayWorkout(ctx),
  ]);
  const actions = (acts.data ?? []) as {
    id: string;
    scheduled_for: string;
    status: ActionStatus;
  }[];
  const week = buildWeek(start, today, actions);
  const prog = weekProgress(actions);
  const streak = streakDays(active, today);
  const missed = week
    .filter((d) => d.state === "missed")
    .map((d) => ({
      day: d,
      action: actions.find((a) => a.scheduled_for === d.date && a.status === "planned")!,
    }));
  const earned = ((milestones.data ?? []) as { milestone_type: MilestoneType }[])
    .map((m) => m.milestone_type)
    .filter((m) => MILESTONE_COPY[m]);

  const nutrition = await nutritionSnapshot(ctx);

  return (
    <>
      <h1 className="sr-only">My Week</h1>
      {sp.saved ? <Flash>Saved.</Flash> : null}
      {sp.error === "days" ? (
        <Flash tone="error">Pick at least one training day.</Flash>
      ) : null}

      <WeekStrip
        week={week}
        completed={prog.completed}
        target={Math.max(plan.weekly_target_workouts, prog.planned)}
        consistency={prog.consistency}
        streak={streak}
        todayHref={todayWorkout?.href ?? null}
        showLink={false}
      />

      {missed.map(({ day, action }) =>
        action ? (
          <Card
            key={action.id}
            id="missed"
            className="scroll-mt-4 border-[#ecdca4] bg-[#fbf5e1]"
          >
            <Cap>One missed day does not end the week</Cap>
            <h2 className="mt-1 text-sm font-bold text-brand">
              {NAMES[day.dow]} slipped by. Want to move it?
            </h2>
            <div className="mt-2 flex flex-wrap gap-2">
              <ActionButton
                variant="primary"
                run={recoverWorkout.bind(null, action.id, "reschedule")}
              >
                Reschedule
              </ActionButton>
              <ActionButton run={recoverWorkout.bind(null, action.id, "rest")}>
                Rest
              </ActionButton>
              <ActionButton run={recoverWorkout.bind(null, action.id, "skip")}>
                Skip
              </ActionButton>
              <Link
                href="/accountability/help"
                className="inline-flex min-h-11 items-center px-2 text-xs font-bold text-brand underline underline-offset-4"
              >
                Need help
              </Link>
            </div>
          </Card>
        ) : null,
      )}

      {checkin.data ? (
        <section className="flex items-center gap-3 rounded-card border border-line bg-surface p-4">
          <span
            aria-hidden="true"
            className="grid size-11 place-items-center rounded-full bg-[#e7f4ec] text-xl"
          >
            ✅
          </span>
          <span className="text-[13px]">
            <b className="block text-brand">Weekly check-in done</b>
            <span className="text-muted">Thank you. See you next Monday.</span>
          </span>
        </section>
      ) : (
        <Link
          href="/accountability/checkin"
          className="flex items-center gap-3 rounded-card bg-brand p-4 text-white"
        >
          <span
            aria-hidden="true"
            className="grid size-11 place-items-center rounded-full bg-white/15 text-xl"
          >
            📝
          </span>
          <span className="min-w-0 flex-1 text-[13px]">
            <b className="block text-[15px]">Your weekly check-in</b>
            <span className="opacity-85">
              One minute: how did this week feel? It shapes next week.
            </span>
          </span>
          <span aria-hidden="true">›</span>
        </Link>
      )}

      <CommitmentEditor
        days={plan.preferred_days}
        target={plan.weekly_target_workouts}
        time={plan.reminder_time.slice(0, 5)}
      />

      <MilestoneBadges earned={earned} />

      <AccountabilityInsights />

      {nutrition ? (
        <NutritionWeekCard
          snap={nutrition}
          workouts={{ done: prog.completed, planned: prog.planned }}
        />
      ) : null}

      <MealPlanCard title={null} locked={await mealPlanLocked()} />

      <Link
        href="/accountability/summary"
        className="text-center text-xs font-bold text-brand underline underline-offset-4"
      >
        See your weekly summary
      </Link>
      <Link
        href="/accountability/help"
        className="text-center text-xs font-bold text-brand underline underline-offset-4"
      >
        Need help? Talk to a real person
      </Link>
    </>
  );
}
