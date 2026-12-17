import type { ReactNode } from "react";
import {
  canAccess,
  displayLength,
  displayWeight,
  resolveMembership,
  type AccessLevel,
  type Units,
} from "@ck/core";
import { ABtn, Panel, Status, Table, aInput, td, chipCls } from "@/components/admin/ui";
import { LineIcon, StatCard, STAT_ICONS } from "@/components/admin/StatCard";
import { Ring } from "@/components/admin/TrendChart";
import {
  addMemberTag,
  giveAccessToUser,
  removeMemberTag,
  removeTrainingAccess,
} from "../../actions";
import type { requireStaff } from "@/lib/admin";

type Ctx = Awaited<ReturnType<typeof requireStaff>>;
const mmss = (sec: number) =>
  `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;
const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-CA", {
        timeZone: "America/Vancouver",
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      })
    : "-";

/* ============================================================== SHARED LOOK */
/** Design C palette for the member tabs. */
export const C = {
  violet: "#5B4BD6",
  pink: "#D9578A",
  green: "#2F8A4E",
  blue: "#2E7FC0",
  gold: "#C79A3B",
  orange: "#D9772A",
  grey: "#9aa0b5",
} as const;
/** Line icons (24 x 24) used across the member tabs. */
export const ICON = {
  ...STAT_ICONS,
  dumbbell: "M6 7v10M18 7v10M3 9.5v5M21 9.5v5M6 12h12",
  play: "M8 5.5v13l10.5-6.5z",
  check: "M4 12.5l5 5L20 6.5",
  scale: "M5 20h14l-1.5-12h-11zM9 8a3 3 0 016 0M12 12.5l1.5-2",
  target: "M12 3a9 9 0 100 18 9 9 0 000-18zM12 7a5 5 0 100 10 5 5 0 000-10zM12 11v2",
  heart: "M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z",
  leaf: "M5 19c0-9 6-14 15-14 0 9-5 15-14 15M5 19l7-7",
  moon: "M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  ruler: "M4 16L16 4l4 4L8 20zM8 12l2 2M11 9l2 2M14 6l2 2",
  camera: "M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 100 7 3.5 3.5 0 000-7z",
  note: "M5 4h10l4 4v12H5zM14 4v5h5M8 13h8M8 17h5",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3",
  flame: "M12 3c1 4 5 5 5 10a5 5 0 01-10 0c0-3 2-4 2-6 1.5 1 3 2 3 4 0-3-1-5 0-8z",
  water: "M12 3s6 6.5 6 11a6 6 0 01-12 0c0-4.5 6-11 6-11z",
  steps:
    "M8 4c2 0 3 2 3 5s-1 5-3 5-3-2-3-5 1-5 3-5zM16 10c2 0 3 2 3 5s-1 5-3 5-3-2-3-5 1-5 3-5z",
} as const;

/** Coloured icon chip next to a heading, used at the top of each card. */
export function CardHead({
  icon,
  color,
  title,
  sub,
  right,
}: {
  icon: string;
  color: string;
  title: ReactNode;
  sub?: ReactNode;
  right?: ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-3">
      <span
        className="grid size-9 shrink-0 place-items-center rounded-xl text-white"
        style={{ background: color }}
      >
        <LineIcon d={icon} className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-base text-brand">{title}</span>
        {sub ? (
          <span className="block text-xs text-muted first-letter:uppercase">{sub}</span>
        ) : null}
      </span>
      {right}
    </div>
  );
}

/** Thin progress bar. */
export function Bar({ pct, color }: { pct: number; color: string }) {
  return (
    <span className="block h-2 overflow-hidden rounded-full bg-[#eceef4]">
      <span
        className="block h-full rounded-full"
        style={{ width: `${Math.max(0, Math.min(100, pct))}%`, background: color }}
      />
    </span>
  );
}

/** Line scaled to its own range (so a 1 kg change shows), with a tooltip on every point. */
export function ScaledLine({
  values,
  labels,
  color,
  unit,
}: {
  values: number[];
  labels: string[];
  color: string;
  unit: string;
}) {
  if (!values.length) return null;
  const W = 600,
    H = 160;
  const min = Math.min(...values),
    max = Math.max(...values),
    span = Math.max(1, max - min);
  const xy = values.map((v, i) => [
    values.length > 1 ? 8 + (i / (values.length - 1)) * (W - 16) : W / 2,
    H - 14 - ((v - min) / span) * (H - 28),
  ]);
  const path = xy
    .map((q, i) => `${i ? "L" : "M"}${q[0].toFixed(1)} ${q[1].toFixed(1)}`)
    .join(" ");
  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-40 w-full"
        preserveAspectRatio="none"
        role="img"
        aria-label={`From ${values[0]} to ${values[values.length - 1]} ${unit}`}
      >
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="#eceef4" />
        ))}
        <path
          d={`${path} L${xy[xy.length - 1][0]} ${H} L${xy[0][0]} ${H}Z`}
          fill={color}
          opacity=".13"
        />
        <path
          d={path}
          fill="none"
          stroke={color}
          strokeWidth="2.5"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
        {xy.map((q, i) => (
          <circle
            key={i}
            cx={q[0]}
            cy={q[1]}
            r="4"
            fill={color}
            stroke="#fff"
            strokeWidth="1.5"
          >
            <title>{`${labels[i]}: ${values[i]} ${unit}`}</title>
          </circle>
        ))}
      </svg>
      <div className="mt-1 flex justify-between text-[11px] text-muted">
        <span>{labels[0]}</span>
        <span>
          Low {min} · High {max} {unit}
        </span>
        <span>{labels[labels.length - 1]}</span>
      </div>
    </div>
  );
}

/** "12 Mar" from a YYYY-MM-DD day. */
export const shortDay = (day: string) =>
  new Date(`${day.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-CA", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
  });
