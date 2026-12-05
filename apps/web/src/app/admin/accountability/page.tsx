import type { Metadata } from "next";
import Link from "next/link";
import {
  BARRIERS,
  BARRIER_REPLIES,
  CALL_OUTCOMES,
  callList,
  callOutcomeLabel,
  formatPhone,
  isBarrier,
  toE164,
  weekStart,
  dayKey,
  addDays,
} from "@ck/core";
import { Flash, H1, Panel, Status, Table, chipCls, td } from "@/components/admin/ui";
import { STAT_ICONS, StatCard } from "@/components/admin/StatCard";
import { Ring } from "@/components/admin/TrendChart";
import { QuickMessage } from "@/components/admin/QuickMessage";
import { requireStaff } from "@/lib/admin";
import { loadFollowUpMembers } from "@/lib/followup";
import { logCall } from "./actions";

export const metadata: Metadata = { title: "Accountability" };

const AV = ["#5B4BD6", "#D9578A", "#2F8A4E", "#2E7FC0", "#C79A3B", "#D9772A"];
const avColor = (id: string) =>
  AV[[...id].reduce((n, ch) => n + ch.charCodeAt(0), 0) % AV.length];
function Avatar({ id, name }: { id: string; name: string }) {
  const parts = name.trim().split(/\s+/);
  const ini = ((parts[0] ?? "?").charAt(0) + (parts[1] ?? "").charAt(0)).toUpperCase();
  return (
    <span
      className="grid size-10 shrink-0 place-items-center rounded-full text-xs font-bold text-white"
      style={{ background: avColor(id) }}
      aria-hidden="true"
    >
      {ini || "?"}
    </span>
  );
}
const PHONE_D =
  "M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z";

