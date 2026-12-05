import type { Metadata } from "next";
import { EMAIL_LABELS, ALWAYS_SENT, renderEmail, type EmailKey } from "@ck/core";
import Link from "next/link";
import { ABtn, Flash, H1, Panel, Status, Table, Tile, td } from "@/components/admin/ui";
import { EmailTabs } from "@/components/admin/EmailTabs";
import { BOOKING_TZ, zonedTime } from "@ck/core";
import { readAll } from "@/lib/leads";
import type { CampaignRow } from "@/lib/email/campaign";
import { OPS, requireStaff } from "@/lib/admin";
import { emailConfigured } from "@/lib/email/send";
import { sendTestEmail } from "../actions";

export const metadata: Metadata = { title: "Emails" };

/** Every email the app sends, shown as members see it, with a button to send yourself a test. */
export default async function AdminEmails({
  searchParams,
}: {
  searchParams: Promise<{
    sent?: string;
    error?: string;
    tab?: string;
    range?: string;
    status?: string;
    q?: string;
  }>;
}) {
  const sp = await searchParams;
  const { db } = await requireStaff(OPS);
  const tab = sp.tab === "auto" ? "auto" : sp.tab === "blasts" ? "blasts" : "overview";
  const auto = tab === "auto";
  const { data: rows } = auto
    ? { data: [] }
    : await db
        .from("email_campaigns")
        .select("id,name,subject,status,total,sent,failed,created_at,audience")
        .order("created_at", { ascending: false });
  const campaigns = (rows ?? []) as (Pick<
    CampaignRow,
    "id" | "name" | "subject" | "status" | "total" | "sent" | "failed" | "created_at"
  > & { audience: { kind?: string } | null })[];

  // Every lead email's tracking, for the numbers and each blast's rates.
  type Send = {
    campaign_id: string;
    status: string;
    sent_at: string | null;
    delivered_at: string | null;
    opened_at: string | null;
    clicked_at: string | null;
    bounced_at: string | null;
    complained_at: string | null;
  };
  const { rows: sends } = auto
    ? { rows: [] as Send[] }
    : await readAll<Send>((x, y) =>
        db
          .from("crm_campaign_sends")
          .select(
            "campaign_id,status,sent_at,delivered_at,opened_at,clicked_at,bounced_at,complained_at",
          )
          .order("campaign_id")
          .range(x, y),
      );
  const days = sp.range === "7" ? 7 : sp.range === "30" ? 30 : 1;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: BOOKING_TZ }).format(
    new Date(),
  );
  const since = new Date(
    zonedTime(today, "00:00", BOOKING_TZ).getTime() - (days - 1) * 86_400_000,
  ).toISOString();
  const inRange = (t: string | null) => Boolean(t && t >= since);
  const lead = {
    sent: sends.filter((r) => inRange(r.sent_at)).length,
    delivered: sends.filter((r) => inRange(r.delivered_at)).length,
    bounced: sends.filter((r) => inRange(r.bounced_at)).length,
    opened: sends.filter((r) => inRange(r.opened_at)).length,
    clicked: sends.filter((r) => inRange(r.clicked_at)).length,
    spam: sends.filter((r) => inRange(r.complained_at)).length,
  };
  const [memberSent, seriesSent, unsubs, waiting] =
    tab === "overview"
      ? await Promise.all([
          db
            .from("email_campaign_sends")
            .select("user_id", { count: "exact", head: true })
            .gte("sent_at", since),
          db
            .from("crm_activities")
            .select("id", { count: "exact", head: true })
            .like("body", "Email sent (automation%")
            .gte("created_at", since),
          db
            .from("crm_contacts")
            .select("id", { count: "exact", head: true })
            .gte("unsubscribed_at", since),
          db
            .from("crm_campaign_sends")
            .select("campaign_id", { count: "exact", head: true })
            .eq("status", "pending"),
        ])
      : [null, null, null, null];
  const totalSent = lead.sent + (memberSent?.count ?? 0) + (seriesSent?.count ?? 0);
  const pct = (n: number) =>
    lead.sent ? ` (${Math.round((n / lead.sent) * 100)}%)` : "";

  // Each blast's own numbers.
  const per = new Map<
    string,
    { sent: number; opened: number; clicked: number; bounced: number }
  >();
  for (const r of sends) {
    const m = per.get(r.campaign_id) ?? { sent: 0, opened: 0, clicked: 0, bounced: 0 };
    if (r.status === "sent") m.sent++;
    if (r.opened_at) m.opened++;
    if (r.clicked_at) m.clicked++;
    if (r.bounced_at) m.bounced++;
    per.set(r.campaign_id, m);
  }
  const STATUSES = ["all", "draft", "sending", "sent", "cancelled"] as const;
  const status = STATUSES.includes(sp.status as (typeof STATUSES)[number])
    ? (sp.status as string)
    : "all";
  const q = (sp.q ?? "").trim().toLowerCase();
  const shown = campaigns.filter(
    (c) =>
      (status === "all" || c.status === status) &&
      (!q || `${c.name} ${c.subject}`.toLowerCase().includes(q)),
  );
  const rate = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "—");
  const tone = (st: string) =>
    st === "sent" ? "ok" : st === "sending" ? "warn" : st === "draft" ? "mute" : "bad";
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://app.chardikalafitness.com";
  const keys = Object.keys(EMAIL_LABELS) as EmailKey[];
  return (
    <>
      <H1
        right={
          <Link
            href="/admin/emails/new"
            className="inline-flex min-h-10 items-center rounded-button bg-brand px-4 text-xs font-bold text-on-brand"
          >
            + Create email
          </Link>
        }
      >
        Emails
      </H1>
      <EmailTabs on={tab} />
      {tab === "overview" ? (
        <>
          <nav className="flex gap-2" aria-label="Time range">
            {[
              ["1", "Today"],
              ["7", "Last 7 days"],
              ["30", "Last 30 days"],
            ].map(([k, label]) => (
              <Link
                key={k}
                href={`/admin/emails?range=${k}`}
                aria-current={String(days) === k ? "true" : undefined}
                className={`min-h-9 rounded-full border-2 px-3 py-1.5 text-xs font-bold ${String(days) === k ? "border-brand bg-brand text-on-brand" : "border-line text-brand"}`}
              >
                {label}
              </Link>
            ))}
          </nav>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Tile value={totalSent} label="Emails sent (blasts + series)" />
            <Tile value={lead.delivered} label={`Delivered${pct(lead.delivered)}`} />
            <Tile value={lead.opened} label={`Opened${pct(lead.opened)}`} />
            <Tile value={lead.clicked} label={`Clicked the button${pct(lead.clicked)}`} />
            <Tile value={lead.bounced} label={`Bounced${pct(lead.bounced)}`} />
            <Tile value={lead.spam} label="Marked as spam" />
            <Tile value={unsubs?.count ?? 0} label="Unsubscribed" />
            <Tile value={waiting?.count ?? 0} label="Waiting to send (blasts)" />
          </div>
          <p className="text-xs text-muted">
            Blasts to leads: {lead.sent} · Series emails: {seriesSent?.count ?? 0} ·
            Blasts to app members: {memberSent?.count ?? 0}. Delivered, opened, clicked
            and bounced are tracked on lead blasts. &quot;Opened&quot; is a rough guide.
          </p>
          <Panel title="Sending now">
            {campaigns.filter((c) => c.status === "sending").length ? (
              <ul className="divide-y divide-line">
                {campaigns
                  .filter((c) => c.status === "sending")
                  .map((c) => (
                    <li
                      key={c.id}
                      className="flex items-center justify-between gap-2 py-2"
                    >
                      <Link
                        href={`/admin/emails/${c.id}`}
                        className="font-bold text-brand underline"
                      >
                        {c.name}
                      </Link>
                      <span className="text-xs">
                        {c.sent} of {c.total} sent
                      </span>
                    </li>
                  ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">Nothing sending right now.</p>
            )}
          </Panel>
        </>
      ) : null}
      {tab === "blasts" ? (
        <Panel>
          <form className="mb-3 flex flex-wrap gap-2" action="/admin/emails">
            <input type="hidden" name="tab" value="blasts" />
            <input
              name="q"
              defaultValue={sp.q ?? ""}
              placeholder="Search name or subject"
              className="min-h-10 flex-1 rounded-xl border-2 border-line px-3 text-sm"
            />
            <select
              name="status"
              defaultValue={status}
              className="min-h-10 rounded-xl border-2 border-line px-3 text-sm"
            >
              {STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st === "all" ? "Every status" : st[0].toUpperCase() + st.slice(1)}
                </option>
              ))}
            </select>
            <ABtn>Filter</ABtn>
          </form>
          {shown.length === 0 ? (
            <p className="text-sm text-muted">No emails match. Press + Create email.</p>
          ) : (
            <Table
              head={[
                "Email",
                "Status",
                "To",
                "Sent",
                "Opened",
                "Clicked",
                "Bounced",
                "Created",
              ]}
            >
              {shown.map((c) => {
                const m = per.get(c.id);
                const leads = c.audience?.kind === "leads";
                return (
                  <tr key={c.id}>
                    <td className={td}>
                      <Link
                        href={`/admin/emails/${c.id}`}
                        className="font-bold text-brand underline"
                      >
                        {c.name}
                      </Link>
                      <div className="text-xs text-muted">{c.subject}</div>
                    </td>
                    <td className={td}>
                      <Status tone={tone(c.status)}>{c.status}</Status>
                    </td>
                    <td className={td}>{leads ? "Leads" : "App members"}</td>
                    <td className={td}>
                      {c.status === "draft" ? "—" : `${c.sent} / ${c.total}`}
                    </td>
                    <td className={td}>{leads && m ? rate(m.opened, m.sent) : "—"}</td>
                    <td className={td}>{leads && m ? rate(m.clicked, m.sent) : "—"}</td>
                    <td className={td}>{leads && m ? m.bounced : "—"}</td>
                    <td className={td}>
                      {new Date(c.created_at).toLocaleDateString("en-CA", {
                        month: "short",
                        day: "numeric",
                        timeZone: BOOKING_TZ,
                      })}
                    </td>
                  </tr>
                );
              })}
            </Table>
          )}
        </Panel>
      ) : null}
      {auto && sp.sent ? (
        <Flash>Test email sent to {sp.sent}. Check your inbox (and spam).</Flash>
      ) : null}
      {auto && sp.error ? (
        <Flash bad>
          The test email did not send. Check that RESEND_API_KEY is set in Vercel and
          redeployed.
        </Flash>
      ) : null}
      {emailConfigured() ? null : (
        <Flash bad>
          Sending is not connected yet: add RESEND_API_KEY in Vercel and redeploy. You can
          still preview every email below.
        </Flash>
      )}
      {auto ? (
        <p className="text-sm text-muted">
          These go out automatically. Reminder and nudge emails follow each member&apos;s
          choices in Profile and include a one-click turn-off link. Billing and support
          emails always send. No email ever contains health details.
        </p>
      ) : null}
      {(auto ? keys : []).map((k) => {
        const e = renderEmail(
          k,
          { name: "Priya" },
          {
            siteUrl: site,
            unsubscribeUrl: ALWAYS_SENT.includes(k)
              ? undefined
              : `${site}/unsubscribe-sample`,
          },
        );
        return (
          <Panel key={k} title={EMAIL_LABELS[k]}>
            <p className="text-xs text-muted">
              Subject: <b className="text-brand">{e.subject}</b> ·{" "}
              {ALWAYS_SENT.includes(k)
                ? "Always sent"
                : "Follows the member's email choices"}
            </p>
            <iframe
              title={`Preview: ${EMAIL_LABELS[k]}`}
              srcDoc={e.html}
              sandbox=""
              className="mt-2 h-[430px] w-full rounded-xl border border-line bg-white"
            />
            <form action={sendTestEmail} className="mt-2">
              <input type="hidden" name="key" value={k} />
              <ABtn variant="ghost">Send a test to me</ABtn>
            </form>
          </Panel>
        );
      })}
    </>
  );
}
