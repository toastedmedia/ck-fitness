import type { Metadata } from "next";
import Link from "next/link";
import {
  DASH_RANGES,
  dashRange,
  dayKey,
  timeLabel,
  topicInfo,
  zonedTime,
  type StaffRole,
  personName,
  nameCase,
} from "@ck/core";
import { StatCard } from "@/components/admin/StatCard";
import { Ring, TrendChart } from "@/components/admin/TrendChart";
import { HotLeads } from "@/components/admin/HotLeads";
import { Flash, H1, Panel, btnCls } from "@/components/admin/ui";
import { ALL_STAFF, OPS, SUPPORT, requireStaff } from "@/lib/admin";
import { loadInbox } from "@/lib/assistant/inbox";
import { waitingCount } from "@/lib/assistant/learning";
import { loadHotLeads } from "@/lib/hot-leads";
import { loadAttention, loadDashboard, loadTopicCounts } from "@/lib/dashboard";

export const metadata: Metadata = { title: "Today" };

const TZ = "America/Vancouver";
const PEOPLE: StaffRole[] = ["owner", "admin", "coach"];

const METRIC: Record<string, { color: string; href: string }> = {
  signups: { color: "#5B4BD6", href: "/admin/users" },
  workouts: { color: "#2F8A4E", href: "/admin/accountability" },
  questions: { color: "#D9578A", href: "/admin/coach" },
  opens: { color: "#2E7FC0", href: "/admin/emails" },
};

const hello = (now: Date) => {
  const h = Number(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Vancouver",
      hour: "numeric",
      hour12: false,
    }).format(now),
  );
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};

