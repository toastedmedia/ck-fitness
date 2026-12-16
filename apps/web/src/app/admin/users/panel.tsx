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
import { Ring } from "@/components/admin/TrendChart";
import { Status } from "@/components/admin/ui";
import { audit, type requireStaff } from "@/lib/admin";

type Ctx = Awaited<ReturnType<typeof requireStaff>>;
type Row = Record<string, unknown>;

const when = (iso: string, tz: string) => {
  const d = new Date(iso);
  const today = dayKey(new Date(), tz);
  const k = dayKey(d, tz);
  const time = d.toLocaleTimeString("en-CA", {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
  });
  if (k === today) return `Today ${time}`;
  if (k === addDays(today, -1)) return `Yesterday ${time}`;
  return d.toLocaleDateString("en-CA", { timeZone: tz, day: "numeric", month: "short" });
};
const pct = (a: number, b: number) =>
  b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0;
const phoneDigits = (p: string | null) => (p ?? "").replace(/\D/g, "");

/** Quick view of one person, opened from the Members list (?p=<id>). The full record stays on /admin/users/<id>. */
export async function MemberPanel({ ctx, id }: { ctx: Ctx; id: string }) {
  const { supabase, db, roles, user: me } = ctx;
  const { data: p } = await db
    .from("profiles")
    .select(
      "user_id,first_name,last_name,email,phone,units,timezone,created_at,last_active_at,onboarding_complete",
    )
    .eq("user_id", id)
    .maybeSingle();
  if (!p)
    return (
      <p id="panel-title" className="pt-8 text-sm text-muted">
        This person could not be found. They may have deleted their account.
      </p>
    );
  const tz = (p.timezone as string) || "America/Vancouver";
  const units = (p.units === "imperial" ? "imperial" : "metric") as Units;
  const name = [p.first_name, p.last_name].filter(Boolean).join(" ") || "(no name)";
  const canSeeRecords = roles.some(
    (r) => r === "owner" || r === "admin" || r === "coach",
  );

  const { data: m } = await db
    .from("memberships")
    .select("entitlement,status,period_end,cancel_at_period_end")
    .eq("user_id", id)
    .maybeSingle();
  const ms = m ? resolveMembership(m as Parameters<typeof resolveMembership>[0]) : null;
  const plan =
    ms && ms.state === "active"
      ? ms.entitlement === "ck_premium"
        ? "Premium"
        : "Member"
      : ms && ms.state === "grace"
        ? "Billing problem"
        : "Free";

  const today = dayKey(new Date(), tz);
  const dow = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  const monday = addDays(today, -dow);
  const weekAgo = addDays(today, -6);
  const since30 = new Date(Date.now() - 30 * 86_400_000).toISOString();

  const contact = (
    <>
      <div className="flex items-center gap-4 pr-12">
        <div
          className="grid size-14 shrink-0 place-items-center rounded-full bg-accent text-lg font-bold text-on-accent"
          aria-hidden="true"
        >
          {(String(p.first_name ?? "?")[0] + String(p.last_name ?? "")[0]).toUpperCase()}
        </div>
        <div className="min-w-0">
          <h2 id="panel-title" className="font-display text-2xl leading-tight text-brand">
            {name}
          </h2>
          <p className="truncate text-sm text-muted">
            {p.email}
            {p.phone ? ` · ${p.phone}` : ""}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
            <Status
              tone={plan === "Free" ? "mute" : plan === "Billing problem" ? "warn" : "ok"}
            >
              {plan}
            </Status>
            <span>
              Joined{" "}
              {new Date(p.created_at as string).toLocaleDateString("en-CA", {
                timeZone: tz,
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </span>
            {!p.onboarding_complete ? (
              <Status tone="warn">Setup not finished</Status>
            ) : null}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link
          href={`/admin/users/${id}`}
          className="inline-flex min-h-10 items-center rounded-[10px] bg-brand px-4 text-sm font-semibold text-on-brand"
        >
          Open full profile
        </Link>
        {p.phone ? (
          <>
            <a
              href={`tel:${phoneDigits(p.phone as string)}`}
              className="inline-flex min-h-10 items-center rounded-[10px] border border-[#c9ccda] px-4 text-sm font-semibold text-brand"
            >
              Call
            </a>
            <a
              href={`https://wa.me/${phoneDigits(p.phone as string).length === 10 ? "1" : ""}${phoneDigits(p.phone as string)}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-10 items-center rounded-[10px] border border-[#c9ccda] px-4 text-sm font-semibold text-brand"
            >
              WhatsApp
            </a>
          </>
        ) : null}
        {p.email ? (
          <a
            href={`mailto:${p.email}`}
            className="inline-flex min-h-10 items-center rounded-[10px] border border-[#c9ccda] px-4 text-sm font-semibold text-brand"
          >
            Email
          </a>
        ) : null}
      </div>
    </>
  );

  if (!canSeeRecords)
    return (
      <>
        {contact}
        <p className="text-sm text-muted">
          Training records are only shown to owners, admins and coaches.
        </p>
      </>
    );

  await audit(supabase, me.id, "client_record.view", id, { tab: "panel" });

  const [workouts, daily, weekly, enrol, lessonsDone, weighs, asked, events] =
    await Promise.all([
      db
        .from("scheduled_actions")
        .select("status,scheduled_for")
        .eq("user_id", id)
        .eq("action_type", "workout")
        .gte("scheduled_for", monday)
        .lte("scheduled_for", addDays(monday, 6)),
      db
        .from("daily_checkins")
        .select("check_date,energy,mood,created_at")
        .eq("user_id", id)
        .gte("check_date", addDays(today, -27))
        .order("check_date", { ascending: false }),
      db
        .from("weekly_checkins")
        .select("week_start,completed_workouts,planned_workouts,energy,created_at")
        .eq("user_id", id)
        .gte("week_start", addDays(monday, -21))
        .order("week_start", { ascending: false }),
      db
        .from("program_enrollments")
        .select("program_id,started_at,programs(title)")
        .eq("user_id", id)
        .order("started_at", { ascending: false })
        .limit(5),
      db
        .from("lesson_progress")
        .select("lesson_id,completed_at")
        .eq("user_id", id)
        .not("completed_at", "is", null)
        .order("completed_at", { ascending: false })
        .limit(500),
      db
        .from("weigh_ins")
        .select("weight_kg,log_date,created_at")
        .eq("user_id", id)
        .order("created_at", { ascending: false })
        .limit(3),
      db
        .from("coach_messages")
        .select("content,topic,created_at")
        .eq("user_id", id)
        .eq("role", "user")
        .order("created_at", { ascending: false })
        .limit(4),
      db
        .from("analytics_events")
        .select("event_name,created_at")
        .eq("user_id", id)
        .gte("created_at", since30)
        .in("event_name", ["login", "onboarding_complete", "start_training"])
        .order("created_at", { ascending: false })
        .limit(5),
    ]);

  const wk = (workouts.data ?? []) as { status: string; scheduled_for: string }[];
  const wkDone = wk.filter((w) => w.status === "completed").length;
  const daily7 = ((daily.data ?? []) as { check_date: string }[]).filter(
    (d) => d.check_date >= weekAgo,
  ).length;
  const weekly4 = ((weekly.data ?? []) as Row[]).length;
  const done = (lessonsDone.data ?? []) as { lesson_id: string; completed_at: string }[];

  // Current training = most recently started one; progress = its finished lessons out of its published ones.
  const enrolments = (enrol.data ?? []) as unknown as {
    program_id: string;
    started_at: string | null;
    programs: { title: string } | null;
  }[];
  const current = enrolments[0];
  let trainingPct = 0;
  let trainingLine = "No training started yet";
  const lessonTitle = new Map<string, string>();
  const ids = [...new Set(done.slice(0, 20).map((d) => d.lesson_id))];
  if (current) {
    const { data: ls } = await db
      .from("lessons")
      .select("id,title,program_sections!inner(program_id)")
      .eq("published", true)
      .eq("program_sections.program_id", current.program_id);
    const inProgram = new Set(((ls ?? []) as { id: string }[]).map((l) => l.id));
    for (const l of (ls ?? []) as { id: string; title: string }[])
      lessonTitle.set(l.id, l.title);
    const finished = new Set(
      done.map((d) => d.lesson_id).filter((x) => inProgram.has(x)),
    );
    trainingPct = pct(finished.size, inProgram.size);
    trainingLine = `${current.programs?.title ?? "Training"}: ${finished.size} of ${inProgram.size} lessons`;
  }
  const missing = ids.filter((x) => !lessonTitle.has(x));
  if (missing.length) {
    const { data: more } = await db.from("lessons").select("id,title").in("id", missing);
    for (const l of (more ?? []) as { id: string; title: string }[])
      lessonTitle.set(l.id, l.title);
  }

  const rings = [
    {
      label: "Workouts this week",
      note: wk.length ? `${wkDone} of ${wk.length} planned` : "None planned",
      value: pct(wkDone, wk.length),
      color: "#2F8A4E",
    },
    {
      label: "Daily check-ins",
      note: `${daily7} of the last 7 days`,
      value: pct(daily7, 7),
      color: "#D9578A",
    },
    {
      label: "Weekly check-ins",
      note: `${weekly4} of the last 4 weeks`,
      value: pct(weekly4, 4),
      color: "#2E7FC0",
    },
    {
      label: "Training done",
      note: current ? `${trainingPct}% of the lessons` : "Not started",
      value: trainingPct,
      color: "#C79A3B",
    },
  ];

  type Item = { at: string; text: string; tone: string };
  const items: Item[] = [
    ...done.slice(0, 8).map((d) => ({
      at: d.completed_at,
      text: `Finished ${lessonTitle.get(d.lesson_id) ?? "a lesson"}`,
      tone: "#2F8A4E",
    })),
    ...((daily.data ?? []) as { created_at: string; energy: number | null }[])
      .slice(0, 5)
      .map((d) => ({
        at: d.created_at,
        text: `Daily check-in${d.energy ? `, energy ${d.energy}/5` : ""}`,
        tone: "#D9578A",
      })),
    ...(
      (weekly.data ?? []) as {
        created_at: string;
        completed_workouts: number | null;
        planned_workouts: number | null;
      }[]
    ).map((w) => ({
      at: w.created_at,
      text: `Weekly check-in: ${w.completed_workouts ?? 0} of ${w.planned_workouts ?? 0} workouts`,
      tone: "#2E7FC0",
    })),
    ...((weighs.data ?? []) as { weight_kg: number; created_at: string }[]).map((w) => ({
      at: w.created_at,
      text: `Weighed in ${displayWeight(Number(w.weight_kg), units)} ${units === "imperial" ? "lb" : "kg"}`,
      tone: "#C79A3B",
    })),
    ...((events.data ?? []) as { event_name: string; created_at: string }[]).map((e) => ({
      at: e.created_at,
      text:
        e.event_name === "login"
          ? "Signed in"
          : e.event_name === "onboarding_complete"
            ? "Finished setting up"
            : "Started a training",
      tone: "#8a90a6",
    })),
  ]
    .filter((i) => !!i.at)
    .sort((a, b) => (a.at < b.at ? 1 : -1))
    .slice(0, 10);

  const questions = (asked.data ?? []) as {
    content: string;
    topic: string | null;
    created_at: string;
  }[];

  return (
    <>
      {contact}
      <p className="text-sm text-muted">{trainingLine}</p>
      <section aria-label="This week" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {rings.map((r) => (
          <div key={r.label} className="flex flex-col items-center text-center">
            <Ring value={r.value} color={r.color} size={70} />
            <span className="mt-1 text-xs font-bold text-brand">{r.label}</span>
            <span className="text-[11px] text-muted">{r.note}</span>
          </div>
        ))}
      </section>
      {roles.some((r) => r === "owner" || r === "admin" || r === "coach") ? (
        <section>
          <h3 className="text-sm font-bold text-brand">Send a quick message</h3>
          <QuickMessage userId={id} back="panel" />
        </section>
      ) : null}
      <section>
        <h3 className="mb-2 text-sm font-bold text-brand">Asked Coach</h3>
        {questions.length ? (
          <ul className="grid gap-2">
            {questions.map((q) => {
              const t = topicInfo(q.topic);
              return (
                <li key={q.created_at} className="rounded-xl bg-page px-3 py-2">
                  <p className="line-clamp-2 text-sm">“{q.content}”</p>
                  <p className="mt-1 flex items-center gap-2 text-[11px] text-muted">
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
                    {when(q.created_at, tz)}
                  </p>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">No questions yet.</p>
        )}
      </section>
      <section>
        <h3 className="mb-2 text-sm font-bold text-brand">Recent activity</h3>
        {items.length ? (
          <ol className="grid gap-0">
            {items.map((i, n) => (
              <li
                key={`${i.at}-${n}`}
                className="flex items-start gap-3 border-b border-[#eef0f5] py-2 last:border-0"
              >
                <span
                  className="mt-1.5 size-2.5 shrink-0 rounded-full"
                  style={{ background: i.tone }}
                  aria-hidden="true"
                />
                <span className="flex-1 text-sm">{i.text}</span>
                <span className="shrink-0 text-xs text-muted">{when(i.at, tz)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted">Nothing in the last few weeks.</p>
        )}
        <Link
          href={`/admin/users/${id}?tab=activity`}
          className="mt-2 inline-block text-sm font-bold text-brand underline"
        >
          See everything
        </Link>
      </section>
    </>
  );
}
