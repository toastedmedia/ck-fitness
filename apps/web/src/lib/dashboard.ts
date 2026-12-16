import "server-only";
import {
  bucketCounts,
  countBetween,
  dashWindow,
  dayKey,
  pct,
  pctChange,
  type DashRange,
} from "@ck/core";
import { readAll } from "@/lib/leads";
import type { createAdminSupabase } from "@/lib/supabase/admin";

type Db = ReturnType<typeof createAdminSupabase>;
const TZ = "America/Vancouver";

export type Metric = {
  key: string;
  label: string;
  total: number;
  change: number | null;
  series: number[];
};
export type Dashboard = Awaited<ReturnType<typeof loadDashboard>>;

/** Everything the admin Today page shows, for one time range. Staff accounts are left out. */
export async function loadDashboard(db: Db, range: DashRange, now = new Date()) {
  const w = dashWindow(range, now, TZ);
  const from = w.prevStart.toISOString();
  const fromDay = dayKey(w.prevStart, TZ);
  const startDay = dayKey(w.start, TZ);
  const today = dayKey(now, TZ);
  const page = <T>(
    q: (a: number, b: number) => PromiseLike<{ data: unknown; error: unknown }>,
  ) => readAll<T>(q).then((r) => r.rows);

  const [
    staff,
    profiles,
    workouts,
    lessons,
    questions,
    opens,
    checkins,
    appStatus,
    leads,
    starts,
  ] = await Promise.all([
    db.from("staff_roles").select("user_id").eq("active", true),
    page<{ user_id: string; created_at: string; onboarding_complete: boolean }>((a, b) =>
      db.from("profiles").select("user_id,created_at,onboarding_complete").range(a, b),
    ),
    page<{
      user_id: string;
      status: string;
      scheduled_for: string;
      completed_at: string | null;
    }>((a, b) =>
      db
        .from("scheduled_actions")
        .select("user_id,status,scheduled_for,completed_at")
        .eq("action_type", "workout")
        .gte("scheduled_for", fromDay)
        .range(a, b),
    ),
    page<{ user_id: string; completed_at: string }>((a, b) =>
      db
        .from("lesson_progress")
        .select("user_id,completed_at")
        .gte("completed_at", from)
        .range(a, b),
    ),
    page<{ user_id: string; created_at: string }>((a, b) =>
      db
        .from("coach_messages")
        .select("user_id,created_at")
        .eq("role", "user")
        .gte("created_at", from)
        .range(a, b),
    ),
    page<{ opened_at: string }>((a, b) =>
      db
        .from("crm_campaign_sends")
        .select("opened_at")
        .gte("opened_at", from)
        .range(a, b),
    ),
    page<{ user_id: string }>((a, b) =>
      db.from("daily_checkins").select("user_id").gte("check_date", startDay).range(a, b),
    ),
    page<{ user_id: string; push_state: string | null }>((a, b) =>
      db.from("member_app_status").select("user_id,push_state").range(a, b),
    ),
    page<{ created_at: string }>((a, b) =>
      db.from("crm_contacts").select("created_at").gte("created_at", from).range(a, b),
    ),
    page<{ user_id: string; started_at: string | null }>((a, b) =>
      db
        .from("memberships")
        .select("user_id,started_at")
        .gte("started_at", from)
        .range(a, b),
    ),
  ]);

  const staffIds = new Set(
    ((staff.data ?? []) as { user_id: string }[]).map((s) => s.user_id),
  );
  const notStaff = <T extends { user_id: string }>(rows: T[]) =>
    rows.filter((r) => !staffIds.has(r.user_id));
  const members = notStaff(profiles);
  const onboarded = members.filter((p) => p.onboarding_complete);
  const inRange = (t: string | null | undefined) =>
    !!t && t >= w.start.toISOString() && t < w.end.toISOString();

  const metric = (key: string, label: string, times: (string | null)[]): Metric => {
    const total = countBetween(times, w.start, w.end);
    return {
      key,
      label,
      total,
      change: pctChange(total, countBetween(times, w.prevStart, w.start)),
      series: bucketCounts(times, w.buckets),
    };
  };
  const done = notStaff(workouts).filter((x) => x.status === "completed");
  const metrics = [
    metric(
      "signups",
      "New sign-ups",
      members.map((p) => p.created_at),
    ),
    metric(
      "workouts",
      "Workouts done",
      done.map((x) => x.completed_at),
    ),
    metric(
      "questions",
      "Ask Coach questions",
      notStaff(questions).map((q) => q.created_at),
    ),
    metric(
      "opens",
      "Emails opened",
      opens.map((o) => o.opened_at),
    ),
  ];

  // Member health rings, over the chosen range. Only people who finished setup count, on both sides.
  const setUp = new Set(onboarded.map((p) => p.user_id));
  const trained = new Set(
    [
      ...done.filter((x) => inRange(x.completed_at)).map((x) => x.user_id),
      ...notStaff(lessons)
        .filter((l) => inRange(l.completed_at))
        .map((l) => l.user_id),
    ].filter((id) => setUp.has(id)),
  );
  const due = notStaff(workouts).filter(
    (x) =>
      x.scheduled_for >= startDay &&
      x.scheduled_for <= today &&
      x.status !== "rescheduled",
  );
  const dueDone = due.filter((x) => x.status === "completed").length;
  const checked = new Set(
    notStaff(checkins)
      .map((c) => c.user_id)
      .filter((id) => setUp.has(id)),
  );
  const app = notStaff(appStatus).filter((s) => s.push_state);
  const pushOn = app.filter((s) => s.push_state === "on").length;
  const base = onboarded.length;
  const rings = [
    {
      label: "Members who trained",
      value: pct(trained.size, base),
      detail: `${trained.size} of ${base}`,
      color: "#2F8A4E",
    },
    {
      label: "Planned workouts done",
      value: pct(dueDone, due.length),
      detail: `${dueDone} of ${due.length}`,
      color: "#5B4BD6",
    },
    {
      label: "Did a daily check-in",
      value: pct(checked.size, base),
      detail: `${checked.size} of ${base}`,
      color: "#D9772A",
    },
    {
      label: "Notifications on (iPhone)",
      value: pct(pushOn, app.length),
      detail: `${pushOn} of ${app.length}`,
      color: "#2E7FC0",
    },
  ];

  // Lead to member funnel, for people who arrived in this range.
  const newMembers = members.filter((p) => inRange(p.created_at));
  const newIds = new Set(newMembers.map((p) => p.user_id));
  const funnel = [
    { label: "New leads", value: leads.filter((l) => inRange(l.created_at)).length },
    { label: "Signed up in the app", value: newMembers.length },
    {
      label: "Finished setup",
      value: newMembers.filter((p) => p.onboarding_complete).length,
    },
    {
      label: "Did a workout or lesson",
      value: [...trained].filter((id) => newIds.has(id)).length,
    },
    {
      label: "Became a member",
      value: notStaff(starts).filter((s) => inRange(s.started_at)).length,
    },
  ];

  return {
    window: w,
    labels: w.buckets.map((b) => b.label),
    metrics,
    rings,
    funnel,
    memberCount: base,
  };
}

