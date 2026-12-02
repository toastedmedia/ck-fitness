import { NextResponse, type NextRequest } from "next/server";
import {
  addDays,
  dayKey,
  dayOfWeek,
  fillPush,
  hourIn,
  pushRuleDue,
  weekStart,
  weeklyCheckinDue,
  workoutReminderDue,
  type PushRule,
} from "@ck/core";
import { cronGuard } from "@/lib/cron";
import { sendMemberEmail } from "@/lib/email/send";
import { sendPush } from "@/lib/push";
import { loadPushSettings } from "@/lib/push-settings";
import { createAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Kinds written by this job; they count toward the daily limit for automatic pushes. */
const AUTO_KINDS = [
  "workout",
  "daily",
  "weekly",
  "checkin",
  "restart",
  "progress",
  "water",
];

/**
 * Hourly: the automatic reminders (Admin -> Messages -> Automatic pushes). Each one is written to the
 * member's in-app notification list AND pushed to her phone (if she allowed notifications). Every
 * reminder is de-duplicated by key, so running twice in an hour (or a retry) never repeats one, and
 * each member gets at most `maxPerDay` of them a day. Respects her Profile notification switches.
 */
export async function GET(request: NextRequest) {
  const denied = cronGuard(request);
  if (denied) return denied;
  const db = createAdminSupabase();
  const settings = await loadPushSettings();
  const R = settings.rules;
  const now = new Date();
  const { data: profiles } = await db
    .from("profiles")
    .select("user_id,first_name,timezone,last_active_at,created_at")
    .eq("onboarding_complete", true);
  const { data: prefs } = await db
    .from("notification_preferences")
    .select("user_id,workout,water,weekly_checkin");
  const pref = new Map(
    (
      (prefs ?? []) as {
        user_id: string;
        workout: boolean;
        water: boolean;
        weekly_checkin: boolean;
      }[]
    ).map((p) => [p.user_id, p]),
  );
  const { data: plans } = await db
    .from("accountability_plans")
    .select("user_id,reminder_time");
  const plan = new Map(
    ((plans ?? []) as { user_id: string; reminder_time: string }[]).map((p) => [
      p.user_id,
      p.reminder_time,
    ]),
  );
  let created = 0;
  let pushed = 0;

  for (const p of (profiles ?? []) as {
    user_id: string;
    first_name: string | null;
    timezone: string;
    last_active_at: string | null;
    created_at: string;
  }[]) {
    const today = dayKey(now, p.timezone);
    const hour = hourIn(now, p.timezone);
    const dow = dayOfWeek(today);
    const vars: Record<string, string> = { first_name: p.first_name?.trim() || "there" };
    const pr = pref.get(p.user_id);
    const daily = pr?.workout !== false;

    // How many automatic reminders she already had today (the daily limit).
    let sentToday: number | null = null;
    const underLimit = async () => {
      if (sentToday === null) {
        const { count } = await db
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", p.user_id)
          .in("kind", AUTO_KINDS)
          .like("dedupe_key", `%:${today}`);
        sentToday = count ?? 0;
      }
      return sentToday < settings.maxPerDay;
    };
    const hasKey = async (key: string) => {
      const { count } = await db
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", p.user_id)
        .eq("dedupe_key", key);
      return (count ?? 0) > 0;
    };

    const send = async (key: string, kind: string, rule: PushRule, body?: string) => {
      if (!(await underLimit())) return;
      const title = fillPush(rule.title, vars);
      const text = fillPush(body ?? rule.body, vars);
      const link = fillPush(rule.link, vars) || "/home";
      const { error } = await db
        .from("notifications")
        .insert({ user_id: p.user_id, kind, title, body: text, link, dedupe_key: key });
      if (error) return; // a duplicate key just means it was already sent
      created++;
      if (key.endsWith(`:${today}`)) sentToday = (sentToday ?? 0) + 1;
      await sendPush(p.user_id, { title, body: text, link });
      pushed++;
      // The two accountability nudges that are worth an email too.
      if (kind === "checkin") await sendMemberEmail(p.user_id, "checkin_reminder");
      if (kind === "restart") await sendMemberEmail(p.user_id, "we_miss_you");
    };

    // Workout day reminder: her own reminder time, planned workout days only.
    let workoutDoneToday = false;
    if (daily && (R.workout.on || R.morning.on)) {
      const { data: acts } = await db
        .from("scheduled_actions")
        .select("status")
        .eq("user_id", p.user_id)
        .eq("action_type", "workout")
        .eq("scheduled_for", today);
      const planned = (acts ?? []).some(
        (a: { status: string }) => a.status === "planned",
      );
      workoutDoneToday = (acts ?? []).some(
        (a: { status: string }) => a.status === "completed",
      );
      if (
        R.workout.on &&
        workoutReminderDue(
          hour,
          plan.get(p.user_id) ?? "07:00",
          planned,
          workoutDoneToday,
        )
      )
        await send(`workout:${today}`, "workout", R.workout);
    }

    // Morning: start your day, with her next lesson when she has started a training.
    if (
      daily &&
      pushRuleDue(R.morning, hour, dow) &&
      !workoutDoneToday &&
      !(await hasKey(`workout:${today}`)) &&
      !(await hasKey(`morning:${today}`))
    ) {
      const { data: enr } = await db
        .from("program_enrollments")
        .select("current_lesson_id,status,programs(slug,title)")
        .eq("user_id", p.user_id)
        .neq("status", "completed")
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      const e = enr as {
        current_lesson_id: string | null;
        programs: { slug: string; title: string } | null;
      } | null;
      let body: string | undefined = R.morning.bodyNoTraining;
      vars.next_link = "/programs";
      if (e?.programs) {
        vars.training = e.programs.title;
        vars.next_link = `/programs/${e.programs.slug}`;
        vars.next_lesson = "your next session";
        if (e.current_lesson_id) {
          const { data: l } = await db
            .from("lessons")
            .select("title")
            .eq("id", e.current_lesson_id)
            .maybeSingle();
          if (l?.title) {
            vars.next_lesson = String(l.title);
            vars.next_link = `/programs/${e.programs.slug}/${e.current_lesson_id}`;
          }
        }
        body = undefined; // the main text, with the training filled in
      }
      await send(`morning:${today}`, "daily", R.morning, body);
    }

    // Midday: water and meals (skipped once she has 1.5 L logged).
    if (daily && pushRuleDue(R.midday, hour, dow) && !(await hasKey(`midday:${today}`))) {
      const { data: w } = await db
        .from("habit_logs")
        .select("value")
        .eq("user_id", p.user_id)
        .eq("habit_type", "water_ml")
        .eq("log_date", today);
      const total = (w ?? []).reduce(
        (sum: number, r: { value: number }) => sum + Number(r.value),
        0,
      );
      if (total < 1500) await send(`midday:${today}`, "daily", R.midday);
    }

    // Old opt-in water nudge (Profile -> Water reminders), only when the midday push is off.
    if (!R.midday.on && pr?.water === true && hour >= 14 && hour < 20) {
      const { data: w } = await db
        .from("habit_logs")
        .select("value")
        .eq("user_id", p.user_id)
        .eq("habit_type", "water_ml")
        .eq("log_date", today);
      const total = (w ?? []).reduce(
        (sum: number, r: { value: number }) => sum + Number(r.value),
        0,
      );
      if (total < 1000)
        await send(`water:${today}`, "water", {
          ...R.midday,
          title: "Time for some water",
          body: "A glass now keeps you on track.",
          link: "/home",
        });
    }

    // Evening: daily check-in, unless done.
    if (
      daily &&
      pushRuleDue(R.evening, hour, dow) &&
      !(await hasKey(`evening:${today}`))
    ) {
      const { data: ci } = await db
        .from("daily_checkins")
        .select("check_date")
        .eq("user_id", p.user_id)
        .eq("check_date", today)
        .maybeSingle();
      if (!ci) await send(`evening:${today}`, "daily", R.evening);
    }

    // End of week: progress photos, unless she already added some this week.
    if (
      pr?.weekly_checkin !== false &&
      pushRuleDue(R.weekly_wrap, hour, dow) &&
      !(await hasKey(`weekly:${today}`))
    ) {
      const { data: ph } = await db
        .from("progress_photos")
        .select("id")
        .eq("user_id", p.user_id)
        .eq("week_start", weekStart(today))
        .limit(1);
      if (!ph?.length) await send(`weekly:${today}`, "weekly", R.weekly_wrap);
    }

    // Monthly: measurements if none in 30 days (day 1 to 7 of the month).
    if (R.measurements.on && Number(today.slice(8)) <= 7 && hour >= 10) {
      const { data: m } = await db
        .from("body_measurements")
        .select("log_date")
        .eq("user_id", p.user_id)
        .order("log_date", { ascending: false })
        .limit(1)
        .maybeSingle();
      const stale =
        !m ||
        (new Date(`${today}T00:00:00Z`).getTime() -
          new Date(`${m.log_date}T00:00:00Z`).getTime()) /
          86_400_000 >
          30;
      if (stale) await send(`measure:${today.slice(0, 7)}`, "progress", R.measurements);
    }

    // Monday morning: the weekly check-in for the week that just ended, once per week, for everyone
    // who joined before today. Never on Friday, never on the day they join.
    if (
      R.checkin_monday.on &&
      pr?.weekly_checkin !== false &&
      weeklyCheckinDue({
        today,
        dayOfWeek: dow,
        hour,
        joinedDay: dayKey(new Date(p.created_at), p.timezone),
      })
    ) {
      const thisWeek = weekStart(today);
      const lastWeek = addDays(thisWeek, -7);
      const { data: ci } = await db
        .from("weekly_checkins")
        .select("id")
        .eq("user_id", p.user_id)
        .eq("week_start", lastWeek)
        .maybeSingle();
      if (!ci) await send(`checkin-mon:${thisWeek}`, "checkin", R.checkin_monday);
    }

    // Three quiet days: one friendly restart note per quiet stretch.
    if (
      R.restart.on &&
      daily &&
      p.last_active_at &&
      now.getTime() - new Date(p.last_active_at).getTime() >= 3 * 86_400_000 &&
      hour >= 9 &&
      hour < 21
    ) {
      await send(
        `restart:${dayKey(new Date(p.last_active_at), p.timezone)}`,
        "restart",
        R.restart,
      );
    }
  }
  return NextResponse.json({ members: profiles?.length ?? 0, created, pushed });
}