export default async function AdminAccountability({
  searchParams,
}: {
  searchParams: Promise<{
    sent?: string;
    error?: string;
    days?: string;
    recent?: string;
    called?: string;
    callerror?: string;
  }>;
}) {
  const sp = await searchParams;
  const { db } = await requireStaff(["owner", "admin", "coach"]);
  const minDays = [3, 7, 14].includes(Number(sp.days)) ? Number(sp.days) : 3;
  const includeRecent = sp.recent === "1";
  const followUp = await loadFollowUpMembers(db);
  const toCall = callList(followUp.members, dayKey(new Date()), {
    minDays,
    includeRecent,
  });
  const filterHref = (days: number, recent: boolean) =>
    `/admin/accountability?days=${days}${recent ? "&recent=1" : ""}#call-today`;
  const back = `/admin/accountability?days=${minDays}${includeRecent ? "&recent=1" : ""}`;
  const start = weekStart(dayKey(new Date()));
  const since = addDays(dayKey(new Date(), "America/Vancouver"), -7);
  const [{ data: nutProfiles }, { data: nutMeals }] = await Promise.all([
    db
      .from("nutrition_profiles")
      .select(
        "user_id,daily_calorie_target,daily_protein_target,profiles(first_name,last_name)",
      ),
    db
      .from("meal_logs")
      .select("user_id,meal_date,final_protein_g")
      .gte("meal_date", addDays(dayKey(new Date(), "America/Vancouver"), -6)),
  ]);
  const [risk, checkins, members, helpers, missed] = await Promise.all([
    db
      .from("risk_states")
      .select("user_id,state,last_activity_at,profiles(first_name,last_name,email)")
      .in("state", ["at_risk_7d", "at_risk_14d", "at_risk_3d"])
      .order("last_activity_at"),
    db
      .from("weekly_checkins")
      .select("*", { count: "exact", head: true })
      .eq("week_start", start),
    db
      .from("profiles")
      .select("*", { count: "exact", head: true })
      .eq("onboarding_complete", true),
    db
      .from("support_requests")
      .select("id,user_id,category,message,created_at,profiles(first_name,last_name)")
      .neq("status", "resolved")
      .in("category", ["help", "coaching"])
      .order("created_at", { ascending: false })
      .limit(10),
    // Reasons members gave for a missed workout.
    db
      .from("scheduled_actions")
      .select("id,user_id,scheduled_for,barrier,profiles!inner(first_name,last_name)")
      .eq("action_type", "workout")
      .not("barrier", "is", null)
      .gte("scheduled_for", since)
      .order("scheduled_for", { ascending: false })
      .limit(20),
  ]);
  const nutToday = dayKey(new Date(), "America/Vancouver");
  const nutRows = (
    (nutProfiles ?? []) as unknown as {
      user_id: string;
      daily_protein_target: number;
      profiles: { first_name: string; last_name: string } | null;
    }[]
  )
    .map((p) => {
      const mine = (nutMeals ?? []).filter((m) => m.user_id === p.user_id);
      const days = new Set(mine.map((m) => m.meal_date as string));
      const last = [...days].sort().pop() ?? null;
      const byDay = new Map<string, number>();
      for (const m of mine)
        byDay.set(
          m.meal_date as string,
          (byDay.get(m.meal_date as string) ?? 0) + Number(m.final_protein_g),
        );
      const proteinDays = [...byDay.values()].filter(
        (v) => v >= p.daily_protein_target,
      ).length;
      return { ...p, days: days.size, last, proteinDays };
    })
    .filter((r) => !r.last || r.last <= addDays(nutToday, -2))
    .sort((a, b) => (a.last ?? "").localeCompare(b.last ?? ""));
  type Help = {
    id: string;
    user_id: string;
    category: string;
    message: string;
    created_at: string;
    profiles: { first_name: string; last_name: string } | null;
  };
  type Missed = {
    id: string;
    user_id: string;
    scheduled_for: string;
    barrier: string;
    profiles: { first_name: string; last_name: string } | null;
  };
  const helps = (helpers.data ?? []) as unknown as Help[];
  const missedRows = (missed.data ?? []) as unknown as Missed[];
  type R = {
    user_id: string;
    state: string;
    last_activity_at: string | null;
    profiles: { first_name: string; last_name: string; email: string } | null;
  };
  const rows = (risk.data ?? []) as unknown as R[];
  const pct = members.count
    ? Math.round(((checkins.count ?? 0) / members.count) * 100)
    : 0;
  const quiet7 = rows.filter((r) => r.state === "at_risk_7d").length;
  const paid14 = rows.filter((r) => r.state === "at_risk_14d").length;
  const paidToCall = toCall.filter((m) => m.paid).length;
  return (
    <>
      <H1 sub="Who to call today, who asked for help, and why workouts were missed.">
        Call list
      </H1>
      {sp.sent ? (
        <Flash>Message sent. The member sees it in their notifications.</Flash>
      ) : null}
      {sp.error ? <Flash bad>Write a message first.</Flash> : null}
      {sp.called ? <Flash>Call saved.</Flash> : null}
      {sp.callerror ? (
        <Flash bad>That call did not save. Pick what happened and try again.</Flash>
      ) : null}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard
          icon={PHONE_D}
          color="#D9772A"
          label="To call today"
          value={toCall.length}
          note={<span className="text-muted">{paidToCall} are members</span>}
          href="#call-today"
        />
        <StatCard
          icon={STAT_ICONS.inbox}
          color="#D9578A"
          label="Asked for help"
          value={helps.length}
          note={<span className="text-muted">Waiting for a reply</span>}
          href="#help"
        />
        <StatCard
          icon={STAT_ICONS.stop}
          color="#5B4BD6"
          label="Missed workouts"
          value={missedRows.length}
          note={<span className="text-muted">With a reason, last 7 days</span>}
          href="#missed"
        />
        <StatCard
          icon={STAT_ICONS.clock}
          color="#2E7FC0"
          label="Quiet members"
          value={rows.length}
          note={
            <span className="text-muted">
              {quiet7} quiet 7+ days · {paid14} paid, 14+ days
            </span>
          }
          href="#at-risk"
        />
        <div className="col-span-2 flex items-center gap-4 rounded-2xl bg-white p-4 shadow-[0_2px_14px_rgba(20,27,54,0.08)] ring-1 ring-[#eef0f5] lg:col-span-1">
          <Ring value={pct} color="#2F8A4E" size={72} />
          <span className="text-sm font-semibold text-muted">
            Weekly check-ins done this week
            <span className="block text-xs font-normal">
              {checkins.count ?? 0} of {members.count ?? 0} members
            </span>
          </span>
        </div>
      </div>
      <section id="call-today" className="scroll-mt-4">
        <Panel title={`Call today (${toCall.length})`}>
          <p className="text-xs text-muted">
            Members with no workout for {minDays}+ days or a missed planned workout this
            week. Members (studio clients) first, then free accounts; longest-quiet first.
            After you talk to someone or leave a voicemail they rest for 7 days.
          </p>
          <nav aria-label="Filter the call list" className="mt-3 flex flex-wrap gap-2">
            {[3, 7, 14].map((d) => (
              <Link
                key={d}
                href={filterHref(d, includeRecent)}
                aria-current={d === minDays ? "page" : undefined}
                className={chipCls(d === minDays)}
              >
                No workout {d}+ days
              </Link>
            ))}
            <Link
              className={chipCls(includeRecent)}
              href={filterHref(minDays, !includeRecent)}
            >
              {includeRecent
                ? "Hide people called this week"
                : "Show people called this week"}
            </Link>
          </nav>
          {followUp.callsMissing ? (
            <p className="mt-2 text-xs text-danger">
              Run SQL 0032 in Supabase to save calls (the list already works).
            </p>
          ) : null}
          {toCall.length === 0 ? (
            <p className="mt-3 text-sm text-muted">Nobody to call right now.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {toCall.slice(0, 60).map((m) => {
                const e164 = toE164(m.phone);
                const reason =
                  m.lastReason && isBarrier(m.lastReason) ? m.lastReason : null;
                return (
                  <li key={m.userId} className="py-3 text-sm">
                    <div className="flex flex-wrap items-start gap-3">
                      <Avatar id={m.userId} name={m.name} />
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2">
                          <Link
                            className="font-bold text-brand hover:underline"
                            href={`/admin/users/${m.userId}`}
                          >
                            {m.name}
                          </Link>
                          <Status tone={m.paid ? "ok" : "mute"}>
                            {m.paid ? "Member" : "Free"}
                          </Status>
                          {m.missedLast7 ? (
                            <Status tone="warn">
                              Missed {m.missedLast7} planned this week
                            </Status>
                          ) : null}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          {m.lastWorkoutDay
                            ? `No workout for ${m.quietDays} days (last ${m.lastWorkoutDay})`
                            : `No workout yet (joined ${m.quietDays} days ago)`}
                          {reason
                            ? ` · said: ${BARRIERS.find(([k]) => k === reason)?.[1]}`
                            : ""}
                        </p>
                        {m.lastCall ? (
                          <p className="mt-0.5 text-xs text-muted">
                            Last call{" "}
                            {new Date(m.lastCall.at).toLocaleDateString("en-CA", {
                              timeZone: "America/Vancouver",
                              month: "short",
                              day: "numeric",
                            })}
                            {m.lastCall.by ? ` by ${m.lastCall.by}` : ""}:{" "}
                            {callOutcomeLabel(m.lastCall.outcome)}
                            {m.lastCall.note ? ` · ${m.lastCall.note}` : ""}
                          </p>
                        ) : null}
                      </div>
                      {e164 ? (
                        <a
                          className="inline-flex min-h-10 items-center rounded-xl bg-brand px-4 text-xs font-bold text-on-brand shadow-sm"
                          href={`tel:${e164}`}
                        >
                          Call {formatPhone(e164)}
                        </a>
                      ) : m.phone ? (
                        <span className="text-xs text-danger">
                          {m.phone} (check this number: no country code)
                        </span>
                      ) : (
                        <span className="text-xs text-muted">No phone number</span>
                      )}
                    </div>
                    {followUp.callsMissing ? null : (
                      <form
                        action={logCall.bind(null, m.userId)}
                        className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-page p-2 sm:ml-[52px]"
                      >
                        <input type="hidden" name="back" value={back} />
                        <select
                          name="outcome"
                          aria-label={`What happened when you called ${m.name}`}
                          defaultValue="talked"
                          className="min-h-9 rounded-xl border border-[#dfe3ec] bg-white px-2 text-xs"
                        >
                          {CALL_OUTCOMES.map(([k, label]) => (
                            <option key={k} value={k}>
                              {label}
                            </option>
                          ))}
                        </select>
                        <input
                          name="note"
                          maxLength={500}
                          aria-label={`Note about the call with ${m.name}`}
                          placeholder="Short note (optional)"
                          className="min-h-9 min-w-48 flex-1 rounded-xl border border-[#dfe3ec] bg-white px-2 text-xs"
                        />
                        <button className="min-h-9 rounded-xl border border-[#dfe3ec] bg-white px-3 text-xs font-bold text-brand hover:border-brand/40">
                          Save call
                        </button>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {toCall.length > 60 ? (
            <p className="mt-2 text-xs text-muted">
              Showing the first 60. Use 7+ or 14+ days to focus.
            </p>
          ) : null}
        </Panel>
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section id="help" className="scroll-mt-4">
          <Panel title="Asked for help (needs a reply)">
            {helps.length === 0 ? (
              <p className="text-sm text-muted">No open requests.</p>
            ) : (
              <ul className="divide-y divide-line">
                {helps.map((h) => (
                  <li key={h.id} className="py-3">
                    <div className="flex items-start gap-3">
                      <Avatar
                        id={h.user_id}
                        name={`${h.profiles?.first_name ?? ""} ${h.profiles?.last_name ?? ""}`}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 text-sm">
                          <Link
                            className="font-bold text-brand hover:underline"
                            href={`/admin/users/${h.user_id}`}
                          >
                            {h.profiles?.first_name} {h.profiles?.last_name}
                          </Link>
                          <Status tone="warn">
                            {h.category === "coaching" ? "Coaching" : "General help"}
                          </Status>
                          <span className="text-xs text-muted">
                            {new Date(h.created_at).toLocaleString("en-CA", {
                              timeZone: "America/Vancouver",
                            })}
                          </span>
                        </p>
                        <p className="mt-1 rounded-xl bg-page p-2 text-sm">{h.message}</p>
                        <QuickMessage userId={h.user_id} />
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-xs text-muted">
              The full conversation and &quot;mark resolved&quot; are under{" "}
              <Link className="underline" href="/admin/support">
                Support
              </Link>
              .
            </p>
          </Panel>
        </section>
        <section id="missed" className="scroll-mt-4">
          <Panel title="Missed workouts: what got in the way (last 7 days)">
            {missedRows.length === 0 ? (
              <p className="text-sm text-muted">
                Nothing yet. Reasons appear here when a member who shares records with the
                coach says what got in the way.
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {missedRows.map((m) => {
                  const reason = isBarrier(m.barrier) ? m.barrier : "other";
                  return (
                    <li key={m.id} className="py-3">
                      <div className="flex items-start gap-3">
                        <Avatar
                          id={m.user_id}
                          name={`${m.profiles?.first_name ?? ""} ${m.profiles?.last_name ?? ""}`}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="flex flex-wrap items-center gap-2 text-sm">
                            <Link
                              className="font-bold text-brand hover:underline"
                              href={`/admin/users/${m.user_id}`}
                            >
                              {m.profiles?.first_name} {m.profiles?.last_name}
                            </Link>
                            <Status tone="warn">
                              {BARRIERS.find(([k]) => k === reason)?.[1]}
                            </Status>
                            <span className="text-xs text-muted">
                              missed {m.scheduled_for}
                            </span>
                          </p>
                          <QuickMessage
                            userId={m.user_id}
                            suggestion={BARRIER_REPLIES[reason]}
                          />
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </section>
      </div>
      <div className="grid gap-4 lg:grid-cols-5">
        <section id="at-risk" className="scroll-mt-4 lg:col-span-3">
          <Panel title="Quiet members">
            <Table head={["Member", "State", "Last activity", ""]}>
              {rows.map((r) => (
                <tr key={r.user_id}>
                  <td className={td}>
                    <span className="flex items-center gap-3">
                      <Avatar
                        id={r.user_id}
                        name={`${r.profiles?.first_name ?? ""} ${r.profiles?.last_name ?? ""}`}
                      />
                      <span className="min-w-0">
                        <span className="block font-bold text-brand">
                          {r.profiles?.first_name} {r.profiles?.last_name}
                        </span>
                        <span className="block truncate text-xs text-muted">
                          {r.profiles?.email}
                        </span>
                      </span>
                    </span>
                  </td>
                  <td className={td}>
                    <Status tone={r.state === "at_risk_14d" ? "bad" : "warn"}>
                      {r.state === "at_risk_14d"
                        ? "Paid, quiet 14+ days"
                        : r.state === "at_risk_7d"
                          ? "Quiet 7+ days"
                          : "Quiet 3+ days"}
                    </Status>
                  </td>
                  <td className={td}>
                    {r.last_activity_at
                      ? new Date(r.last_activity_at).toLocaleDateString("en-CA", {
                          timeZone: "America/Vancouver",
                        })
                      : "-"}
                  </td>
                  <td className={td}>
                    <Link
                      className="inline-flex min-h-9 items-center rounded-xl border border-[#dfe3ec] bg-white px-3 text-xs font-bold text-brand hover:border-brand/40"
                      href={`/admin/users/${r.user_id}`}
                    >
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
            </Table>
            {rows.length === 0 ? (
              <p className="py-3 text-sm text-muted">Nobody is at risk right now.</p>
            ) : null}
            <p className="mt-2 text-xs text-muted">
              Reminder: do not chase every free member. Focus on paid members quiet for 14
              days.
            </p>
          </Panel>
        </section>
        <Panel
          title="Nutrition: who may need a nudge (no meal logged for 2+ days)"
          className="lg:col-span-2"
        >
          {nutRows.length === 0 ? (
            <p className="text-sm text-muted">
              Everyone who set up Nutrition has logged recently, or nobody has set it up
              yet.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {nutRows.map((r) => (
                <li
                  key={r.user_id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Avatar
                      id={r.user_id}
                      name={`${r.profiles?.first_name ?? ""} ${r.profiles?.last_name ?? ""}`}
                    />
                    <span className="min-w-0">
                      <b className="block text-brand">
                        {r.profiles?.first_name} {r.profiles?.last_name}
                      </b>
                      <span className="text-xs text-muted">
                        last meal {r.last ?? "never logged"} · {r.days} day
                        {r.days === 1 ? "" : "s"} this week
                      </span>
                    </span>
                  </span>
                  <Link
                    className="text-xs font-bold text-brand underline"
                    href={`/admin/users/${r.user_id}?tab=nutrition`}
                  >
                    Open nutrition
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
