import type { Metadata } from "next";
import Link from "next/link";
import { DASH_RANGES, dashRange, timeLabel, topicInfo } from "@ck/core";
import { Panel, TONES, type Tone } from "@/components/admin/ui";
import { Ring, Spark, TrendChart } from "@/components/admin/TrendChart";
import { ALL_STAFF, OPS, requireStaff } from "@/lib/admin";
import { loadAttention, loadDashboard, loadTopicCounts } from "@/lib/dashboard";

export const metadata: Metadata = { title: "Today" };

const TILE: Record<string, { tone: Tone; color: string; href: string }> = {
  signups: { tone: "violet", color: "#5B4BD6", href: "/admin/users" },
  workouts: { tone: "green", color: "#2F8A4E", href: "/admin/accountability" },
  questions: { tone: "pink", color: "#D9578A", href: "/admin/coach" },
  opens: { tone: "blue", color: "#2E7FC0", href: "/admin/emails" },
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
  searchParams: Promise<{ r?: string }>;
}) {
  const sp = await searchParams;
  const range = dashRange(sp.r);
  const { db, roles, user } = await requireStaff(ALL_STAFF);
  const ops = roles.some((r) => OPS.includes(r));
  const now = new Date();
  const [d, att, me] = await Promise.all([
    loadDashboard(db, range, now),
    loadAttention(db, now),
    db.from("profiles").select("first_name").eq("user_id", user.id).maybeSingle(),
  ]);
  const topics = await loadTopicCounts(db, d.window.start, d.window.end);
  const R = DASH_RANGES.find((x) => x.key === range)!;
  const first = (me.data as { first_name?: string } | null)?.first_name;
  const dateLine = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Vancouver",
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(now);
  const metrics = ops ? d.metrics : d.metrics.filter((m) => m.key !== "opens");

  const needs = [
    att.help && {
      n: att.help,
      text: `${att.help} open help request${att.help > 1 ? "s" : ""}`,
      sub: "Members waiting for a reply",
      href: "/admin/support",
      tone: "pink",
    },
    att.risk && {
      n: att.risk,
      text: `${att.risk} member${att.risk > 1 ? "s" : ""} to call`,
      sub: "Quiet for 7 days or more",
      href: "/admin/accountability",
      tone: "orange",
    },
    att.unhelpful && {
      n: att.unhelpful,
      text: `${att.unhelpful} Coach answer${att.unhelpful > 1 ? "s" : ""} marked unhelpful`,
      sub: "This week · add a coaching note",
      href: "/admin/coach?tab=bad",
      tone: "violet",
    },
    att.bookings.length && {
      n: att.bookings.length,
      text: `${att.bookings.length} consultation${att.bookings.length > 1 ? "s" : ""} today`,
      sub: att.bookings
        .map((b) => `${timeLabel(b.starts_at)} ${b.first_name}`)
        .join(" · "),
      href: "/admin/calendar",
      tone: "blue",
    },
    ops &&
      att.pastDue && {
        n: att.pastDue,
        text: `${att.pastDue} card payment${att.pastDue > 1 ? "s" : ""} failed`,
        sub: "Membership at risk",
        href: "/admin/billing",
        tone: "gold",
      },
    ops &&
      att.bounced && {
        n: att.bounced,
        text: `${att.bounced} email${att.bounced > 1 ? "s" : ""} bounced`,
        sub: "This week · check the addresses",
        href: "/admin/emails?tab=blasts",
        tone: "navy",
      },
  ].filter(Boolean) as {
    n: number;
    text: string;
    sub: string;
    href: string;
    tone: Tone;
  }[];

  const fmax = Math.max(1, ...d.funnel.map((f) => f.value));
  const tmax = Math.max(1, ...topics.map((t) => t.n));

  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">
            {dateLine}
          </p>
          <h1 className="font-display text-[28px] leading-tight text-brand">
            {hello(now)}
            {first ? `, ${first}` : ""}
          </h1>
          <p className="text-sm text-muted">
            What happened{" "}
            {range === "today" ? "today" : `in the last ${R.label.toLowerCase()}`},
            compared with {R.prev}.
          </p>
        </div>
        <nav aria-label="Time range" className="ml-auto flex rounded-full bg-page p-1">
          {DASH_RANGES.map((r) => (
            <Link
              key={r.key}
              href={r.key === "7d" ? "/admin" : `/admin?r=${r.key}`}
              aria-current={r.key === range ? "page" : undefined}
              className={`rounded-full px-4 py-1.5 text-sm font-semibold ${r.key === range ? "bg-accent text-on-accent shadow-sm" : "text-muted hover:text-brand"}`}
            >
              {r.label}
            </Link>
          ))}
        </nav>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {metrics.map((m) => (
          <Link
            key={m.key}
            href={TILE[m.key].href}
            className={`rounded-2xl p-4 ${TONES[TILE[m.key].tone]} hover:opacity-95`}
          >
            <span className="block text-xs font-semibold opacity-90">{m.label}</span>
            <b className="mt-1 block font-display text-3xl tabular-nums">
              {m.total.toLocaleString("en-CA")}
            </b>
            <span className="block text-xs font-semibold opacity-85">
              {m.change == null
                ? `Nothing to compare with ${R.prev}`
                : `${m.change >= 0 ? "▲" : "▼"} ${Math.abs(m.change)}% vs ${R.prev}`}
            </span>
            <Spark values={m.series} />
          </Link>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.7fr_1fr]">
        <Panel title="Trends">
          <TrendChart
            labels={d.labels}
            unit={d.window.unit}
            initial={["signups", "workouts"]}
            series={metrics.map((m) => ({
              key: m.key,
              label: m.label,
              color: TILE[m.key].color,
              values: m.series,
            }))}
          />
          <p className="mt-2 text-xs text-muted">
            Move over the chart to read each {d.window.unit}. Tap a name to add or hide
            its line.
          </p>
        </Panel>
        <Panel title="Member health">
          <div className="grid grid-cols-2 gap-4">
            {d.rings.map((r) => (
              <div key={r.label} className="flex items-center gap-3">
                <Ring value={r.value} color={r.color} />
                <div className="min-w-0">
                  <p className="text-sm font-semibold leading-snug text-brand">
                    {r.label}
                  </p>
                  <p className="text-xs tabular-nums text-muted">{r.detail}</p>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted">
            Out of {d.memberCount} members who finished setup (staff left out).
            Notifications counts iPhone app users.
          </p>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Needs you">
          {needs.length === 0 ? (
            <p className="py-3 text-sm text-muted">Nothing needs you right now.</p>
          ) : (
            <ul className="flex flex-col">
              {needs.map((x) => (
                <li key={x.text} className="border-t border-line first:border-t-0">
                  <Link
                    href={x.href}
                    className="flex items-center gap-3 py-2.5 hover:opacity-80"
                  >
                    <span
                      className={`grid size-9 shrink-0 place-items-center rounded-xl text-sm font-bold ${TONES[x.tone]}`}
                    >
                      {x.n}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-brand">{x.text}</span>
                      <span className="block truncate text-xs text-muted">{x.sub}</span>
                    </span>
                    <span aria-hidden="true" className="text-muted">
                      ›
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="From lead to member">
          <div className="flex flex-col gap-2.5">
            {d.funnel.map((f, i) => (
              <div
                key={f.label}
                className="grid grid-cols-[minmax(0,8.5rem)_1fr_3rem] items-center gap-2 text-sm"
              >
                <span className="truncate">{f.label}</span>
                <span className="h-6 overflow-hidden rounded-lg bg-page">
                  <span
                    className="block h-full rounded-lg"
                    style={{
                      width: `${Math.max(3, (f.value / fmax) * 100)}%`,
                      background: ["#7A8199", "#5B4BD6", "#D9772A", "#2F8A4E", "#C79A3B"][
                        i
                      ],
                    }}
                  />
                </span>
                <b className="text-right tabular-nums">{f.value}</b>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted">
            People who arrived{" "}
            {range === "today" ? "today" : `in the last ${R.label.toLowerCase()}`}. A big
            drop between two bars is where people get stuck.
          </p>
        </Panel>
        <Panel title="What members ask Coach">
          {topics.length === 0 ? (
            <p className="py-3 text-sm text-muted">
              No sorted questions in this time yet.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {topics.slice(0, 6).map((t) => {
                const info = topicInfo(t.topic);
                return (
                  <Link
                    key={t.topic}
                    href={`/admin/coach?topic=${t.topic}&r=${range}`}
                    className="grid grid-cols-[minmax(0,9rem)_1fr_2.5rem] items-center gap-2 text-sm hover:opacity-80"
                  >
                    <span className="truncate">{info.label}</span>
                    <span className="h-3 overflow-hidden rounded-full bg-page">
                      <span
                        className="block h-full rounded-full"
                        style={{
                          width: `${(t.n / tmax) * 100}%`,
                          background: info.color,
                        }}
                      />
                    </span>
                    <b className="text-right tabular-nums">{t.n}</b>
                  </Link>
                );
              })}
            </div>
          )}
          <Link
            href={`/admin/coach?r=${range}`}
            className="mt-3 inline-block text-xs font-bold text-brand underline"
          >
            See every question
          </Link>
        </Panel>
      </div>
    </>
  );
}
