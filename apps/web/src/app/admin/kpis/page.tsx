import type { Metadata } from "next";
import {
  computeKpis,
  memberKind,
  resolveMembership,
  videoMinutesPerMember,
  addDays,
  dailySeries,
  dayKey,
  seriesTotals,
  weekStart,
} from "@ck/core";
import { STAT_ICONS, StatCard, Trend } from "@/components/admin/StatCard";
import { TrendChart } from "@/components/admin/TrendChart";
import { ABtn, Flash, H1, Panel, aInput } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import { saveVideoMinutes } from "../actions";

export const metadata: Metadata = { title: "KPIs" };

const count = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0;

/** The Phase 1 KPI dashboard (Build Guide §16). Last 30 days unless stated. */
export default async function AdminKpis({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  const sp = await searchParams;
  const { db } = await requireStaff(OPS);
  const now = new Date();
  const since30 = new Date(now.getTime() - 30 * 86_400_000).toISOString();
  const scanCount = async (days: number) =>
    count(
      db
        .from("meal_scans")
        .select("*", { count: "exact", head: true })
        .gte("created_at", new Date(now.getTime() - days * 86_400_000).toISOString()),
    );
  const scans = {
    today: await scanCount(1),
    week: await scanCount(7),
    month: await scanCount(30),
  };
  const since7 = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const today = dayKey(now);

  const [{ data: newProfiles }, { data: memberRows }, onboarded, active7, atRisk] =
    await Promise.all([
      db
        .from("profiles")
        .select("user_id,onboarding_complete")
        .gte("created_at", since30),
      db
        .from("memberships")
        // "*" so this still works before SQL 0052 (manual_kind) is in.
        .select("*"),
      count(
        db
          .from("profiles")
          .select("*", { count: "exact", head: true })
          .eq("onboarding_complete", true),
      ),
      count(
        db
          .from("profiles")
          .select("*", { count: "exact", head: true })
          .gte("last_active_at", since7),
      ),
      db.from("risk_states").select("user_id").in("state", ["at_risk_7d", "at_risk_14d"]),
    ]);

  // Members = paying + complimentary. Test and internal accounts are not counted.
  const liveMembers = (
    (memberRows ?? []) as {
      user_id: string;
      provider: string;
      manual_kind?: string | null;
      entitlement: string;
      status: string;
      period_end: string | null;
      cancel_at_period_end: boolean;
    }[]
  ).filter(
    (m) => resolveMembership(m).entitlement !== "free" && memberKind(m) !== "test",
  );
  const paidIds = new Set(liveMembers.map((m) => m.user_id));
  const payingCount = liveMembers.filter((m) => memberKind(m) === "paying").length;
  const onboardedNew = (
    (newProfiles ?? []) as { user_id: string; onboarding_complete: boolean }[]
  )
    .filter((p) => p.onboarding_complete)
    .map((p) => p.user_id);

  let activated = 0;
  if (onboardedNew.length) {
    const [h, a, l] = await Promise.all([
      db.from("habit_logs").select("user_id").in("user_id", onboardedNew),
      db
        .from("scheduled_actions")
        .select("user_id")
        .in("user_id", onboardedNew)
        .eq("status", "completed"),
      db.from("lesson_progress").select("user_id").in("user_id", onboardedNew),
    ]);
    const did = new Set(
      [...(h.data ?? []), ...(a.data ?? []), ...(l.data ?? [])].map(
        (r: { user_id: string }) => r.user_id,
      ),
    );
    activated = did.size;
  }

  const [converted, expired, paidEnroll, planned, coaching, checkins, leads] =
    await Promise.all([
      count(
        db
          .from("analytics_events")
          .select("*", { count: "exact", head: true })
          .eq("event_name", "membership_started")
          .gte("created_at", since30),
      ),
      count(
        db
          .from("analytics_events")
          .select("*", { count: "exact", head: true })
          .eq("event_name", "membership_expired")
          .gte("created_at", since30),
      ),
      paidIds.size
        ? db
            .from("program_enrollments")
            .select("user_id")
            .in("user_id", [...paidIds])
        : Promise.resolve({ data: [] as { user_id: string }[] }),
      db
        .from("scheduled_actions")
        .select("status")
        .eq("action_type", "workout")
        .in("status", ["planned", "completed"])
        .gte("scheduled_for", addDays(today, -7))
        .lte("scheduled_for", today),
      db
        .from("analytics_events")
        .select("user_id")
        .eq("event_name", "coaching_interest")
        .gte("created_at", since30),
      count(
        db
          .from("weekly_checkins")
          .select("*", { count: "exact", head: true })
          .eq("week_start", weekStart(today)),
      ),
      db
        .from("app_settings")
        .select("value")
        .eq("key", "video_minutes_delivered_month")
        .maybeSingle(),
    ]);
  const actions = (planned.data ?? []) as { status: string }[];
  const paidWithProgram = new Set(
    (paidEnroll.data ?? []).map((r: { user_id: string }) => r.user_id),
  ).size;
  const atRiskPaid = ((atRisk.data ?? []) as { user_id: string }[]).filter((r) =>
    paidIds.has(r.user_id),
  ).length;
  const videoMinutes = typeof leads.data?.value === "number" ? leads.data.value : null;

  // Trends: the last 30 days against the 30 before, from timestamps only (no personal content).
  const since60 = new Date(now.getTime() - 60 * 86_400_000).toISOString();
  const [signups, workouts, posts, comments] = await Promise.all([
    db.from("profiles").select("created_at").gte("created_at", since60),
    db
      .from("scheduled_actions")
      .select("completed_at")
      .eq("status", "completed")
      .gte("completed_at", since60),
    db.from("community_posts").select("created_at").gte("created_at", since60),
    db.from("community_comments").select("created_at").gte("created_at", since60),
  ]);
  const trend = (
    title: string,
    rows: { [k: string]: string | null }[] | null,
    col: string,
  ) => {
    const all = (rows ?? []).map((r) => r[col]);
    const cut = since30;
    const cur = dailySeries(
      all.filter((t) => t && t >= cut),
      30,
      today,
    );
    const prev = all.filter((t) => t && t < cut).length;
    return { title, series: cur, ...seriesTotals(cur, prev) };
  };
  const trends = [
    trend("New sign-ups", signups.data, "created_at"),
    trend("Workouts completed", workouts.data, "completed_at"),
    trend("Community posts", posts.data, "created_at"),
    trend("Community comments", comments.data, "created_at"),
  ];

  const kpis = computeKpis({
    newAccounts: (newProfiles ?? []).length,
    activated,
    freeEligible: Math.max(onboarded - paidIds.size, 0) + converted,
    converted,
    onboarded,
    active7,
    paidMembers: paidIds.size,
    paidWithProgram,
    plannedWorkouts: actions.length,
    completedWorkouts: actions.filter((a) => a.status === "completed").length,
    checkinsThisWeek: checkins,
    atRiskPaid,
    expiredInPeriod: expired,
    coachingLeads: new Set(
      (coaching.data ?? []).map((r: { user_id: string }) => r.user_id),
    ).size,
    videoMinutes,
  });
  const perMember = videoMinutesPerMember(videoMinutes, paidIds.size);

  const [tSignups, tWorkouts, tPosts, tComments] = trends;
  const vs = "the 30 days before";
  const chartLabels = tSignups.series.map((d) =>
    new Date(`${d.day}T12:00:00Z`).toLocaleDateString("en-CA", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }),
  );
  const KPI_COLORS = ["#5B4BD6", "#2F8A4E", "#2E7FC0", "#C79A3B", "#D9578A", "#D9772A"];

  return (
    <>
      <H1 sub="The numbers that show how the business is doing: last 30 days unless it says otherwise.">
        KPIs
      </H1>
      {sp.saved ? <Flash>Saved.</Flash> : null}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard
          icon={STAT_ICONS.user}
          color="#141B36"
          label="New sign-ups"
          value={tSignups.total}
          note={<Trend diff={tSignups.change} unit="%" vs={vs} />}
        />
        <StatCard
          icon={STAT_ICONS.bolt}
          color="#2F8A4E"
          label="Workouts completed"
          value={tWorkouts.total}
          note={<Trend diff={tWorkouts.change} unit="%" vs={vs} />}
        />
        <StatCard
          icon={STAT_ICONS.users}
          color="#2E7FC0"
          label="Active in the last 7 days"
          value={active7}
          note={<span className="text-muted">of {onboarded} who finished sign-up</span>}
        />
        <StatCard
          icon={STAT_ICONS.inbox}
          color="#C79A3B"
          label="Members"
          value={paidIds.size}
          note={
            <span className={atRiskPaid ? "text-danger" : "text-muted"}>
              {payingCount} paying, {paidIds.size - payingCount} complimentary ·{" "}
              {atRiskPaid} at risk
            </span>
          }
        />
        <StatCard
          icon={STAT_ICONS.open}
          color="#5B4BD6"
          label="Check-ins this week"
          value={checkins}
          note={<span className="text-muted">weekly check-ins since Monday</span>}
        />
        <StatCard
          icon={STAT_ICONS.click}
          color="#D9578A"
          label="AI meal scans"
          value={scans.month}
          note={
            <span className="text-muted">
              {scans.week} this week, {scans.today} today
            </span>
          }
        />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <Panel title="Day by day, last 30 days" className="lg:col-span-2">
          <TrendChart
            labels={chartLabels}
            unit="day"
            initial={["signups", "workouts"]}
            series={[
              {
                key: "signups",
                label: "Sign-ups",
                color: "#141B36",
                values: tSignups.series.map((d) => d.count),
              },
              {
                key: "workouts",
                label: "Workouts",
                color: "#2F8A4E",
                values: tWorkouts.series.map((d) => d.count),
              },
              {
                key: "posts",
                label: "Community posts",
                color: "#C79A3B",
                values: tPosts.series.map((d) => d.count),
              },
              {
                key: "comments",
                label: "Community comments",
                color: "#5B4BD6",
                values: tComments.series.map((d) => d.count),
              },
            ]}
          />
          <p className="mt-2 text-xs text-muted">
            Move over the chart to read each day. Tap a name to hide or show it.
          </p>
        </Panel>
        <Panel title="Compared with the 30 days before">
          <ul className="grid gap-3">
            {trends.map((t) => (
              <li key={t.title} className="rounded-xl bg-page p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <b className="text-sm text-brand">{t.title}</b>
                  <span className="font-display text-xl tabular-nums text-brand">
                    {t.total}
                  </span>
                </div>
                <span className="text-xs font-semibold">
                  <Trend diff={t.change} unit="%" vs={vs} />
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel title="Health of the business">
        <p className="mb-3 text-xs text-muted">
          The Phase 1 measures from the build guide, as percentages.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {kpis.map((k, i) => (
            <div key={k.key} className="rounded-2xl bg-page p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-brand">{k.label}</span>
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ background: KPI_COLORS[i % KPI_COLORS.length] }}
                />
              </div>
              <b className="mt-1 block font-display text-3xl tabular-nums text-brand">
                {k.value === null ? "-" : `${k.value}%`}
              </b>
              {k.value !== null ? (
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#e3e6ee]">
                  <span
                    className="block h-full rounded-full"
                    style={{
                      width: `${Math.max(2, Math.min(100, k.value))}%`,
                      background: KPI_COLORS[i % KPI_COLORS.length],
                    }}
                  />
                </div>
              ) : null}
              <p className="mt-2 text-xs text-muted">
                {k.value === null ? "Not enough data yet." : k.detail}
              </p>
            </div>
          ))}
        </div>
      </Panel>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="AI meal scans (Nutrition)">
          <div className="grid grid-cols-3 gap-3">
            {(
              [
                ["Last 24 hours", scans.today],
                ["Last 7 days", scans.week],
                ["Last 30 days", scans.month],
              ] as const
            ).map(([l, v]) => (
              <div key={l} className="rounded-xl bg-page p-3">
                <b className="block font-display text-2xl tabular-nums text-brand">{v}</b>
                <span className="text-xs text-muted">{l}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">
            Each scan is one paid AI call. Members are limited per day; manual logging is
            unlimited.
          </p>
        </Panel>
        <Panel title="Video cost guard">
          <div className="rounded-xl bg-page p-3">
            <b className="block font-display text-2xl tabular-nums text-brand">
              {perMember ?? "-"}
            </b>
            <span className="text-xs text-muted">
              Video minutes delivered per paying member (month)
            </span>
          </div>
          <form action={saveVideoMinutes} className="mt-3 flex flex-wrap items-end gap-2">
            <label className="text-xs font-bold text-brand">
              Minutes delivered this month (optional, for your own tracking)
              <input
                name="minutes"
                type="number"
                min={0}
                defaultValue={videoMinutes ?? ""}
                className={aInput}
              />
            </label>
            <ABtn variant="primary">Save</ABtn>
          </form>
          <p className="mt-2 text-xs text-muted">
            If this number jumps, check for autoplay, preloading or abuse. Do not cut
            legitimate use just to save pennies.
          </p>
        </Panel>
      </div>
    </>
  );
}
