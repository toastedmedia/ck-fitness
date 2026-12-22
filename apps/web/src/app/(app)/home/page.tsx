import type { Metadata } from "next";
import { formCheckAccess } from "@/lib/form-check";
import Link from "next/link";
import {
  addDays,
  attentionItems,
  buildWeek,
  asUnits,
  displayWeight,
  ckScore,
  daysBetween,
  greeting,
  hourIn,
  MILESTONE_COPY,
  nextMilestone,
  streakDays,
  supportiveLine,
  weekProgress,
  weekStart,
  weighInStatus,
  type ActionStatus,
  type MilestoneType,
} from "@ck/core";
import { Cap, Card, Flash } from "@/components/app/ui";
import { BmiCard } from "@/components/progress/BmiCard";
import { WeekStrip } from "@/components/week/WeekStrip";
import { coachGate } from "@/lib/coach/access";
import { CKScore } from "@/components/home/CKScore";
import { DayProvider } from "@/components/home/DayProvider";
import { HomeHeader } from "@/components/home/HomeHeader";
import { MyCommitment } from "@/components/home/MyCommitment";
import { NeedsAttention } from "@/components/home/NeedsAttention";
import { NextMilestone } from "@/components/home/NextMilestone";
import { TodaysWorkout } from "@/components/home/TodaysWorkout";
import { WaterTracker } from "@/components/home/WaterTracker";
import { WeeklyProgress } from "@/components/home/WeeklyProgress";
import { WeightProgress } from "@/components/home/WeightProgress";
import { getContext } from "@/lib/app";
import { activeDays } from "@/lib/milestones";
import { ensurePlan, ensureWeekPlanned } from "@/lib/plan";
import { getTodayWorkout } from "@/lib/programs";
import { notificationFilter } from "@/lib/notifications-filter";
import { getSwitches } from "@/lib/switches";
import { DIET_LABELS, bannerVisible, currentPlan, effectiveDiet } from "@ck/core";
import { isNativeApp } from "@/lib/native";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { HomeNutritionCard } from "@/components/nutrition/NutritionCards";
import { nutritionSnapshot } from "@/lib/nutrition-summary";
import { MealPlanCard } from "@/components/home/MealPlanCard";
import { HomeBanners } from "@/components/home/HomeBanners";
import { ReferralCard } from "@/components/home/ReferralCard";
import { getViewer } from "@/lib/viewer";
import { getDesign } from "@/lib/design";
import { continueTraining, lessonThumbs } from "@/lib/training-thumbs";
import { ContinueRow } from "@/components/home/v2/ContinueRow";
import { HomeHeaderV2 } from "@/components/home/v2/HomeHeaderV2";
import { ScoreCardV2 } from "@/components/home/v2/ScoreCardV2";
import { TodayV2 } from "@/components/home/v2/TodayV2";

export const metadata: Metadata = { title: "Home" };

