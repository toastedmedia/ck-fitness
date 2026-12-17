import type { Metadata } from "next";
import Link from "next/link";
import { automationDays, type AutomationStep } from "@ck/core";
import { CampaignResults } from "@/components/admin/CampaignResults";
import { AutoSubmitSelect } from "@/components/admin/AutoSubmit";
import { EmailHeader } from "@/components/admin/EmailTabs";
import { STAT_ICONS, StatCard } from "@/components/admin/StatCard";
import { TrendChart } from "@/components/admin/TrendChart";
import { Panel, Status, Table, aInput, td } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import { campaignResults } from "@/lib/email/results";
import { readAll } from "@/lib/leads";
import { campaignList, leadSends, perCampaign } from "@/lib/email/stats";

export const metadata: Metadata = { title: "Email reports" };

/** One campaign in detail (funnel, when people opened, who did what) and every automation. */
export default async function Reports({
  searchParams,
}: {
  searchParams: Promise<{ c?: string; show?: string }>;
}) {
  const sp = await searchParams;
  const { db } = await requireStaff(OPS);
  const [campaigns, sends, autos, runs] = await Promise.all([
    campaignList(db),
    leadSends(db),
    db.from("crm_automations").select("id,name,active,steps").order("created_at"),
    readAll<{ automation_id: string; status: string }>((x, y) =>
      db
        .from("crm_automation_runs")
        .select("automation_id,status")
        .order("automation_id")
        .order("contact_id")
        .range(x, y),
    ),
  ]);
  const per = perCampaign(sends);
  const tracked = campaigns.filter(
    (c) => c.audience?.kind === "leads" && c.status !== "draft",
  );
  const pick = tracked.find((c) => c.id === sp.c) ?? tracked[0];
  const rows = pick ? await campaignResults(db, pick.id) : [];
  const m = pick ? per.get(pick.id) : undefined;
  const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "–");

  // Opens and clicks in the first 48 hours, in 2-hour steps from the first email.
  const mine = pick ? sends.filter((s) => s.campaign_id === pick.id) : [];
  const first = mine
    .map((s) => s.sent_at)
    .filter(Boolean)
    .sort()[0];
  const steps = 24;
  const labels: string[] = [];
  const opens = new Array(steps).fill(0);
  const clicks = new Array(steps).fill(0);
  if (first) {
    const t0 = new Date(first).getTime();
    for (let i = 0; i < steps; i++)
      labels.push(
        new Date(t0 + i * 2 * 3_600_000).toLocaleString("en-CA", {
          timeZone: "America/Vancouver",
          weekday: "short",
          hour: "numeric",
        }),
      );
    const slot = (iso: string | null) => {
      if (!iso) return -1;
      const i = Math.floor((new Date(iso).getTime() - t0) / (2 * 3_600_000));
      return i >= 0 && i < steps ? i : -1;
    };
    for (const s of mine) {
      const a = slot(s.opened_at);
      if (a >= 0) opens[a]++;
      const b = slot(s.clicked_at);
      if (b >= 0) clicks[b]++;
    }
  }
  const joined = rows.filter((r) => r.joined).length;
  const automations = (autos.data ?? []) as {
    id: string;
    name: string;
    active: boolean;
    steps: AutomationStep[];
  }[];
  const runRows = runs.rows;
  const count = (id: string, st: string) =>
    runRows.filter((r) => r.automation_id === id && r.status === st).length;

  return (
    <>
      <EmailHeader on="reports" />
      {pick ? (
        <>
          <form
            className="flex flex-wrap items-center gap-2"
            action="/admin/emails/reports"
          >
            <label className="text-xs font-bold text-brand" htmlFor="c">
              Campaign
            </label>
            <AutoSubmitSelect
              id="c"
              name="c"
              defaultValue={pick.id}
              className={`${aInput} !w-auto max-w-full`}
            >
              {tracked.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </AutoSubmitSelect>
            <noscript>
              <button className="min-h-10 rounded-[10px] bg-brand px-4 text-sm font-semibold text-on-brand">
                Show
              </button>
            </noscript>
            <Link
              href={`/admin/emails/${pick.id}`}
              className="text-sm font-bold text-brand underline"
            >
              Open the campaign
            </Link>
          </form>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <StatCard
              icon={STAT_ICONS.send}
              color="#141B36"
              label="Sent"
              value={(m?.sent ?? 0).toLocaleString("en-CA")}
              note={
                <span className="text-muted">
                  of {pick.total.toLocaleString("en-CA")}
                </span>
              }
            />
            <StatCard
              icon={STAT_ICONS.inbox}
              color="#2E7FC0"
              label="Delivered"
              value={pct(m?.delivered ?? 0, m?.sent ?? 0)}
            />
            <StatCard
              icon={STAT_ICONS.open}
              color="#C79A3B"
              label="Opened"
              value={pct(m?.opened ?? 0, m?.sent ?? 0)}
              note={<span className="text-muted">Fitness emails average about 38%</span>}
            />
            <StatCard
              icon={STAT_ICONS.click}
              color="#5B4BD6"
              label="Clicked"
              value={pct(m?.clicked ?? 0, m?.sent ?? 0)}
            />
            <StatCard
              icon={STAT_ICONS.user}
              color="#2F8A4E"
              label="Have the app"
              value={joined}
              note={
                <span className="text-muted">
                  {pct(joined, rows.length)} of the people
                </span>
              }
            />
            <StatCard
              icon={STAT_ICONS.out}
              color="#D9578A"
              label="Bounced"
              value={m?.bounced ?? 0}
            />
          </div>
          <Panel title="When people opened and clicked (first 48 hours)">
            {first ? (
              <TrendChart
                labels={labels}
                unit="2 hours"
                initial={["opens", "clicks"]}
                series={[
                  { key: "opens", label: "Opens", color: "#C79A3B", values: opens },
                  { key: "clicks", label: "Clicks", color: "#5B4BD6", values: clicks },
                ]}
              />
            ) : (
              <p className="text-sm text-muted">Nothing sent yet.</p>
            )}
          </Panel>
          <CampaignResults
            campaignId={pick.id}
            rows={rows}
            show={sp.show}
            base={`/admin/emails/reports?c=${pick.id}&`}
            deliveryKnown={Boolean(process.env.RESEND_WEBHOOK_SECRET)}
          />
        </>
      ) : (
        <Panel>
          <p className="text-sm text-muted">
            Reports appear once a campaign to leads has gone out. Emails to app members
            are counted on the Dashboard; their opens are not tracked.
          </p>
        </Panel>
      )}
      <Panel title="Automations">
        <Table
          head={["Automation", "Status", "Emails", "In it now", "Finished", "Stopped"]}
        >
          {automations.map((a) => {
            const d = automationDays(a.steps ?? []);
            return (
              <tr key={a.id}>
                <td className={td}>
                  <Link
                    href={`/admin/emails/series/${a.id}`}
                    className="font-bold text-brand hover:underline"
                  >
                    {a.name}
                  </Link>
                </td>
                <td className={td}>
                  <Status tone={a.active ? "ok" : "mute"}>
                    {a.active ? "On" : "Off"}
                  </Status>
                </td>
                <td className={`${td} text-xs text-muted`}>
                  {(a.steps ?? []).length} over {d[d.length - 1] ?? 0} days
                </td>
                <td className={`${td} tabular-nums`}>{count(a.id, "active")}</td>
                <td className={`${td} tabular-nums`}>{count(a.id, "done")}</td>
                <td className={`${td} tabular-nums`}>{count(a.id, "stopped")}</td>
              </tr>
            );
          })}
        </Table>
      </Panel>
    </>
  );
}