const PALETTE = [C.violet, C.blue, C.pink, C.green, C.orange, C.gold];

/* ============================================================== PROGRAMS */
export async function ProgramsTab({
  ctx,
  id,
  shared,
  firstName,
  canGive = false,
  giveAccess = null,
}: {
  ctx: Ctx;
  id: string;
  shared: boolean;
  firstName: string;
  /** Owners and admins: show Give access / Remove access buttons on each row. */
  canGive?: boolean;
  /** The "Give access to a training" panel, shown under the summary. */
  giveAccess?: ReactNode;
}) {
  const { supabase, db } = ctx;
  const { data: m } = await db
    .from("memberships")
    .select("entitlement,status,period_end,cancel_at_period_end")
    .eq("user_id", id)
    .maybeSingle();
  const entitlement = resolveMembership(m).entitlement;
  const { data: grantRows } = await db
    .from("program_grants")
    .select("program_id")
    .eq("user_id", id);
  const grants = ((grantRows ?? []) as { program_id: string }[]).map((g) => g.program_id);
  const viewer = { entitlement, staffRoles: [] as never[], programGrants: grants };

  const [{ data: programs }, { data: sections }, { data: lessons }] = await Promise.all([
    supabase.from("programs").select("*").order("sort_order"),
    supabase
      .from("program_sections")
      .select("id,program_id,title,order_index")
      .order("order_index"),
    supabase
      .from("lesson_outline")
      .select("id,section_id,title,duration_minutes,order_index"),
  ]);
  const progs = (programs ?? []) as {
    id: string;
    title: string;
    slug: string;
    access_level: AccessLevel;
    published: boolean;
    members_included?: boolean;
  }[];
  const secs = (sections ?? []) as {
    id: string;
    program_id: string;
    title: string;
    order_index: number;
  }[];
  const lessonRows = (lessons ?? []) as {
    id: string;
    section_id: string;
    title: string;
    duration_minutes: number | null;
    order_index: number;
  }[];

  const [{ data: enr }, { data: prog }] = shared
    ? await Promise.all([
        supabase
          .from("program_enrollments")
          .select("program_id,status,started_at,completed_at,current_lesson_id")
          .eq("user_id", id),
        supabase
          .from("lesson_progress")
          .select(
            "lesson_id,started_at,completed_at,playback_seconds,furthest_seconds,watch_seconds,play_count,last_watched_at",
          )
          .eq("user_id", id),
      ])
    : [{ data: [] }, { data: [] }];
  const enrollment = new Map(
    (
      (enr ?? []) as {
        program_id: string;
        status: string;
        started_at: string;
        completed_at: string | null;
        current_lesson_id: string | null;
      }[]
    ).map((e) => [e.program_id, e]),
  );
  const progress = new Map(
    (
      (prog ?? []) as {
        lesson_id: string;
        started_at: string;
        completed_at: string | null;
        playback_seconds: number;
        furthest_seconds: number;
        watch_seconds: number;
        play_count: number;
        last_watched_at: string | null;
      }[]
    ).map((p) => [p.lesson_id, p]),
  );
  const titleOf = new Map(lessonRows.map((l) => [l.id, l.title]));

  const planText =
    entitlement === "ck_premium"
      ? "Premium"
      : entitlement === "ck_member"
        ? "CK Member"
        : "Free";
  const rows = progs.map((p) => {
    const forMembers = p.members_included !== false;
    const allowed = canAccess(viewer, p.access_level, p.id, forMembers);
    const granted = grants.includes(p.id);
    const all = secs
      .filter((x) => x.program_id === p.id)
      .flatMap((x) =>
        lessonRows
          .filter((l) => l.section_id === x.id)
          .sort((a, b) => a.order_index - b.order_index)
          .map((l) => ({ ...l, section: x.title })),
      );
    const done = all.filter((l) => progress.get(l.id)?.completed_at).length;
    const last = all
      .map((l) => {
        const pr = progress.get(l.id);
        return pr?.last_watched_at ?? pr?.completed_at ?? pr?.started_at ?? "";
      })
      .filter(Boolean)
      .sort()
      .pop();
    const why = granted
      ? `Given to ${firstName} (this training only)`
      : p.access_level === "hidden"
        ? "Hidden from all members"
        : !forMembers
          ? `Selected members only; not given to ${firstName}`
          : p.access_level === "free"
            ? "Free training, open to everyone"
            : allowed
              ? `Included in ${firstName}'s ${planText} plan`
              : p.access_level === "coach_only"
                ? "Coaching only (Premium)"
                : `Member training; ${firstName} is on ${planText}`;
    return { p, allowed, granted, all, done, last, why, e: enrollment.get(p.id) };
  });
  const open = rows.filter((r) => r.allowed);
  const locked = rows.filter((r) => !r.allowed);

  const started = rows.filter((r) => r.e || r.done).length;
  const finished = rows.filter((r) => r.e?.status === "completed").length;
  const lessonsDone = rows.reduce((n, r) => n + r.done, 0);

  const card = (r: (typeof rows)[number], i: number) => {
    const pct = r.all.length ? Math.round((r.done / r.all.length) * 100) : 0;
    const completed = r.e?.status === "completed";
    const color = r.allowed ? PALETTE[i % PALETTE.length] : C.grey;
    return (
      <li
        key={r.p.id}
        className="flex flex-col gap-3 rounded-2xl bg-[#f7f8fb] p-4 sm:flex-row sm:items-center"
      >
        <span className="flex min-w-0 flex-1 items-start gap-3">
          <span
            className="grid size-11 shrink-0 place-items-center rounded-xl font-display text-lg text-white"
            style={{ background: color }}
            aria-hidden="true"
          >
            {r.allowed ? r.p.title.charAt(0) : <LineIcon d={ICON.lock} />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-1.5">
              <b className="text-brand">{r.p.title}</b>
              {!r.p.published ? <Status tone="warn">Draft</Status> : null}
              <Status tone={r.allowed ? "ok" : "bad"}>
                {r.allowed ? "Has access" : "Locked"}
              </Status>
            </span>
            <span className="mt-0.5 block text-xs text-muted">{r.why}</span>
            {shared && r.allowed ? (
              <span className="mt-2 flex items-center gap-2">
                <span className="w-full max-w-56">
                  <Bar pct={pct} color={completed ? C.green : color} />
                </span>
                <span className="shrink-0 text-xs font-semibold tabular-nums text-brand">
                  {completed
                    ? "Completed"
                    : r.all.length && (r.e || r.done)
                      ? `${r.done} of ${r.all.length} lessons`
                      : "Not started"}
                </span>
              </span>
            ) : null}
            <span className="mt-1 block text-[11px] text-muted">
              Last activity: {shared && r.last ? when(r.last) : "-"}
            </span>
          </span>
        </span>
        <span className="flex items-center gap-3 sm:justify-end">
          {shared && r.allowed ? (
            <Ring
              value={completed ? 100 : pct}
              color={completed ? C.green : color}
              size={56}
            />
          ) : null}
          {canGive && r.granted ? (
            <form action={removeTrainingAccess.bind(null, id, r.p.id)}>
              <ABtn>Remove access</ABtn>
            </form>
          ) : canGive && !r.allowed && r.p.access_level !== "hidden" ? (
            <form action={giveAccessToUser.bind(null, id)}>
              <input type="hidden" name="program_id" value={r.p.id} />
              <input type="hidden" name="scope" value="training" />
              <ABtn variant="primary">Give this training</ABtn>
            </form>
          ) : null}
        </span>
      </li>
    );
  };

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          icon={ICON.shield}
          color={entitlement === "free" ? C.grey : C.gold}
          label="Plan"
          value={planText}
          note={
            <span className="text-muted">
              {entitlement === "free"
                ? "Member trainings given one at a time"
                : "Every member training is open"}
            </span>
          }
        />
        <StatCard
          icon={ICON.play}
          color={C.violet}
          label="Trainings open"
          value={
            <>
              {open.length}
              <span className="text-base text-muted"> of {rows.length}</span>
            </>
          }
          note={<span className="text-muted">{locked.length} locked</span>}
        />
        <StatCard
          icon={ICON.dumbbell}
          color={C.blue}
          label="Started"
          value={shared ? started : "-"}
          note={
            <span className="text-muted">
              {shared ? `${finished} completed` : "Records hidden"}
            </span>
          }
        />
        <StatCard
          icon={ICON.check}
          color={C.green}
          label="Lessons finished"
          value={shared ? lessonsDone : "-"}
          note={<span className="text-muted">across every training</span>}
        />
      </div>
      <Panel>
        <CardHead
          icon={ICON.play}
          color={C.green}
          title={`${firstName}'s trainings`}
          sub={`Has access (${open.length})`}
        />
        {open.length ? (
          <ul className="grid gap-2">{open.map(card)}</ul>
        ) : (
          <p className="text-sm text-muted">No trainings open.</p>
        )}
        <details className="group mt-4 rounded-2xl border border-[#eef0f5] p-3">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-bold text-brand">
            <span className="grid size-7 place-items-center rounded-lg bg-[#f6dcd7] text-danger">
              <LineIcon d={ICON.lock} className="size-4" />
            </span>
            Locked trainings ({locked.length})
            <span className="ml-auto text-xs font-semibold text-muted group-open:hidden">
              Show
            </span>
            <span className="ml-auto hidden text-xs font-semibold text-muted group-open:inline">
              Hide
            </span>
          </summary>
          {locked.length ? (
            <ul className="mt-3 grid gap-2">{locked.map(card)}</ul>
          ) : (
            <p className="mt-2 text-sm text-muted">Nothing locked.</p>
          )}
        </details>
        {!shared ? (
          <p className="mt-3 text-xs text-muted">
            {firstName}&apos;s records are not shared, so progress is hidden. Access is
            based on the plan and the trainings given one at a time.
          </p>
        ) : null}
      </Panel>
      {giveAccess}
      {shared ? (
        <Panel>
          <CardHead
            icon={ICON.calendar}
            color={C.blue}
            title="Lesson by lesson"
            sub={`Open a training to see every lesson, how far ${firstName} watched and when.`}
          />
          <div className="grid gap-2">
            {rows
              .filter((r) => r.allowed || r.done || r.e)
              .map((r, i) => {
                const pct = r.all.length ? Math.round((r.done / r.all.length) * 100) : 0;
                return (
                  <details key={r.p.id} className="rounded-xl bg-[#f7f8fb] p-3">
                    <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 text-sm">
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ background: PALETTE[i % PALETTE.length] }}
                        aria-hidden="true"
                      />
                      <b className="text-brand">{r.p.title}</b>
                      <span className="text-xs text-muted">
                        {r.e
                          ? r.e.status === "completed"
                            ? `Completed${r.e.completed_at ? ` ${when(r.e.completed_at)}` : ""}`
                            : `Started ${when(r.e.started_at)}`
                          : "Not started"}
                        {" · "}
                        {r.done} of {r.all.length} lessons completed
                        {r.e?.current_lesson_id
                          ? ` · Up next: ${titleOf.get(r.e.current_lesson_id) ?? "-"}`
                          : ""}
                      </span>
                      <span className="ml-auto w-24">
                        <Bar pct={pct} color={C.green} />
                      </span>
                    </summary>
                    {r.all.length ? (
                      <div className="mt-3 rounded-xl bg-white p-2">
                        <Table
                          head={[
                            "Week / phase",
                            "Lesson",
                            "Length",
                            "Furthest point",
                            "Time watched",
                            "Plays",
                            "Last watched",
                            "Completed",
                          ]}
                        >
                          {r.all.map((l) => {
                            const pr = progress.get(l.id);
                            const len = (l.duration_minutes ?? 0) * 60;
                            const lp =
                              len && pr
                                ? Math.min(
                                    100,
                                    Math.round((pr.furthest_seconds / len) * 100),
                                  )
                                : null;
                            return (
                              <tr key={l.id}>
                                <td className={`${td} text-xs text-muted`}>
                                  {l.section}
                                </td>
                                <td className={`${td} font-semibold`}>{l.title}</td>
                                <td className={td}>
                                  {l.duration_minutes ? `${l.duration_minutes} min` : "-"}
                                </td>
                                <td className={td}>
                                  {pr ? (
                                    <>
                                      <span className="tabular-nums">
                                        {mmss(pr.furthest_seconds)}
                                      </span>
                                      {lp !== null ? (
                                        <span className="mt-1 block w-20">
                                          <Bar pct={lp} color={C.violet} />
                                        </span>
                                      ) : null}
                                    </>
                                  ) : (
                                    "-"
                                  )}
                                </td>
                                <td className={td}>
                                  {pr ? mmss(pr.watch_seconds) : "-"}
                                </td>
                                <td className={td}>{pr?.play_count ?? 0}</td>
                                <td className={td}>
                                  {when(pr?.last_watched_at ?? null)}
                                </td>
                                <td className={td}>
                                  {pr?.completed_at ? (
                                    <Status tone="ok">{when(pr.completed_at)}</Status>
                                  ) : pr ? (
                                    <Status tone="warn">Started</Status>
                                  ) : (
                                    <Status tone="mute">Not started</Status>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </Table>
                      </div>
                    ) : (
                      <p className="mt-2 text-sm text-muted">No lessons published yet.</p>
                    )}
                  </details>
                );
              })}
          </div>
        </Panel>
      ) : null}
    </>
  );
}

/* ============================================================== ACTIVITY */
interface Item {
  at: string;
  kind: string;
  text: string;
}

const KINDS = [
  ["all", "Everything"],
  ["workout", "Workouts"],
  ["tracking", "Water, steps, weight"],
  ["checkin", "Check-ins"],
  ["learning", "Trainings and video"],
  ["account", "Account changes"],
  ["visit", "App visits"],
  ["support", "Support"],
] as const;
const FIELD: Record<string, string> = {
  first_name: "first name",
  last_name: "last name",
  phone: "phone",
  units: "units",
  timezone: "timezone",
  hide_bmi: "hide BMI",
  onboarding_complete: "onboarding finished",
  coach_access_at: "sharing with coach",
  photo_coach_access_at: "photo sharing",
  sharing_decided_at: "sharing choice",
  photo_consent_at: "photo storage",
  gender_preference: "gender",
  weekly_target_workouts: "weekly workout target",
  preferred_days: "training days",
  reminder_time: "reminder time",
  active: "plan active",
  workout: "workout reminders",
  water: "water reminders",
  weekly_checkin: "weekly check-in reminders",
  new_content: "new content notices",
  marketing: "marketing messages",
  email: "email",
  sms: "text messages",
  push: "push notifications",
  quiet_hours: "quiet hours",
  primary_goal: "main goal",
  secondary_goals: "other goals",
  level: "level",
  training_location: "where she trains",
  equipment: "equipment",
  weekly_commitment: "weekly commitment",
  nutrition_preference: "food preference",
  activity_range: "usual day",
  sleep_range: "sleep",
  schedule_constraints: "schedule notes",
  safety_flags: "injuries and safety answers",
  starting_reason: "why she started",
  height_cm: "height",
  starting_weight_kg: "starting weight",
  reminder_time2: "reminder time",
};
const show = (v: unknown) =>
  v === null || v === undefined
    ? "none"
    : typeof v === "object"
      ? JSON.stringify(v)
      : v === true
        ? "on"
        : v === false
          ? "off"
          : String(v);

export async function ActivityTab({
  ctx,
  id,
  units,
  photosShared,
  kind,
}: {
  ctx: Ctx;
  id: string;
  units: Units;
  photosShared: boolean;
  kind: string;
}) {
  const { supabase, db } = ctx;
  const L = 60;
  const [
    acts,
    habits,
    weighs,
    meas,
    daily,
    weekly,
    lessons,
    enrol,
    miles,
    changes,
    support,
    photos,
    events,
  ] = await Promise.all([
    supabase
      .from("scheduled_actions")
      .select("action_type,status,scheduled_for,completed_at,created_at,barrier")
      .eq("user_id", id)
      .order("created_at", { ascending: false })
      .limit(L),
    supabase
      .from("habit_logs")
      .select("habit_type,value,log_date,created_at")
      .eq("user_id", id)
      .order("created_at", { ascending: false })
      .limit(L),
    supabase
      .from("weigh_ins")
      .select("weight_kg,log_date,created_at")
      .eq("user_id", id)
      .order("created_at", { ascending: false })
      .limit(L),
    supabase
      .from("body_measurements")
      .select("waist_cm,hips_cm,bust_cm,thigh_cm,arm_cm,log_date,created_at")
      .eq("user_id", id)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("daily_checkins")
      .select("check_date,energy,soreness,sleep,mood,optional_note,created_at")
      .eq("user_id", id)
      .order("created_at", { ascending: false })
      .limit(L),
    supabase
      .from("weekly_checkins")
      .select(
        "week_start,completed_workouts,planned_workouts,energy,sleep,soreness,confidence,obstacle,note,created_at",
      )
      .eq("user_id", id)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("lesson_progress")
      .select(
        "lesson_id,started_at,completed_at,last_watched_at,furthest_seconds,watch_seconds",
      )
      .eq("user_id", id)
      .order("last_watched_at", { ascending: false, nullsFirst: false })
      .limit(L),
    supabase
      .from("program_enrollments")
      .select("started_at,completed_at,status,programs(title)")
      .eq("user_id", id)
      .limit(20),
    supabase
      .from("milestones")
      .select("milestone_type,achieved_at")
      .eq("user_id", id)
      .limit(20),
    supabase
      .from("client_changes")
      .select("source,details,created_at")
      .eq("user_id", id)
      .order("created_at", { ascending: false })
      .limit(L),
    db
      .from("support_requests")
      .select("category,message,status,created_at")
      .eq("user_id", id)
      .order("created_at", { ascending: false })
      .limit(20),
    photosShared
      ? supabase
          .from("progress_photos")
          .select("pose,created_at")
          .eq("user_id", id)
          .order("created_at", { ascending: false })
          .limit(20)
      : Promise.resolve({ data: [] }),
    db
      .from("analytics_events")
      .select("event_name,properties,created_at")
      .eq("user_id", id)
      .order("created_at", { ascending: false })
      .limit(L),
  ]);

  const lessonIds = [
    ...new Set(((lessons.data ?? []) as { lesson_id: string }[]).map((l) => l.lesson_id)),
  ];
  const { data: lessonNames } = lessonIds.length
    ? await supabase.from("lesson_outline").select("id,title").in("id", lessonIds)
    : { data: [] };
  const lname = new Map(
    ((lessonNames ?? []) as { id: string; title: string }[]).map((l) => [l.id, l.title]),
  );
  const wUnit = units === "imperial" ? "lb" : "kg",
    lUnit = units === "imperial" ? "in" : "cm";
  const items: Item[] = [];

  for (const a of (acts.data ?? []) as {
    action_type: string;
    status: string;
    scheduled_for: string;
    completed_at: string | null;
    created_at: string;
    barrier: string | null;
  }[]) {
    if (a.action_type === "workout") {
      const text =
        a.status === "completed"
          ? `Completed workout for ${a.scheduled_for}`
          : a.status === "skipped"
            ? `Skipped workout for ${a.scheduled_for}${a.barrier ? ` (reason: ${a.barrier.replace(/_/g, " ")})` : ""}`
            : a.status === "rescheduled"
              ? `Moved workout from ${a.scheduled_for}`
              : `Workout planned for ${a.scheduled_for}`;
      items.push({ at: a.completed_at ?? a.created_at, kind: "workout", text });
    }
  }
  for (const h of (habits.data ?? []) as {
    habit_type: string;
    value: number;
    log_date: string;
    created_at: string;
  }[]) {
    items.push({
      at: h.created_at,
      kind: "tracking",
      text:
        h.habit_type === "water_ml"
          ? `Logged ${h.value} mL of water (${h.log_date})`
          : `Set steps to ${Number(h.value).toLocaleString("en-CA")} (${h.log_date})`,
    });
  }
  for (const w of (weighs.data ?? []) as {
    weight_kg: number;
    log_date: string;
    created_at: string;
  }[])
    items.push({
      at: w.created_at,
      kind: "tracking",
      text: `Weighed in at ${displayWeight(Number(w.weight_kg), units)} ${wUnit} (${w.log_date})`,
    });
  for (const m of (meas.data ?? []) as Record<string, string | number | null>[]) {
    const parts = [
      ["waist", "waist_cm"],
      ["hips", "hips_cm"],
      ["bust", "bust_cm"],
      ["thigh", "thigh_cm"],
      ["arm", "arm_cm"],
    ]
      .filter(([, k]) => m[k] != null)
      .map(([n, k]) => `${n} ${displayLength(Number(m[k]), units)} ${lUnit}`);
    items.push({
      at: String(m.created_at),
      kind: "tracking",
      text: `Logged measurements: ${parts.join(", ")}`,
    });
  }
  for (const c of (daily.data ?? []) as {
    check_date: string;
    energy: string;
    soreness: string;
    sleep: string;
    mood: string;
    optional_note: string | null;
    created_at: string;
  }[]) {
    items.push({
      at: c.created_at,
      kind: "checkin",
      text: `Daily check-in: energy ${c.energy}, soreness ${c.soreness}, sleep ${c.sleep}, mood ${c.mood}${c.optional_note ? `. Note: "${c.optional_note}"` : ""}`,
    });
  }
  for (const w of (weekly.data ?? []) as Record<string, string | number | null>[]) {
    items.push({
      at: String(w.created_at),
      kind: "checkin",
      text: `Weekly check-in (week of ${w.week_start}): ${w.completed_workouts}/${w.planned_workouts} workouts, energy ${w.energy}/5, sleep ${w.sleep}/5, soreness ${w.soreness}/5, confidence ${w.confidence}/5${w.obstacle ? `, in the way: ${String(w.obstacle).replace(/_/g, " ")}` : ""}${w.note ? `. Note: "${w.note}"` : ""}`,
    });
  }
  for (const l of (lessons.data ?? []) as {
    lesson_id: string;
    started_at: string;
    completed_at: string | null;
    last_watched_at: string | null;
    furthest_seconds: number;
    watch_seconds: number;
  }[]) {
    const name = lname.get(l.lesson_id) ?? "a lesson";
    if (l.completed_at)
      items.push({
        at: l.completed_at,
        kind: "learning",
        text: `Completed lesson "${name}"`,
      });
    if (l.last_watched_at)
      items.push({
        at: l.last_watched_at,
        kind: "learning",
        text: `Watched "${name}": reached ${mmss(l.furthest_seconds)}, ${mmss(l.watch_seconds)} watched in total`,
      });
  }
  for (const e of (enrol.data ?? []) as unknown as {
    started_at: string;
    completed_at: string | null;
    programs: { title: string } | null;
  }[]) {
    items.push({
      at: e.started_at,
      kind: "learning",
      text: `Started training "${e.programs?.title}"`,
    });
    if (e.completed_at)
      items.push({
        at: e.completed_at,
        kind: "learning",
        text: `Finished training "${e.programs?.title}"`,
      });
  }
  for (const m of (miles.data ?? []) as { milestone_type: string; achieved_at: string }[])
    items.push({
      at: m.achieved_at,
      kind: "learning",
      text: `Earned milestone: ${m.milestone_type.replace(/_/g, " ")}`,
    });
  for (const c of (changes.data ?? []) as {
    source: string;
    details: Record<string, { from: unknown; to: unknown }>;
    created_at: string;
  }[]) {
    const text = Object.entries(c.details)
      .map(
        ([k, v]) =>
          `${FIELD[k] ?? k.replace(/_/g, " ")}: ${show(v.from)} to ${show(v.to)}`,
      )
      .join("; ");
    items.push({
      at: c.created_at,
      kind: "account",
      text: `Changed ${c.source === "profiles" ? "profile" : c.source === "onboarding_profiles" ? "questionnaire answers" : c.source === "accountability_plans" ? "training plan" : "notification settings"}: ${text}`,
    });
  }
  for (const s of (support.data ?? []) as {
    category: string;
    message: string;
    status: string;
    created_at: string;
  }[])
    items.push({
      at: s.created_at,
      kind: "support",
      text: `Sent a ${s.category} message: "${s.message.slice(0, 120)}"`,
    });
  for (const p of (photos.data ?? []) as { pose: string; created_at: string }[])
    items.push({
      at: p.created_at,
      kind: "tracking",
      text: `Uploaded a ${p.pose.replace(/_/g, " ")} progress photo`,
    });
  const EVENT: Record<string, string> = {
    dashboard_viewed: "Opened the app",
    program_viewed: "Viewed a training",
    lesson_started: "Opened a lesson",
    paywall_viewed: "Saw the membership offer",
    checkout_started: "Started checkout",
    daily_checkin_completed: "Completed the daily check-in",
    barrier_selected: "Chose what is getting in the way",
    sharing_on: "Turned sharing with coach on",
    sharing_off: "Turned sharing with coach off",
    onboarding_started: "Started onboarding",
    onboarding_completed: "Finished onboarding",
    signup: "Created her account",
  };
  for (const e of (events.data ?? []) as { event_name: string; created_at: string }[]) {
    if (EVENT[e.event_name])
      items.push({
        at: e.created_at,
        kind:
          e.event_name === "dashboard_viewed" ||
          e.event_name === "program_viewed" ||
          e.event_name === "lesson_started" ||
          e.event_name === "paywall_viewed"
            ? "visit"
            : "account",
        text: EVENT[e.event_name],
      });
  }

  const KIND_LOOK: Record<string, { color: string; label: string }> = {
    workout: { color: C.green, label: "Workout" },
    tracking: { color: C.gold, label: "Tracking" },
    checkin: { color: C.pink, label: "Check-in" },
    learning: { color: C.violet, label: "Training" },
    account: { color: C.blue, label: "Account" },
    visit: { color: C.grey, label: "App visit" },
    support: { color: C.orange, label: "Support" },
  };
  const count = new Map<string, number>();
  for (const i of items) count.set(i.kind, (count.get(i.kind) ?? 0) + 1);
  const shown = items
    .filter((i) => kind === "all" || i.kind === kind)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 200);
  const byDay = new Map<string, Item[]>();
  for (const i of shown) {
    const d = i.at.slice(0, 10);
    byDay.set(d, [...(byDay.get(d) ?? []), i]);
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          icon={ICON.dumbbell}
          color={C.green}
          label="Workout updates"
          value={count.get("workout") ?? 0}
          note={<span className="text-muted">in her latest activity</span>}
        />
        <StatCard
          icon={ICON.check}
          color={C.pink}
          label="Check-ins"
          value={count.get("checkin") ?? 0}
          note={<span className="text-muted">daily and weekly</span>}
        />
        <StatCard
          icon={ICON.play}
          color={C.violet}
          label="Training and video"
          value={count.get("learning") ?? 0}
          note={<span className="text-muted">lessons, trainings, milestones</span>}
        />
        <StatCard
          icon={ICON.scale}
          color={C.gold}
          label="Tracking"
          value={count.get("tracking") ?? 0}
          note={<span className="text-muted">water, steps, weight, photos</span>}
        />
      </div>
      <nav aria-label="Activity type" className="flex flex-wrap gap-2">
        {KINDS.map(([k, label]) => (
          <a
            key={k}
            href={`/admin/users/${id}?tab=activity&kind=${k}`}
            aria-current={kind === k ? "page" : undefined}
            className={chipCls(kind === k)}
          >
            {k !== "all" ? (
              <span
                className="size-2 rounded-full"
                style={{ background: KIND_LOOK[k]?.color }}
                aria-hidden="true"
              />
            ) : null}
            {label}
            <span className="opacity-60">
              {k === "all" ? items.length : (count.get(k) ?? 0)}
            </span>
          </a>
        ))}
      </nav>
      {byDay.size === 0 ? (
        <Panel>
          <p className="text-sm text-muted">Nothing here yet.</p>
        </Panel>
      ) : (
        <Panel>
          <ol className="grid gap-5">
            {[...byDay.entries()].map(([day, list]) => (
              <li key={day}>
                <h3 className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-muted">
                  {new Date(`${day}T12:00:00Z`).toLocaleDateString("en-CA", {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    timeZone: "UTC",
                  })}
                  <span className="h-px flex-1 bg-[#eef0f5]" aria-hidden="true" />
                  <span className="normal-case tracking-normal">{list.length}</span>
                </h3>
                <ul className="relative ml-1 border-l-2 border-[#eef0f5] pl-4">
                  {list.map((i, n) => {
                    const look = KIND_LOOK[i.kind] ?? { color: C.grey, label: i.kind };
                    return (
                      <li key={n} className="relative py-2">
                        <span
                          className="absolute -left-[23px] top-3 size-3 rounded-full ring-2 ring-white"
                          style={{ background: look.color }}
                          aria-hidden="true"
                        />
                        <span className="flex flex-wrap items-baseline gap-x-2">
                          <span className="text-xs tabular-nums text-muted">
                            {new Date(i.at).toLocaleTimeString("en-CA", {
                              timeZone: "America/Vancouver",
                              hour: "numeric",
                              minute: "2-digit",
                            })}
                          </span>
                          <span
                            className="text-[11px] font-bold uppercase tracking-wider"
                            style={{ color: look.color }}
                          >
                            {look.label}
                          </span>
                        </span>
                        <span className="block text-sm">{i.text}</span>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ol>
        </Panel>
      )}
      <p className="text-xs text-muted">
        Shows her latest changes and actions. Your access to this page was recorded in the
        audit log.
      </p>
    </>
  );
}

/** Owner/admin: give this member a program the way a payment would (manual membership + enrol). */
export async function GiveAccess({
  userId,
  db,
  firstName,
}: {
  userId: string;
  db: Ctx["db"];
  firstName: string;
}) {
  const { data } = await db.from("programs").select("*").order("sort_order");
  const list = (data ?? []) as {
    id: string;
    title: string;
    access_level: string;
    members_included?: boolean;
  }[];
  return (
    <Panel>
      <CardHead
        icon={ICON.play}
        color={C.violet}
        title="Give access to a training"
        sub="This training only, or the whole CK Membership"
      />
      <p className="rounded-xl bg-[#f7f8fb] p-3 text-sm text-muted">
        Choose <b>This training only</b> when {firstName} bought one training from you:
        only that training opens, the other member trainings stay locked. Choose{" "}
        <b>CK Membership</b> for a studio client: every member training opens. Either way
        the training is added to My Trainings. Take a single training away with Remove
        access on it below; change CK Membership under Overview, Assign manually.
      </p>
      <form
        action={giveAccessToUser.bind(null, userId)}
        className="mt-3 flex flex-wrap items-end gap-2"
      >
        <label className="min-w-60 flex-1 text-xs font-bold text-brand">
          Training
          <select name="program_id" required className={aInput}>
            <option value="">Choose a training</option>
            {list.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} (
                {p.members_included === false
                  ? "selected members only"
                  : p.access_level === "free"
                    ? "free"
                    : "paid"}
                )
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-60 flex-1 text-xs font-bold text-brand">
          What to give
          <select name="scope" className={aInput} defaultValue="training">
            <option value="training">This training only</option>
            <option value="membership">CK Membership (all member trainings)</option>
          </select>
        </label>
        <ABtn variant="primary">Give access</ABtn>
      </form>
    </Panel>
  );
}

/** Internal tags on this member (members never see them). Hidden if the tags database change is not applied. */
export async function MemberTags({
  userId,
  db,
  canEdit,
}: {
  userId: string;
  db: Ctx["db"];
  canEdit: boolean;
}) {
  const all = await db.from("member_tags").select("id,name").order("name");
  if (all.error) return null;
  const { data: mine } = await db
    .from("member_tag_map")
    .select("tag_id")
    .eq("user_id", userId);
  const have = new Set(((mine ?? []) as { tag_id: string }[]).map((m) => m.tag_id));
  const tags = (all.data ?? []) as { id: string; name: string }[];
  return (
    <Panel>
      <CardHead
        icon="M3 12V4h8l10 10-8 8zM7.5 7.5h.01"
        color={C.blue}
        title="Tags"
        sub="Internal, members never see these"
      />
      <div className="flex flex-wrap items-center gap-2">
        {tags
          .filter((t) => have.has(t.id))
          .map((t) => (
            <span
              key={t.id}
              className="inline-flex items-center gap-1 rounded-full bg-[#e8f1fa] px-3 py-1 text-xs font-bold text-[#1f5f94]"
            >
              {t.name}
              {canEdit ? (
                <form action={removeMemberTag.bind(null, userId, t.id)}>
                  <button aria-label={`Remove tag ${t.name}`} className="px-1 text-muted">
                    ×
                  </button>
                </form>
              ) : null}
            </span>
          ))}
        {have.size === 0 ? (
          <span className="text-xs text-muted">No tags yet.</span>
        ) : null}
      </div>
      {canEdit ? (
        <form
          action={addMemberTag.bind(null, userId)}
          className="mt-3 flex flex-wrap items-end gap-2"
        >
          <select
            name="tag_id"
            className={aInput + " max-w-48"}
            aria-label="Existing tag"
          >
            <option value="">Choose a tag</option>
            {tags
              .filter((t) => !have.has(t.id))
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
          </select>
          <input
            name="new_tag"
            maxLength={30}
            placeholder="or type a new tag"
            className={aInput + " max-w-48"}
            aria-label="New tag name"
          />
          <ABtn variant="ghost">Add tag</ABtn>
        </form>
      ) : null}
    </Panel>
  );
}