/**
 * Home: a premium coaching view. The page only gathers data; each section is its own small
 * component in src/components/home, so the layout can change without touching the queries.
 */
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ log?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await getContext();
  const sw = await getSwitches();
  const visibleNotifications = await notificationFilter();
  const { supabase, user, profile, today, tz, goals } = ctx;
  const name = profile?.first_name ?? "there";
  const plan = await ensurePlan(ctx);
  await ensureWeekPlanned(ctx, plan);
  const start = weekStart(today);

  const [
    unread,
    habits,
    weekActs,
    todayActs,
    weighs,
    checkin,
    dailyCheckin,
    ob,
    newMilestones,
    active,
    workout,
    { viewer, membership },
  ] = await Promise.all([
    (() => {
      const q = supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .is("read_at", null);
      return visibleNotifications ? q.or(visibleNotifications) : q;
    })(),
    supabase
      .from("habit_logs")
      .select("habit_type,value")
      .eq("user_id", user.id)
      .eq("log_date", today),
    supabase
      .from("scheduled_actions")
      .select("id,scheduled_for,status")
      .eq("user_id", user.id)
      .eq("action_type", "workout")
      .gte("scheduled_for", start)
      .lte("scheduled_for", addDays(start, 6)),
    supabase
      .from("scheduled_actions")
      .select("action_type,status")
      .eq("user_id", user.id)
      .eq("scheduled_for", today),
    supabase
      .from("weigh_ins")
      .select("log_date,weight_kg")
      .eq("user_id", user.id)
      .order("log_date", { ascending: true })
      .limit(60),
    supabase
      .from("weekly_checkins")
      .select("id")
      .eq("user_id", user.id)
      .eq("week_start", start)
      .maybeSingle(),
    supabase
      .from("daily_checkins")
      .select("user_id")
      .eq("user_id", user.id)
      .eq("check_date", today)
      .maybeSingle(),
    supabase
      .from("onboarding_profiles")
      .select("height_cm")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("milestones")
      .select("milestone_type")
      .eq("user_id", user.id)
      .eq("seen", false),
    activeDays(ctx),
    getTodayWorkout(ctx),
    getViewer(),
  ]);

  // Today's numbers
  const rows = (habits.data ?? []) as { habit_type: string; value: number }[];
  const waterMl = rows
    .filter((r) => r.habit_type === "water_ml")
    .reduce((s, r) => s + Number(r.value), 0);
  const steps = Number(rows.find((r) => r.habit_type === "steps")?.value ?? 0);
  const todaysActions = (todayActs.data ?? []) as {
    action_type: string;
    status: ActionStatus;
  }[];
  const workoutDone = todaysActions.some(
    (a) => a.action_type === "workout" && a.status === "completed",
  );
  const checkinDone =
    Boolean(dailyCheckin.data) ||
    todaysActions.some((a) => a.action_type === "checkin" && a.status === "completed");

  // This week
  const weekActions = (weekActs.data ?? []) as {
    id: string;
    scheduled_for: string;
    status: ActionStatus;
  }[];
  const week = buildWeek(start, today, weekActions);
  const prog = weekProgress(weekActions);
  const streak = streakDays(active, today);
  const plannedToday = weekActions.find(
    (a) => a.scheduled_for === today && a.status === "planned",
  );
  const workoutScheduled = Boolean(plannedToday) || workoutDone;
  const target = plan.weekly_target_workouts;

  // Weight
  const w = (weighs.data ?? []) as { log_date: string; weight_kg: number }[];
  const lastWeigh = w.length ? w[w.length - 1] : null;
  const weigh = weighInStatus(lastWeigh?.log_date ?? null, today, goals);
  const weighDone = lastWeigh?.log_date === today;
  const units = asUnits(profile?.units);
  const coachOpen = (await coachGate()).access === "open";
  const change =
    w.length >= 2
      ? Math.round((Number(w[w.length - 1].weight_kg) - Number(w[0].weight_kg)) * 10) / 10
      : null;

  // What needs attention
  const missedDay = [...week].reverse().find((d) => d.state === "missed");
  const missedAction = missedDay
    ? weekActions.find(
        (a) => a.scheduled_for === missedDay.date && a.status === "planned",
      )
    : undefined;
  const daysInactive = profile?.last_active_at
    ? daysBetween(profile.last_active_at.slice(0, 10), today)
    : 0;
  const hourNow = hourIn(new Date(), tz);
  const nudgeHour = Number(plan.reminder_time.slice(0, 2)) + 4;
  const attention = attentionItems({
    firstName: name,
    today,
    weigh,
    weighEveryDays: goals.weighInEveryDays,
    checkinDoneThisWeek: Boolean(checkin.data),
    daysInactive,
    missedWorkout:
      missedAction && missedDay ? { id: missedAction.id, date: missedDay.date } : null,
    stillTrainToday:
      Boolean(plannedToday) && !workoutDone && hourNow >= nudgeHour && hourNow < 21,
    paymentProblem: membership.state === "grace",
    startWorkoutHref: workout.href,
  });

  // Milestones and copy
  const earned =
    ((newMilestones.data ?? []) as { milestone_type: MilestoneType }[])
      .map((m) => MILESTONE_COPY[m.milestone_type])
      .find(Boolean) ?? null;
  const milestone = nextMilestone({
    program: workout.section
      ? { sectionTitle: workout.section.title, remaining: workout.section.remaining }
      : null,
    week: { target, completed: prog.completed },
    weeklyCheckinDone: Boolean(checkin.data),
    waterRemainingMl: Math.max(0, goals.waterTargetMl - waterMl),
  });
  const date = new Intl.DateTimeFormat("en-CA", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: tz,
  }).format(new Date());
  const isMember = viewer.entitlement !== "free";
  // Meal plans are for members and staff only (the database hides them from free accounts too).
  const mealPlanLocked = !isMember && viewer.staffRoles.length === 0;
  const native = await isNativeApp();
  // Promo banners (missing table = none, so Home never breaks before the SQL is run).
  const { data: bannerRows } = await supabase
    .from("home_banners")
    .select("id,title,alt,image_path,link_url,audience,starts_at,ends_at,active")
    .eq("active", true)
    .order("sort_order")
    .order("created_at", { ascending: false });
  // Current meal plan for the diet she follows (missing tables = no card).
  const [{ data: dietRow }, { data: dietOb }, { data: planRows }] = await Promise.all([
    supabase.from("member_diet_pref").select("diet").eq("user_id", user.id).maybeSingle(),
    supabase
      .from("onboarding_profiles")
      .select("nutrition_preference")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("diet_plans")
      .select("title,diet,starts_on,ends_on,published")
      .eq("published", true),
  ]);
  const myDiet = effectiveDiet(dietRow?.diet, dietOb?.nutrition_preference);
  const mealPlan = myDiet ? currentPlan(planRows ?? [], myDiet, today) : null;
  // Nutrition card: only when the feature is switched on for members (no queries otherwise).
  const nutrition = await nutritionSnapshot(ctx);
  const banners = (bannerRows ?? [])
    .filter((b) => bannerVisible(b, new Date(), isMember))
    .slice(0, 3)
    .map((b) => ({
      id: b.id as string,
      title: b.title as string,
      alt: b.alt as string,
      link_url: b.link_url as string,
      src: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/program-thumbnails/${b.image_path}`,
    }));

  // Invite card. Tolerates the referral columns not existing yet (card is simply hidden).
  const [refRow, rewardRow] = await Promise.all([
    supabase
      .from("profiles")
      .select("referral_code")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("app_settings")
      .select("value")
      .eq("key", "referral_reward")
      .maybeSingle(),
  ]);
  const refCode =
    (refRow.data as { referral_code?: string } | null)?.referral_code ?? null;
  const joined = refCode
    ? ((
        await createAdminSupabase()
          .from("profiles")
          .select("*", { count: "exact", head: true })
          .eq("referred_by", user.id)
      ).count ?? 0)
    : 0;
  const siteBase = (
    process.env.NEXT_PUBLIC_SITE_URL ?? "https://app.chardikalafitness.com"
  ).replace(/\/$/, "");
  const rewardText =
    !native && typeof rewardRow.data?.value === "string" && rewardRow.data.value.trim()
      ? rewardRow.data.value.trim()
      : null;

  const line = supportiveLine({
    score: ckScore(
      {
        workoutScheduled,
        workoutDone,
        waterMl,
        steps,
        checkinDone,
        weighScheduled: weigh.show || weighDone,
        weighDone,
      },
      goals,
    ),
    streak,
    missed: Boolean(missedAction),
    weekDone: target > 0 && prog.completed >= target,
  });
  const attentionShown = native
    ? attention.filter((i) => i.kind !== "payment")
    : attention;
  const membershipCard =
    !isMember && !native ? (
      <Card className="bg-page">
        <Cap>CK Membership</Cap>
        <h3 className="mt-1 text-[13px] font-bold text-brand">
          Unlock the complete CK experience
        </h3>
        <p className="mt-0.5 text-xs text-muted">
          The full training library and member accountability.
        </p>
        <Link
          href="/membership"
          className="mt-2 inline-flex min-h-11 items-center rounded-button bg-brand px-4 text-xs font-bold text-on-brand"
        >
          See what is included
        </Link>
      </Card>
    ) : null;

  // New design (owners/admins first): same data, new layout. Score first, then today, then trainings.
  const { v2 } = await getDesign();
  if (v2) {
    const lessonId = workout.href?.split("/")[3] ?? null;
    const [thumbs, cont] = await Promise.all([
      lessonThumbs(lessonId ? [lessonId] : []),
      continueTraining(ctx),
    ]);
    const weighOverdue = weigh.show && !weighDone ? (weigh.daysSince ?? null) : null;
    return (
      <>
        <HomeHeaderV2
          date={new Intl.DateTimeFormat("en-CA", {
            weekday: "long",
            month: "short",
            day: "numeric",
            timeZone: tz,
          }).format(new Date())}
          name={name}
          line={line}
          unread={unread.count ?? 0}
          initial={(name[0] ?? "?").toUpperCase()}
        />
        {earned ? <NextMilestone text={null} earned={earned} /> : null}
        {sp.error === "weight" ? (
          <Flash tone="error">Enter a weight between 35 and 300 kg.</Flash>
        ) : null}
        <DayProvider
          initial={{ waterMl, steps, checkinDone }}
          goals={goals}
          workoutScheduled={workoutScheduled}
          workoutDone={workoutDone}
          weighScheduled={weigh.show || weighDone}
          weighDone={weighDone}
        >
          <ScoreCardV2
            name={name}
            streak={streak}
            calories={
              nutrition?.hasTarget
                ? {
                    eaten: Math.round(nutrition.day?.consumed.calories ?? 0),
                    target: nutrition.target?.calories ?? null,
                  }
                : null
            }
            workoutHref={workout.href}
            weighOverdueDays={weighOverdue}
          />
        </DayProvider>
        {/* The weigh-in has its own tile in the score card, so it is not repeated here. */}
        <NeedsAttention
          items={attentionShown.filter((i) => !(i.kind === "weigh_in" && weigh.show))}
        />
        <TodayV2
          workout={workout}
          thumb={lessonId ? (thumbs.get(lessonId) ?? null) : null}
          done={workoutDone}
          restDay={!workoutScheduled}
        />
        {(await formCheckAccess()).allowed ? (
          <Card>
            <Cap>Form check · private test</Cap>
            <h2 className="mt-1 text-[17px] text-brand">Move like Chanveer</h2>
            <p className="mt-0.5 text-xs text-muted">
              Film one set and see how close you are to your coach.
            </p>
            {/* A full page load on purpose: the camera is only allowed on that page. */}
            <a
              href="/form-check"
              className="mt-3 inline-flex min-h-11 items-center rounded-button bg-brand px-4 text-xs font-bold text-on-brand"
            >
              Open the camera
            </a>
          </Card>
        ) : null}
        {nutrition ? <HomeNutritionCard snap={nutrition} /> : null}
        <ContinueRow items={cont} />
        <HomeBanners banners={banners} native={native} />
        <WeekStrip
          week={week}
          completed={prog.completed}
          target={target}
          consistency={prog.consistency}
          streak={streak}
          todayHref={workout.href}
        />
        <WeightProgress
          units={units}
          current={lastWeigh ? displayWeight(Number(lastWeigh.weight_kg), units) : null}
          change={
            change === null
              ? null
              : displayWeight(Math.abs(change), units) * (change < 0 ? -1 : 1)
          }
          points={w.slice(-8).map((p) => ({
            x: p.log_date.slice(5),
            y: displayWeight(Number(p.weight_kg), units),
          }))}
          cycleDays={goals.weighInEveryDays}
          daysSince={weigh.daysSince}
          showForm={sp.log === "weight"}
        />
        <BmiCard
          weightKg={lastWeigh ? Number(lastWeigh.weight_kg) : null}
          heightCm={ob.data?.height_cm ? Number(ob.data.height_cm) : null}
          units={units}
          compact
          coach={coachOpen}
          firstName={name}
        />
        <h2 className="px-0.5 pt-2 text-[17px] text-brand">For you</h2>
        {mealPlanLocked ? (
          <MealPlanCard title={null} locked />
        ) : mealPlan && myDiet ? (
          <MealPlanCard title={mealPlan.title} diet={DIET_LABELS[myDiet]} />
        ) : null}
        <NextMilestone text={milestone?.text ?? null} earned={null} />
        {refCode ? (
          <ReferralCard
            link={`${siteBase}/signup?ref=${refCode}`}
            joined={joined}
            reward={rewardText}
          />
        ) : null}
        {membershipCard}
        {sw.community ? (
          <Link
            href="/community"
            className="flex items-center justify-between gap-3 rounded-card bg-surface p-3.5"
          >
            <span>
              <b className="block text-[14px] text-brand">CK Community</b>
              <span className="text-[12.5px] text-muted">
                Share wins, ask questions, cheer each other on.
              </span>
            </span>
            <span aria-hidden="true" className="text-muted">
              ›
            </span>
          </Link>
        ) : null}
      </>
    );
  }

  return (
    <>
      <HomeHeader
        date={date}
        greeting={greeting(hourNow)}
        name={name}
        line={line}
        unread={unread.count ?? 0}
        initial={(name[0] ?? "?").toUpperCase()}
      />

      {earned ? <NextMilestone text={null} earned={earned} /> : null}

      {sp.error === "weight" ? (
        <Flash tone="error">Enter a weight between 35 and 300 kg.</Flash>
      ) : null}

      <NeedsAttention items={attentionShown} />

      <TodaysWorkout workout={workout} done={workoutDone} restDay={!workoutScheduled} />

      <HomeBanners banners={banners} native={native} />

      {nutrition ? <HomeNutritionCard snap={nutrition} /> : null}

      {mealPlanLocked ? (
        <MealPlanCard title={null} locked />
      ) : mealPlan && myDiet ? (
        <MealPlanCard title={mealPlan.title} diet={DIET_LABELS[myDiet]} />
      ) : null}

      <DayProvider
        initial={{ waterMl, steps, checkinDone }}
        goals={goals}
        workoutScheduled={workoutScheduled}
        workoutDone={workoutDone}
        weighScheduled={weigh.show || weighDone}
        weighDone={weighDone}
      >
        <div className="flex flex-col gap-3">
          <CKScore name={name} />
          <MyCommitment target={target} completed={prog.completed} />
          <WaterTracker />
        </div>
      </DayProvider>

      <WeightProgress
        units={units}
        current={lastWeigh ? displayWeight(Number(lastWeigh.weight_kg), units) : null}
        change={
          change === null
            ? null
            : displayWeight(Math.abs(change), units) * (change < 0 ? -1 : 1)
        }
        points={w.slice(-8).map((p) => ({
          x: p.log_date.slice(5),
          y: displayWeight(Number(p.weight_kg), units),
        }))}
        cycleDays={goals.weighInEveryDays}
        daysSince={weigh.daysSince}
        showForm={sp.log === "weight"}
      />
      <BmiCard
        weightKg={lastWeigh ? Number(lastWeigh.weight_kg) : null}
        heightCm={ob.data?.height_cm ? Number(ob.data.height_cm) : null}
        units={units}
        compact
        coach={coachOpen}
        firstName={name}
      />

      <WeeklyProgress
        week={week}
        completed={prog.completed}
        target={target}
        consistency={prog.consistency}
        streak={streak}
      />

      <NextMilestone text={milestone?.text ?? null} earned={null} />

      {refCode ? (
        <ReferralCard
          link={`${siteBase}/signup?ref=${refCode}`}
          joined={joined}
          reward={rewardText}
        />
      ) : null}

      {membershipCard}

      {sw.community ? (
        <Link
          href="/community"
          className="flex items-center gap-3 rounded-card border border-line bg-surface p-3"
        >
          <span
            aria-hidden="true"
            className="grid size-10 shrink-0 place-items-center rounded-full bg-brand text-on-brand"
          >
            <svg
              viewBox="0 0 24 24"
              className="size-5 fill-none stroke-current"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="9" cy="8" r="3" />
              <path d="M3 20c.5-3.5 3-5 6-5s5.5 1.5 6 5" />
              <circle cx="17" cy="9" r="2.4" />
              <path d="M16 14.2c2.6 0 4.5 1.3 5 4.3" />
            </svg>
          </span>
          <span className="min-w-0 flex-1">
            <b className="block text-[13px] text-brand">CK Community</b>
            <span className="text-[11px] text-muted">
              Share wins, ask questions, cheer each other on.
            </span>
          </span>
          <span aria-hidden="true" className="text-muted">
            ›
          </span>
        </Link>
      ) : null}
    </>
  );
}