export default async function AdminToday({
  searchParams,
}: {
  searchParams: Promise<{ r?: string; hot?: string }>;
}) {
  const sp = await searchParams;
  const range = dashRange(sp.r);
  const { db, roles, user } = await requireStaff(ALL_STAFF);
  const ops = roles.some((r) => OPS.includes(r));
  const can = (allowed: readonly StaffRole[]) => roles.some((r) => allowed.includes(r));
  const now = new Date();
  const today = dayKey(now, TZ);
  const [d, att, me, due, inbox, asked, hot] = await Promise.all([
    loadDashboard(db, range, now),
    loadAttention(db, now),
    db.from("profiles").select("first_name").eq("user_id", user.id).maybeSingle(),
    db
      .from("crm_tasks")
      .select("id", { count: "exact", head: true })
      .is("done_at", null)
      .lte("due_at", zonedTime(today, "23:59", TZ).toISOString()),
    ops ? loadInbox(db).catch(() => []) : [],
    ops ? waitingCount(db) : 0,
    can(PEOPLE)
      ? loadHotLeads(db, now).catch((e: Error) => {
          console.error("hot leads failed", e.message);
          return null;
        })
      : null,
  ]);
  const ready = inbox.filter((i) => i.state === "pending").length;
  const topics = await loadTopicCounts(db, d.window.start, d.window.end);
  const R = DASH_RANGES.find((x) => x.key === range)!;
  const first = (me.data as { first_name?: string } | null)?.first_name;
  const dateLine = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Vancouver",
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(now);
  const span = range === "today" ? "today" : `last ${R.label.toLowerCase()}`;
  const metrics = ops ? d.metrics : d.metrics.filter((m) => m.key !== "opens");

  const s1 = (n: number, one: string, many: string) => (n === 1 ? one : many);
  // Only work a person can finish, most urgent first, and only pages this role can open.
  const needs = [
    can(SUPPORT) && {
      n: att.help,
      label: s1(att.help, "Help request", "Help requests"),
      sub: "Members waiting for a reply. Answer the oldest first.",
      href: "/admin/support",
    },
    ops && {
      n: ready,
      label: s1(ready, "Reply ready to send", "Replies ready to send"),
      sub: "Written by the Assistant. Check the words, then send.",
      href: "/admin?assistant=1",
    },
    can(PEOPLE) && {
      n: att.bookings.length,
      label: s1(att.bookings.length, "Consultation today", "Consultations today"),
      sub: att.bookings[0]
        ? `First one at ${timeLabel(att.bookings[0].starts_at)}, ${nameCase(att.bookings[0].first_name)}.`
        : "",
      href: "/admin/calendar",
    },
    can(PEOPLE) && {
      n: due.count ?? 0,
      label: s1(due.count ?? 0, "Lead to follow up", "Leads to follow up"),
      sub: "Their follow-up date is today or has passed.",
      href: "/admin/leads",
    },
    ops && {
      n: att.pastDue,
      label: s1(att.pastDue, "Declined card", "Declined cards"),
      sub: "Access ends 3 days after a missed payment.",
      href: "/admin/billing",
    },
    can(PEOPLE) && {
      n: Math.min(10, att.risk),
      label: s1(att.risk, "Person to call", "People to call"),
      sub:
        att.risk > 10
          ? `Start with 10 of the ${att.risk} who went quiet for 7 days or more.`
          : "Quiet for 7 days or more.",
      href: "/admin/accountability",
    },
    can(PEOPLE) && {
      n: att.unhelpful,
      label: s1(
        att.unhelpful,
        "Coach answer marked unhelpful",
        "Coach answers marked unhelpful",
      ),
      sub: "This week. Add a coaching note so it answers better.",
      href: "/admin/coach?tab=bad",
    },
    ops && {
      n: asked,
      label: s1(asked, "Thing to teach the Assistant", "Things to teach the Assistant"),
      sub: "Corrections to approve and questions it could not answer.",
      href: "/admin/assistant/learning",
    },
    ops && {
      n: att.bounced,
      label: s1(att.bounced, "Email bounced", "Emails bounced"),
      sub: "This week. Check the addresses.",
      href: "/admin/emails/subscribers",
    },
  ].filter((x): x is { n: number; label: string; sub: string; href: string } =>
    Boolean(x && x.n),
  );

  const fmax = Math.max(1, ...d.funnel.map((f) => f.value));
  const tmax = Math.max(1, ...topics.map((t) => t.n));

  const change = (c: number | null) =>
    c == null
      ? `Nothing to compare with ${R.prev}`
      : c === 0
        ? `Same as ${R.prev}`
        : `${Math.abs(c)}% ${c > 0 ? "more" : "fewer"} than ${R.prev}`;
  return (
    <>
      <H1
        sub={dateLine}
        right={
          <nav
            aria-label="Time range for the numbers"
            className="flex rounded-[10px] bg-[#eceef5] p-1"
          >
            {DASH_RANGES.map((r) => (
              <Link
                key={r.key}
                href={r.key === "7d" ? "/admin" : `/admin?r=${r.key}`}
                aria-current={r.key === range ? "page" : undefined}
                className={`inline-flex min-h-8 items-center rounded-lg px-3 text-sm font-semibold ${r.key === range ? "bg-brand text-on-brand" : "text-brand hover:bg-white"}`}
              >
                {r.label}
              </Link>
            ))}
          </nav>
        }
      >
        {hello(now)}
        {first ? `, ${first}` : ""}
      </H1>

      {sp.hot === "saved" ? <Flash>Saved. On to the next one.</Flash> : null}
      {sp.hot === "error" ? (
        <Flash bad>That did not save. Pick what happened and try again.</Flash>
      ) : null}
      {hot ? <HotLeads people={hot.people} done={hot.done} /> : null}

      <div className="grid gap-4 lg:grid-cols-[1.7fr_1fr]">
        <Panel hot title="Do these first">
          {needs.length === 0 ? (
            <p className="py-3 text-[15px] text-muted">
              Nothing is waiting. Everything is answered.
            </p>
          ) : (
            <ul>
              {needs.map((x) => (
                <li
                  key={x.href + x.label}
                  className="flex items-center gap-4 border-t border-[#e3e5ee] py-3 first:border-t-0"
                >
                  <b className="w-12 shrink-0 text-[28px] font-bold leading-none tabular-nums text-brand">
                    {x.n}
                  </b>
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-semibold text-brand">
                      {x.label}
                    </span>
                    <span className="block text-[13px] text-muted">{x.sub}</span>
                  </span>
                  <Link
                    href={x.href}
                    className={btnCls()}
                    aria-label={`Open: ${x.n} ${x.label}`}
                  >
                    Open
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <div className="flex flex-col gap-4">
          {can(PEOPLE) ? (
            <Panel title="Consultations today">
              {att.bookings.length ? (
                <ol className="ml-1.5 border-l-2 border-[#f0e6c8]">
                  {att.bookings.map((b) => (
                    <li key={b.starts_at + b.first_name} className="relative pb-3 pl-5">
                      <i
                        aria-hidden="true"
                        className="absolute -left-[7px] top-1.5 size-3 rounded-full bg-accent"
                      />
                      <span className="block text-[13px] text-muted">
                        {timeLabel(b.starts_at)}
                      </span>
                      <span className="text-[15px]">
                        {personName(b)}
                        {b.goal ? `, ${b.goal.slice(0, 80)}` : ""}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="mb-3 text-[15px] text-muted">None today.</p>
              )}
              <Link href="/admin/calendar" className={btnCls()}>
                Open the calendar
              </Link>
            </Panel>
          ) : null}
          {can(PEOPLE) ? (
            <Panel title="What members ask Coach" className="flex-1">
              {topics.length === 0 ? (
                <p className="mb-3 text-[15px] text-muted">No questions in this time.</p>
              ) : (
                <ul className="mb-3 grid gap-2.5">
                  {topics.slice(0, 5).map((t) => (
                    <li key={t.topic}>
                      <Link
                        href={`/admin/coach?topic=${t.topic}&r=${range}`}
                        className="grid grid-cols-[minmax(0,9.5rem)_1fr_2rem] items-center gap-3 text-[15px] hover:underline"
                      >
                        <span className="truncate">{topicInfo(t.topic).label}</span>
                        <Bar share={t.n / tmax} />
                        <b className="text-right tabular-nums">{t.n}</b>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <Link href={`/admin/coach?r=${range}`} className={btnCls()}>
                Open Ask Coach
              </Link>
            </Panel>
          ) : null}
          {can(PEOPLE) ? null : (
            <Panel title="New to a page?">
              <p className="mb-3 text-[15px]">
                Tap How this works on any page, or read the guides for your job in order.
              </p>
              <Link href="/admin/guides" className={btnCls()}>
                Open the knowledge base
              </Link>
            </Panel>
          )}
        </div>
      </div>

      <div
        className={`grid grid-cols-2 gap-3 ${metrics.length > 3 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}
      >
        {metrics.map((m) => (
          <StatCard
            key={m.key}
            href={ops || m.key !== "signups" ? METRIC[m.key].href : undefined}
            label={m.label}
            value={m.total.toLocaleString("en-CA")}
            note={<span className="text-muted">{change(m.change)}</span>}
          />
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.7fr_1fr]">
        <Panel title={`Day by day, ${span}`}>
          <TrendChart
            labels={d.labels}
            unit={d.window.unit}
            initial={["signups", "workouts"]}
            series={metrics.map((m) => ({
              key: m.key,
              label: m.label,
              color: METRIC[m.key].color,
              values: m.series,
            }))}
          />
          <p className="mt-2 text-[13px] text-muted">
            Move over the chart to read each {d.window.unit}. Tap a name to add or hide
            its line.
          </p>
        </Panel>
        <Panel title={`From lead to member, ${span}`}>
          <ul className="grid gap-3">
            {d.funnel.map((f) => (
              <li
                key={f.label}
                className="grid grid-cols-[minmax(0,9.5rem)_1fr_2.5rem] items-center gap-3 text-[15px]"
              >
                <span>{f.label}</span>
                <Bar share={f.value / fmax} />
                <b className="text-right tabular-nums">{f.value}</b>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[13px] text-muted">
            A big drop between two lines is where people get stuck.
          </p>
        </Panel>
      </div>

      <Panel title="Member health">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {d.rings.map((r) => (
            <div key={r.label} className="flex items-center gap-3">
              <Ring value={r.value} color={r.color} />
              <div className="min-w-0">
                <p className="text-[15px] font-semibold leading-snug text-brand">
                  {r.label}
                </p>
                <p className="text-[13px] tabular-nums text-muted">{r.detail}</p>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[13px] text-muted">
          Out of {d.memberCount} members who finished setup (staff left out).
          Notifications counts people with the phone app.
        </p>
      </Panel>
    </>
  );
}

/** A plain horizontal bar, as a share of the longest one. */
function Bar({ share }: { share: number }) {
  return (
    <span className="h-3 overflow-hidden rounded-full bg-[#eceef5]">
      <span
        className="block h-full rounded-full bg-[#5b4bd6]"
        style={{ width: `${share > 0 ? Math.max(3, share * 100) : 0}%` }}
      />
    </span>
  );
}
