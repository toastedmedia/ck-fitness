import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DASH_RANGES, automationDays, dashRange, type AutomationStep } from "@ck/core";
import { EmailHeader } from "@/components/admin/EmailTabs";
import { STAT_ICONS, StatCard, Trend } from "@/components/admin/StatCard";
import { TrendChart } from "@/components/admin/TrendChart";
import { Flash, Panel, Status, Table, td } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import { emailConfigured } from "@/lib/email/send";
import { readAll } from "@/lib/leads";
import {
  STATE_TONE,
  campaignList,
  campaignState,
  emailDashboard,
  perCampaign,
} from "@/lib/email/stats";

export const metadata: Metadata = { title: "Email" };

/** Email dashboard: how emails are doing, what is sending, and inbox health. */
export default async function EmailDashboard({
  searchParams,
}: {
  searchParams: Promise<{ r?: string; tab?: string }>;
}) {
  const sp = await searchParams;
  if (sp.tab === "blasts") redirect("/admin/emails/campaigns");
  if (sp.tab === "auto") redirect("/admin/emails/app");
  const range = dashRange(sp.r === "today" || !sp.r ? "30d" : sp.r);
  const { db } = await requireStaff(OPS);
  const [d, campaigns, autos, runs] = await Promise.all([
    emailDashboard(db, range),
    campaignList(db),
    db.from("crm_automations").select("id,name,active,steps").order("created_at"),
    readAll<{ automation_id: string }>((x, y) =>
      db
        .from("crm_automation_runs")
        .select("automation_id")
        .eq("status", "active")
        .order("automation_id")
        .order("contact_id")
        .range(x, y),
    ),
  ]);
  const per = perCampaign(d.sends);
  const vs = DASH_RANGES.find((r) => r.key === range)!.prev;
  const inRun = new Map<string, number>();
  for (const r of runs.rows)
    inRun.set(r.automation_id, (inRun.get(r.automation_id) ?? 0) + 1);
  const busy = campaigns.filter((c) =>
    ["sending", "scheduled", "paused"].includes(campaignState(c).key),
  );
  const rate = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "–");
  const when = (iso: string) =>
    new Date(iso).toLocaleString("en-CA", {
      timeZone: "America/Vancouver",
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  const automations = (autos.data ?? []) as {
    id: string;
    name: string;
    active: boolean;
    steps: AutomationStep[];
  }[];

  return (
    <>
      <EmailHeader on="dashboard" />
      {emailConfigured() ? null : (
        <Flash bad>
          Sending is not connected yet: add RESEND_API_KEY in Vercel and redeploy.
        </Flash>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <nav aria-label="Time range" className="inline-flex rounded-full bg-page p-1">
          {DASH_RANGES.filter((r) => r.key !== "today").map((r) => (
            <Link
              key={r.key}
              href={`/admin/emails?r=${r.key}`}
              aria-current={r.key === range ? "page" : undefined}
              className={`rounded-lg px-4 py-1.5 text-sm font-semibold ${r.key === range ? "bg-brand text-on-brand" : "text-muted hover:text-brand"}`}
            >
              {r.label}
            </Link>
          ))}
        </nav>
        <span className="text-xs text-muted">
          Counts every email, campaigns and automations. Opens and clicks are tracked on
          emails to leads.
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard
          icon={STAT_ICONS.send}
          color="#141B36"
          label="Emails sent"
          value={d.sent.now.toLocaleString("en-CA")}
          note={<Trend diff={d.sent.now - d.sent.before} vs={vs} />}
        />
        <StatCard
          icon={STAT_ICONS.inbox}
          color="#2E7FC0"
          label="Delivered"
          value={d.leadSent ? `${d.delivered}%` : "–"}
          note={<span className="text-muted">Aim for 98% or more</span>}
        />
        <StatCard
          icon={STAT_ICONS.open}
          color="#C79A3B"
          label="Open rate"
          value={d.leadSent ? `${d.opened.now}%` : "–"}
          note={
            d.leadSent ? (
              <Trend diff={d.opened.now - d.opened.before} unit=" pts" vs={vs} />
            ) : (
              <span className="text-muted">No lead emails in this time</span>
            )
          }
        />
        <StatCard
          icon={STAT_ICONS.click}
          color="#5B4BD6"
          label="Click rate"
          value={d.leadSent ? `${d.clicked.now}%` : "–"}
          note={
            d.leadSent ? (
              <Trend diff={d.clicked.now - d.clicked.before} unit=" pts" vs={vs} />
            ) : undefined
          }
        />
        <StatCard
          icon={STAT_ICONS.user}
          color="#2F8A4E"
          label="Joined the app"
          value={d.joined}
          note={<span className="text-muted">after an email reached them</span>}
        />
        <StatCard
          icon={STAT_ICONS.out}
          color="#D9578A"
          label="Unsubscribed"
          value={d.unsubscribed}
          note={<span className="text-muted">Keep it under 1% of emails</span>}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Sent, opened and clicked" className="lg:col-span-2">
          <TrendChart
            labels={d.labels}
            unit={d.window.unit}
            initial={["sent", "opened", "clicked"]}
            series={[
              { key: "sent", label: "Sent", color: "#141B36", values: d.series.sent },
              {
                key: "opened",
                label: "Opened",
                color: "#C79A3B",
                values: d.series.opened,
              },
              {
                key: "clicked",
                label: "Clicked",
                color: "#5B4BD6",
                values: d.series.clicked,
              },
            ]}
          />
          <p className="mt-2 text-xs text-muted">
            Move over the chart to read each {d.window.unit}. Tap a name to hide or show
            it.
          </p>
        </Panel>
        <Panel title="Running now">
          <ul className="grid gap-4">
            {busy.map((c) => {
              const st = campaignState(c);
              return (
                <li key={c.id}>
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      href={`/admin/emails/${c.id}`}
                      className="font-bold text-brand hover:underline"
                    >
                      {c.name}
                    </Link>
                    <Status tone={STATE_TONE[st.key]}>{st.label}</Status>
                  </div>
                  <p className="text-xs text-muted">
                    {st.key === "scheduled" && c.scheduled_for
                      ? `Goes out ${when(c.scheduled_for)}`
                      : `${c.sent.toLocaleString("en-CA")} of ${c.total.toLocaleString("en-CA")} sent${c.audience?.daily_plan?.length ? " · a few each day" : ""}`}
                  </p>
                  {st.key !== "scheduled" ? (
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#eceef4]">
                      <span
                        className="block h-full rounded-full bg-[#2E7FC0]"
                        style={{
                          width: `${c.total ? Math.round((c.sent / c.total) * 100) : 0}%`,
                        }}
                      />
                    </div>
                  ) : null}
                </li>
              );
            })}
            {automations.map((a) => {
              const days = automationDays(a.steps ?? []);
              return (
                <li key={a.id}>
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      href={`/admin/emails/series/${a.id}`}
                      className="font-bold text-brand hover:underline"
                    >
                      {a.name}
                    </Link>
                    <Status tone={a.active ? "ok" : "mute"}>
                      {a.active ? "On" : "Off"}
                    </Status>
                  </div>
                  <p className="text-xs text-muted">
                    Automation · {(a.steps ?? []).length} emails over{" "}
                    {days[days.length - 1] ?? 0} days · {inRun.get(a.id) ?? 0} people in
                    it now
                  </p>
                </li>
              );
            })}
            {busy.length === 0 && !automations.length ? (
              <li className="text-sm text-muted">Nothing is sending right now.</li>
            ) : null}
          </ul>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Recent campaigns" className="lg:col-span-2">
          <Table head={["Campaign", "Status", "People", "Opened", "Clicked"]}>
            {campaigns.slice(0, 6).map((c) => {
              const st = campaignState(c);
              const m = per.get(c.id);
              return (
                <tr key={c.id}>
                  <td className={td}>
                    <Link
                      href={`/admin/emails/${c.id}`}
                      className="font-bold text-brand hover:underline"
                    >
                      {c.name}
                    </Link>
                    <div className="text-xs text-muted">{c.subject}</div>
                  </td>
                  <td className={td}>
                    <Status tone={STATE_TONE[st.key]}>{st.label}</Status>
                  </td>
                  <td className={`${td} tabular-nums`}>
                    {c.total ? c.total.toLocaleString("en-CA") : "–"}
                  </td>
                  <td className={`${td} tabular-nums`}>
                    {m ? rate(m.opened, m.sent) : "–"}
                  </td>
                  <td className={`${td} tabular-nums`}>
                    {m ? rate(m.clicked, m.sent) : "–"}
                  </td>
                </tr>
              );
            })}
          </Table>
          {campaigns.length === 0 ? (
            <p className="py-3 text-sm text-muted">
              No campaigns yet. Press Create campaign.
            </p>
          ) : null}
          <Link
            href="/admin/emails/campaigns"
            className="mt-3 inline-block text-sm font-bold text-brand underline"
          >
            All campaigns
          </Link>
        </Panel>
        <Panel title="Inbox health">
          {(
            [
              ["Bounced", d.bounced, 2, "Under 2%", true],
              ["Marked as spam", d.spam, 0, "None", false],
              ["Unsubscribed", d.unsubRate, 1, "Under 1%", true],
            ] as const
          ).map(([label, v, limit, safe, isPct]) => {
            const ok = v <= limit;
            return (
              <div key={label} className="mb-4">
                <div className="flex justify-between text-sm">
                  <b>{label}</b>
                  <span className="tabular-nums">{isPct ? `${v}%` : v}</span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#eceef4]">
                  <span
                    className="block h-full rounded-full"
                    style={{
                      width: `${Math.max(3, Math.min(100, v * 20))}%`,
                      background: ok ? "#2F8A4E" : "#C2402F",
                    }}
                  />
                </div>
                <p className="mt-1 text-xs text-muted">Safe level: {safe}</p>
              </div>
            );
          })}
          <p className="rounded-xl bg-page p-3 text-xs text-muted">
            Sending pauses on its own if bounces go over 5% or anyone marks an email as
            spam, so your address stays out of spam folders.
          </p>
        </Panel>
      </div>
    </>
  );
}