/** The "needs you" list on Today: things a person should look at now. */
export async function loadAttention(db: Db, now = new Date()) {
  const today = dayKey(now, TZ);
  const week = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const head = { count: "exact" as const, head: true };
  const [help, risk, unhelpful, bookings, pastDue, bounced] = await Promise.all([
    db.from("support_requests").select("*", head).eq("status", "open"),
    db.from("risk_states").select("*", head).in("state", ["at_risk_7d", "at_risk_14d"]),
    db
      .from("coach_messages")
      .select("*", head)
      .eq("feedback", -1)
      .gte("created_at", week),
    db
      .from("bookings")
      .select("starts_at,first_name,last_name,goal")
      .eq("status", "booked")
      .gte("starts_at", new Date(`${today}T00:00:00-07:00`).toISOString())
      .lt("starts_at", new Date(`${today}T23:59:59-07:00`).toISOString())
      .order("starts_at"),
    db.from("memberships").select("*", head).eq("status", "past_due"),
    db.from("crm_campaign_sends").select("*", head).gte("bounced_at", week),
  ]);
  return {
    help: help.count ?? 0,
    risk: risk.count ?? 0,
    unhelpful: unhelpful.count ?? 0,
    bookings: (bookings.data ?? []) as {
      starts_at: string;
      first_name: string;
      last_name: string;
      goal: string | null;
    }[],
    pastDue: pastDue.count ?? 0,
    bounced: bounced.count ?? 0,
  };
}

/** How many questions per topic in a window (empty before SQL 0050 or before any are sorted). */
export async function loadTopicCounts(db: Db, from: Date, to: Date) {
  const rows = await readAll<{ topic: string | null }>((a, b) =>
    db
      .from("coach_messages")
      .select("topic")
      .eq("role", "user")
      .not("topic", "is", null)
      .gte("created_at", from.toISOString())
      .lt("created_at", to.toISOString())
      .range(a, b),
  ).then((r) => r.rows);
  const count = new Map<string, number>();
  for (const r of rows) if (r.topic) count.set(r.topic, (count.get(r.topic) ?? 0) + 1);
  return [...count.entries()]
    .map(([topic, n]) => ({ topic, n }))
    .sort((a, b) => b.n - a.n);
}
