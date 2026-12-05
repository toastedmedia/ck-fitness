import Link from "next/link";
import {
  addDays,
  dayKey,
  displayWeight,
  resolveMembership,
  topicInfo,
  type Units,
} from "@ck/core";
import { QuickMessage } from "@/components/admin/QuickMessage";
import { Ring, TrendChart } from "@/components/admin/TrendChart";
import { Panel, Status } from "@/components/admin/ui";
import type { requireStaff } from "@/lib/admin";

type Db = Awaited<ReturnType<typeof requireStaff>>["db"];
const TZ = "America/Vancouver";
const short = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-CA", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
  });
const when = (iso: string) => {
  const d = new Date(iso);
  const today = dayKey(new Date(), TZ);
  const k = dayKey(d, TZ);
  const time = d.toLocaleTimeString("en-CA", {
    timeZone: TZ,
    hour: "numeric",
    minute: "2-digit",
  });
  if (k === today) return `Today ${time}`;
  if (k === addDays(today, -1)) return `Yesterday ${time}`;
  return d.toLocaleDateString("en-CA", { timeZone: TZ, day: "numeric", month: "short" });
};
const digits = (p: string | null | undefined) => (p ?? "").replace(/\D/g, "");

/* ------------------------------------------------------------------ icons */
const ICONS = {
  dumbbell: "M6 7v10M18 7v10M3 9.5v5M21 9.5v5M6 12h12",
  play: "M8 5.5v13l10.5-6.5z",
  check: "M4 12.5l5 5L20 6.5",
  scale: "M5 20h14l-1.5-12h-11zM9 8a3 3 0 016 0M12 12.5l1.5-2",
  phone:
    "M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z",
  chat: "M4 5h16v11H8l-4 4z",
  mail: "M3 6h18v12H3zM3 7l9 6 9-6",
};
function Icon({ d, className = "size-5" }: { d: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

/* ------------------------------------------------------------------- hero */
/** The profile card at the top of every tab: who she is, her plan, and one-tap ways to reach her. */
export async function MemberHero({
  db,
  id,
  p,
}: {
  db: Db;
  id: string;
  p: {
    first_name: string | null;
    last_name: string | null;
    email: string | null;
    phone: string | null;
    created_at: string;
    last_active_at: string | null;
    onboarding_complete: boolean;
  };
}) {
  const [{ data: m }, { data: risk }, { data: staff }] = await Promise.all([
    db
      .from("memberships")
      .select("entitlement,status,period_end,cancel_at_period_end")
      .eq("user_id", id)
      .maybeSingle(),
    db.from("risk_states").select("state").eq("user_id", id).maybeSingle(),
    db.from("staff_roles").select("role").eq("user_id", id).eq("active", true),
  ]);
  const res = m ? resolveMembership(m as Parameters<typeof resolveMembership>[0]) : null;
  const plan =
    res && res.state === "active"
      ? res.entitlement === "ck_premium"
        ? "Premium"
        : "CK Member"
      : res && res.state === "grace"
        ? "Billing problem"
        : "Free";
  const roles = ((staff ?? []) as { role: string }[]).map((r) => r.role);
  const quiet = risk && risk.state !== "active" ? risk.state.replace("at_risk_", "") : "";
  const name = [p.first_name, p.last_name].filter(Boolean).join(" ") || "(no name)";
  const ph = digits(p.phone);
  const days = p.last_active_at
    ? Math.max(
        0,
        Math.round((Date.now() - new Date(p.last_active_at).getTime()) / 86_400_000),
      )
    : null;
  const fact = (label: string, value: string) => (
    <div>
      <dt className="text-[11px] font-bold uppercase tracking-wider text-white/60">
        {label}
      </dt>
      <dd className="text-sm font-semibold">{value}</dd>
    </div>
  );
  return (
    <section className="overflow-hidden rounded-2xl bg-brand text-white shadow-[0_8px_30px_rgba(20,27,54,0.18)]">
      <div className="flex flex-wrap items-center gap-5 p-5 sm:p-6">
        <div
          className="grid size-16 shrink-0 place-items-center rounded-2xl bg-accent font-display text-2xl text-on-accent"
          aria-hidden="true"
        >
          {(
            (p.first_name ?? "?").charAt(0) + (p.last_name ?? "").charAt(0)
          ).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-white/60">
            People
          </p>
          <h1 className="font-display text-[28px] leading-tight">{name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-white/75">
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${plan === "Free" ? "bg-white/15 text-white" : plan === "Billing problem" ? "bg-[#f6efd6] text-[#6f5712]" : "bg-accent text-on-accent"}`}
            >
              {plan}
            </span>
            {roles.length ? (
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-bold">
                Staff: {roles.join(", ")}
              </span>
            ) : null}
            {quiet ? (
              <span className="rounded-full bg-[#D9578A] px-2.5 py-0.5 text-xs font-bold">
                Quiet {quiet}
              </span>
            ) : null}
            {!p.onboarding_complete ? (
              <span className="rounded-full bg-[#D9772A] px-2.5 py-0.5 text-xs font-bold">
                Setup not finished
              </span>
            ) : null}
            <span className="truncate">
              {p.email}
              {p.phone ? ` · ${p.phone}` : ""}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {ph ? (
            <>
              <a
                href={`tel:${ph}`}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-white/12 px-4 text-sm font-bold ring-1 ring-white/20 hover:bg-white/20"
              >
                <Icon d={ICONS.phone} className="size-4" /> Call
              </a>
              <a
                href={`https://wa.me/${ph.length === 10 ? "1" : ""}${ph}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-white/12 px-4 text-sm font-bold ring-1 ring-white/20 hover:bg-white/20"
              >
                <Icon d={ICONS.chat} className="size-4" /> WhatsApp
              </a>
            </>
          ) : null}
          {p.email ? (
            <a
              href={`mailto:${p.email}`}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-bold text-on-accent hover:brightness-105"
            >
              <Icon d={ICONS.mail} className="size-4" /> Email
            </a>
          ) : null}
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-4 border-t border-white/10 bg-white/5 px-5 py-4 sm:grid-cols-4 sm:px-6">
        {fact(
          "Joined",
          new Date(p.created_at).toLocaleDateString("en-CA", {
            timeZone: TZ,
            day: "numeric",
            month: "short",
            year: "numeric",
          }),
        )}
        {fact(
          "Last active",
          days == null
            ? "Never"
            : days === 0
              ? "Today"
              : days === 1
                ? "Yesterday"
                : `${days} days ago`,
        )}
        {fact(
          "Plan renews or ends",
          res?.endsAt
            ? new Date(res.endsAt).toLocaleDateString("en-CA", {
                timeZone: TZ,
                day: "numeric",
                month: "short",
                year: "numeric",
              })
            : "-",
        )}
        {fact("Setup", p.onboarding_complete ? "Finished" : "Not finished")}
      </dl>
    </section>
  );
}

/* --------------------------------------------------------------- overview */
/** The member's story at a glance: stat cards, an 8-week chart, weight, trainings, activity and Coach. */
export async function MemberOverview({
  db,
  id,
  units,
  canSeeRecords,
  canMessage,
}: {
  db: Db;
  id: string;
  units: Units;
  canSeeRecords: boolean;
  canMessage: boolean;
}) {
  const today = dayKey(new Date(), TZ);
  const dow = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
  const monday = addDays(today, -dow);
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(monday, (i - 7) * 7));
  const from = weeks[0];
  const fromIso = new Date(`${from}T00:00:00Z`).toISOString();
  const four = addDays(today, -27);
  const eight = addDays(today, -55);

  const [wk, lessons, daily, weekly, weighs, enrol, asked, tickets, plan] =
    await Promise.all([
      db
        .from("scheduled_actions")
        .select("status,scheduled_for")
        .eq("user_id", id)
        .eq("action_type", "workout")
        .gte("scheduled_for", from),
      db
        .from("lesson_progress")
        .select("lesson_id,completed_at")
        .eq("user_id", id)
        .not("completed_at", "is", null)
        .order("completed_at", { ascending: false })
        .limit(1000),
      db
        .from("daily_checkins")
        .select("check_date,energy,created_at")
        .eq("user_id", id)
        .gte("check_date", from)
        .order("check_date", { ascending: false }),
      db
        .from("weekly_checkins")
        .select("week_start,completed_workouts,planned_workouts,created_at")
        .eq("user_id", id)
        .gte("week_start", addDays(from, -7))
        .order("week_start", { ascending: false }),
      canSeeRecords
        ? db
            .from("weigh_ins")
            .select("weight_kg,log_date,created_at")
            .eq("user_id", id)
            .order("log_date", { ascending: true })
            .limit(400)
        : Promise.resolve({ data: [] }),
      db
        .from("program_enrollments")
        .select("program_id,status,started_at,programs(title)")
        .eq("user_id", id)
        .order("started_at", { ascending: false }),
      canSeeRecords
        ? db
            .from("coach_messages")
            .select("content,topic,created_at,conversation_id")
            .eq("user_id", id)
            .eq("role", "user")
            .order("created_at", { ascending: false })
            .limit(4)
        : Promise.resolve({ data: [] }),
      db
        .from("support_requests")
        .select("id,category,message,status,created_at")
        .eq("user_id", id)
        .order("created_at", { ascending: false })
        .limit(3),
      db
        .from("accountability_plans")
        .select("weekly_target_workouts,preferred_days")
        .eq("user_id", id)
        .maybeSingle(),
    ]);

  const workouts = (wk.data ?? []) as { status: string; scheduled_for: string }[];
  const done = (lessons.data ?? []) as { lesson_id: string; completed_at: string }[];
  const dailies = (daily.data ?? []) as {
    check_date: string;
    energy: number | null;
    created_at: string;
  }[];
  const weeklies = (weekly.data ?? []) as {
    week_start: string;
    completed_workouts: number | null;
    planned_workouts: number | null;
    created_at: string;
  }[];
  const weights = (weighs.data ?? []) as {
    weight_kg: number;
    log_date: string;
    created_at: string;
  }[];
  const doneWorkouts = workouts.filter((w) => w.status === "completed");
  const lessonDay = (l: { completed_at: string }) => dayKey(new Date(l.completed_at), TZ);

  // Stat cards: the last 4 weeks against the 4 before.
  const between = (d: string, a: string, b: string) => d >= a && d < b;
  const pair = (days: string[]) => ({
    now: days.filter((d) => d >= four).length,
    before: days.filter((d) => between(d, eight, four)).length,
  });
  const wkPair = pair(doneWorkouts.map((w) => w.scheduled_for));
  const lsPair = pair(done.map(lessonDay));
  const dcPair = pair(dailies.map((d) => d.check_date));
  const unit = units === "imperial" ? "lb" : "kg";
  const shown = (kg: number) => displayWeight(kg, units);
  const firstW = weights[0];
  const lastW = weights[weights.length - 1];
  const change =
    firstW && lastW ? +(shown(lastW.weight_kg) - shown(firstW.weight_kg)).toFixed(1) : 0;

  // 8-week chart.
  const inWeek = (d: string, i: number) => d >= weeks[i] && d < addDays(weeks[i], 7);
  const perWeek = (days: string[]) =>
    weeks.map((_, i) => days.filter((d) => inWeek(d, i)).length);
  const series = [
    {
      key: "workouts",
      label: "Workouts done",
      color: "#2F8A4E",
      values: perWeek(doneWorkouts.map((w) => w.scheduled_for)),
    },
    {
      key: "lessons",
      label: "Lessons finished",
      color: "#5B4BD6",
      values: perWeek(done.map(lessonDay)),
    },
    {
      key: "checkins",
      label: "Daily check-ins",
      color: "#D9578A",
      values: perWeek(dailies.map((d) => d.check_date)),
    },
  ];

  // This week.
  const thisWeek = workouts.filter((w) => w.scheduled_for >= monday);
  const thisDone = thisWeek.filter((w) => w.status === "completed").length;
  const target =
    (plan.data as { weekly_target_workouts: number | null } | null)
      ?.weekly_target_workouts ?? thisWeek.length;
  const daily7 = dailies.filter((d) => d.check_date >= addDays(today, -6)).length;
  const weekly4 = weeklies.filter((w) => w.week_start >= addDays(monday, -28)).length;

  // Trainings with progress.
  const enrolments = (enrol.data ?? []) as unknown as {
    program_id: string;
    status: string;
    started_at: string | null;
    programs: { title: string } | null;
  }[];
  const pids = [...new Set(enrolments.map((e) => e.program_id))];
  const { data: ls } = pids.length
    ? await db
        .from("lessons")
        .select("id,title,program_sections!inner(program_id)")
        .eq("published", true)
        .in("program_sections.program_id", pids)
    : { data: [] };
  const lessonRows = (ls ?? []) as unknown as {
    id: string;
    title: string;
    program_sections: { program_id: string };
  }[];
  const title = new Map(lessonRows.map((l) => [l.id, l.title]));
  const doneSet = new Set(done.map((d) => d.lesson_id));
  const trainings = enrolments.map((e) => {
    const inIt = lessonRows.filter((l) => l.program_sections.program_id === e.program_id);
    const n = inIt.filter((l) => doneSet.has(l.id)).length;
    return {
      title: e.programs?.title ?? "Training",
      status: e.status,
      started: e.started_at,
      done: n,
      total: inIt.length,
      pct: inIt.length ? Math.min(100, Math.round((n / inIt.length) * 100)) : 0,
    };
  });
  const missing = [...new Set(done.slice(0, 8).map((d) => d.lesson_id))].filter(
    (x) => !title.has(x),
  );
  if (missing.length) {
    const { data: more } = await db.from("lessons").select("id,title").in("id", missing);
    for (const l of (more ?? []) as { id: string; title: string }[])
      title.set(l.id, l.title);
  }

  // Recent activity.
  const items = [
    ...done.slice(0, 8).map((d) => ({
      at: d.completed_at,
      text: `Finished ${title.get(d.lesson_id) ?? "a lesson"}`,
      color: "#5B4BD6",
    })),
    ...dailies.slice(0, 5).map((d) => ({
      at: d.created_at,
      text: `Daily check-in${d.energy ? `, energy ${d.energy}/5` : ""}`,
      color: "#D9578A",
    })),
    ...weeklies.slice(0, 3).map((w) => ({
      at: w.created_at,
      text: `Weekly check-in: ${w.completed_workouts ?? 0} of ${w.planned_workouts ?? 0} workouts`,
      color: "#2E7FC0",
    })),
    ...(canSeeRecords
      ? weights.slice(-3).map((w) => ({
          at: w.created_at,
          text: `Weighed in ${shown(w.weight_kg)} ${unit}`,
          color: "#C79A3B",
        }))
      : []),
  ]
    .filter((i) => i.at && i.at >= fromIso)
    .sort((a, b) => (a.at < b.at ? 1 : -1))
    .slice(0, 8);

  const trend = (now: number, before: number) => {
    const d = now - before;
    if (!now && !before)
      return <span className="text-muted">No activity in 8 weeks</span>;
    return (
      <span className={d > 0 ? "text-success" : d < 0 ? "text-danger" : "text-muted"}>
        {d > 0 ? "▲" : d < 0 ? "▼" : "•"} {d > 0 ? `+${d}` : d} vs the 4 weeks before
      </span>
    );
  };
  const stat = (
    icon: string,
    bg: string,
    label: string,
    value: React.ReactNode,
    note: React.ReactNode,
  ) => (
    <div className="rounded-2xl bg-white p-4 shadow-[0_2px_14px_rgba(20,27,54,0.08)] ring-1 ring-[#eef0f5]">
      <div className="flex items-center gap-3">
        <span
          className="grid size-10 shrink-0 place-items-center rounded-xl text-white"
          style={{ background: bg }}
        >
          <Icon d={icon} />
        </span>
        <span className="text-sm font-semibold text-muted">{label}</span>
      </div>
      <b className="mt-3 block font-display text-3xl tabular-nums text-brand">{value}</b>
      <span className="mt-1 block text-xs font-semibold">{note}</span>
    </div>
  );

  // Weight line (scaled to its own range so small changes show).
  const wPts = weights.slice(-24);
  const wVals = wPts.map((w) => shown(w.weight_kg));
  const wMin = Math.min(...wVals);
  const wMax = Math.max(...wVals);
  const span = Math.max(1, wMax - wMin);
  const W = 300;
  const H = 90;
  const xy = wVals.map((v, i) => [
    wVals.length > 1 ? (i / (wVals.length - 1)) * W : W / 2,
    H - 8 - ((v - wMin) / span) * (H - 16),
  ]);
  const path = xy
    .map((q, i) => `${i ? "L" : "M"}${q[0].toFixed(1)} ${q[1].toFixed(1)}`)
    .join(" ");

  const questions = (asked.data ?? []) as {
    content: string;
    topic: string | null;
    created_at: string;
    conversation_id: string;
  }[];
  const support = (tickets.data ?? []) as {
    id: string;
    category: string;
    message: string;
    status: string;
    created_at: string;
  }[];

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stat(
          ICONS.dumbbell,
          "#2F8A4E",
          "Workouts done",
          wkPair.now,
          trend(wkPair.now, wkPair.before),
        )}
        {stat(
          ICONS.play,
          "#5B4BD6",
          "Lessons finished",
          lsPair.now,
          trend(lsPair.now, lsPair.before),
        )}
        {stat(
          ICONS.check,
          "#D9578A",
          "Daily check-ins",
          dcPair.now,
          trend(dcPair.now, dcPair.before),
        )}
        {canSeeRecords
          ? stat(
              ICONS.scale,
              "#C79A3B",
              "Weight now",
              lastW ? (
                <>
                  {shown(lastW.weight_kg)}{" "}
                  <span className="text-base text-muted">{unit}</span>
                </>
              ) : (
                "-"
              ),
              lastW ? (
                <span
                  className={
                    change < 0
                      ? "text-success"
                      : change > 0
                        ? "text-[#D9772A]"
                        : "text-muted"
                  }
                >
                  {change > 0 ? "+" : ""}
                  {change} {unit} since the first weigh-in
                </span>
              ) : (
                <span className="text-muted">No weigh-ins yet</span>
              ),
            )
          : stat(
              ICONS.scale,
              "#C79A3B",
              "Weekly check-ins",
              weekly4,
              <span className="text-muted">in the last 4 weeks</span>,
            )}
      </div>
      <p className="-mt-2 text-xs text-muted">The cards count the last 4 weeks.</p>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Activity, last 8 weeks" className="lg:col-span-2">
          <TrendChart
            labels={weeks.map(short)}
            unit="week"
            initial={["workouts", "lessons", "checkins"]}
            series={series}
          />
          <p className="mt-2 text-xs text-muted">
            Each point is a week starting Monday. Tap a name to hide or show it.
          </p>
        </Panel>
        <Panel title="This week">
          <div className="grid grid-cols-2 gap-4">
            {[
              {
                label: "Workouts",
                note: `${thisDone} of ${target || 0}`,
                value: target ? Math.min(100, Math.round((thisDone / target) * 100)) : 0,
                color: "#2F8A4E",
              },
              {
                label: "Daily check-ins",
                note: `${daily7} of 7 days`,
                value: Math.round((daily7 / 7) * 100),
                color: "#D9578A",
              },
              {
                label: "Weekly check-ins",
                note: `${weekly4} of 4 weeks`,
                value: Math.min(100, weekly4 * 25),
                color: "#2E7FC0",
              },
              {
                label: "Current training",
                note: trainings[0]
                  ? `${trainings[0].done} of ${trainings[0].total}`
                  : "Not started",
                value: trainings[0]?.pct ?? 0,
                color: "#C79A3B",
              },
            ].map((r) => (
              <div key={r.label} className="flex flex-col items-center text-center">
                <Ring value={r.value} color={r.color} size={72} />
                <span className="mt-1 text-xs font-bold text-brand">{r.label}</span>
                <span className="text-[11px] text-muted">{r.note}</span>
              </div>
            ))}
          </div>
          {canMessage ? (
            <div className="mt-4 border-t border-[#eef0f5] pt-3">
              <h3 className="text-sm font-bold text-brand">Send a quick message</h3>
              <p className="text-xs text-muted">
                Shows in her notifications and as a phone push.
              </p>
              <QuickMessage userId={id} back="client" />
            </div>
          ) : null}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Trainings" className="lg:col-span-2">
          {trainings.length ? (
            <ul className="grid gap-2">
              {trainings.map((t, i) => (
                <li
                  key={`${t.title}-${i}`}
                  className="flex items-center gap-4 rounded-xl bg-[#f7f8fb] px-4 py-3"
                >
                  <span
                    className="grid size-10 shrink-0 place-items-center rounded-xl font-display text-white"
                    style={{
                      background: ["#5B4BD6", "#2E7FC0", "#D9578A", "#2F8A4E", "#D9772A"][
                        i % 5
                      ],
                    }}
                    aria-hidden="true"
                  >
                    {t.title.charAt(0)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold text-brand">{t.title}</span>
                    <span className="block text-xs text-muted">
                      {t.done} of {t.total} lessons
                      {t.started
                        ? ` · started ${new Date(t.started).toLocaleDateString("en-CA", { timeZone: TZ, day: "numeric", month: "short" })}`
                        : ""}
                    </span>
                  </span>
                  <Status tone={t.status === "completed" ? "ok" : "mute"}>
                    {t.status === "completed"
                      ? "Completed"
                      : t.pct
                        ? "In progress"
                        : "Not started"}
                  </Status>
                  <span className="flex items-center gap-2">
                    <Ring value={t.pct} color="#C79A3B" size={44} />
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">No training started yet.</p>
          )}
          <Link
            href={`/admin/users/${id}?tab=programs`}
            className="mt-3 inline-block text-sm font-bold text-brand underline"
          >
            Access and lesson by lesson
          </Link>
        </Panel>
        {canSeeRecords ? (
          <Panel title="Weight trend">
            {wVals.length ? (
              <>
                <svg
                  viewBox={`0 0 ${W} ${H}`}
                  className="h-24 w-full"
                  preserveAspectRatio="none"
                  role="img"
                  aria-label={`Weight from ${wVals[0]} to ${wVals[wVals.length - 1]} ${unit}`}
                >
                  <path d={`${path} L${W} ${H} L0 ${H}Z`} fill="#C79A3B" opacity=".15" />
                  <path
                    d={path}
                    fill="none"
                    stroke="#C79A3B"
                    strokeWidth="2.5"
                    vectorEffect="non-scaling-stroke"
                  />
                  {xy.map((q, i) => (
                    <circle key={i} cx={q[0]} cy={q[1]} r="3" fill="#C79A3B">
                      <title>
                        {short(wPts[i].log_date)}: {wVals[i]} {unit}
                      </title>
                    </circle>
                  ))}
                </svg>
                <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                  {[
                    ["Start", firstW ? shown(firstW.weight_kg) : "-"],
                    ["Lowest", Math.min(...weights.map((w) => shown(w.weight_kg)))],
                    ["Now", lastW ? shown(lastW.weight_kg) : "-"],
                  ].map(([l, v]) => (
                    <div key={String(l)} className="rounded-xl bg-[#f7f8fb] py-2">
                      <dt className="text-[11px] font-bold text-muted">{l}</dt>
                      <dd className="font-display text-lg text-brand">
                        {v} <span className="text-xs text-muted">{unit}</span>
                      </dd>
                    </div>
                  ))}
                </dl>
              </>
            ) : (
              <p className="text-sm text-muted">No weigh-ins yet.</p>
            )}
            <Link
              href={`/admin/users/${id}?tab=progress`}
              className="mt-3 inline-block text-sm font-bold text-brand underline"
            >
              All progress
            </Link>
          </Panel>
        ) : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Recent activity" className="lg:col-span-2">
          {items.length ? (
            <ol>
              {items.map((i, n) => (
                <li
                  key={`${i.at}-${n}`}
                  className="flex items-start gap-3 border-b border-[#eef0f5] py-2.5 last:border-0"
                >
                  <span
                    className="mt-1.5 size-2.5 shrink-0 rounded-full"
                    style={{ background: i.color }}
                    aria-hidden="true"
                  />
                  <span className="flex-1 text-sm">{i.text}</span>
                  <span className="shrink-0 text-xs text-muted">{when(i.at)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted">Nothing in the last 8 weeks.</p>
          )}
          {canSeeRecords ? (
            <Link
              href={`/admin/users/${id}?tab=activity`}
              className="mt-2 inline-block text-sm font-bold text-brand underline"
            >
              Full timeline
            </Link>
          ) : null}
        </Panel>
        <div className="grid content-start gap-4">
          {canSeeRecords ? (
            <Panel title="Asked Coach">
              {questions.length ? (
                <ul className="grid gap-2">
                  {questions.map((q) => {
                    const t = topicInfo(q.topic);
                    return (
                      <li key={q.created_at}>
                        <Link
                          href={`/admin/coach/${q.conversation_id}`}
                          className="block rounded-xl bg-[#f7f8fb] px-3 py-2 hover:bg-page"
                        >
                          <span className="line-clamp-2 text-sm">“{q.content}”</span>
                          <span className="mt-1 flex items-center gap-2 text-[11px] text-muted">
                            {q.topic ? (
                              <span className="inline-flex items-center gap-1 font-bold">
                                <span
                                  className="size-2 rounded-full"
                                  style={{ background: t.color }}
                                  aria-hidden="true"
                                />
                                {t.label}
                              </span>
                            ) : null}
                            {when(q.created_at)}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-sm text-muted">No questions yet.</p>
              )}
            </Panel>
          ) : null}
          <Panel title="Support messages">
            {support.length ? (
              <ul className="grid gap-2">
                {support.map((t) => (
                  <li key={t.id} className="rounded-xl bg-[#f7f8fb] px-3 py-2 text-sm">
                    <span className="flex items-center justify-between gap-2">
                      <Status tone="mute">{t.category}</Status>
                      <Status tone={t.status === "open" ? "warn" : "ok"}>
                        {t.status}
                      </Status>
                    </span>
                    <span className="mt-1 line-clamp-2 block">{t.message}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">None.</p>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
