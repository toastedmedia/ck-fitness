import type { Metadata } from "next";
import Link from "next/link";
import { EmailHeader } from "@/components/admin/EmailTabs";
import { Panel, Status, Table, chipCls, td } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import {
  STATE_TONE,
  campaignList,
  campaignState,
  leadSends,
  perCampaign,
} from "@/lib/email/stats";

export const metadata: Metadata = { title: "Campaigns" };

const FILTERS = [
  ["all", "All"],
  ["draft", "Drafts"],
  ["scheduled", "Scheduled"],
  ["sending", "Sending"],
  ["sent", "Sent"],
  ["stopped", "Stopped"],
] as const;

/** Every one-off email: drafts, scheduled, sending and sent, with their results. */
export default async function Campaigns({
  searchParams,
}: {
  searchParams: Promise<{ f?: string; q?: string }>;
}) {
  const sp = await searchParams;
  const { db } = await requireStaff(OPS);
  const [all, sends] = await Promise.all([campaignList(db), leadSends(db)]);
  const per = perCampaign(sends);
  const f = FILTERS.some(([k]) => k === sp.f) ? sp.f! : "all";
  const q = (sp.q ?? "").trim().toLowerCase();
  const stateOf = (c: (typeof all)[number]) => {
    const k = campaignState(c).key;
    return k === "paused" ? "sending" : k;
  };
  const rows = all.filter(
    (c) =>
      (f === "all" || stateOf(c) === f) &&
      (!q || `${c.name} ${c.subject}`.toLowerCase().includes(q)),
  );
  const rate = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "–");
  const day = (iso: string | null | undefined) =>
    iso
      ? new Date(iso).toLocaleString("en-CA", {
          timeZone: "America/Vancouver",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        })
      : "";
  return (
    <>
      <EmailHeader on="campaigns" />
      <Panel>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {FILTERS.map(([k, label]) => (
            <Link
              key={k}
              href={`/admin/emails/campaigns?f=${k}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
              aria-current={f === k ? "page" : undefined}
              className={chipCls(f === k)}
            >
              {label}
              <span className="opacity-60">
                {k === "all" ? all.length : all.filter((c) => stateOf(c) === k).length}
              </span>
            </Link>
          ))}
          <form className="ml-auto" action="/admin/emails/campaigns">
            <input type="hidden" name="f" value={f} />
            <input
              name="q"
              defaultValue={sp.q ?? ""}
              placeholder="Search campaigns"
              aria-label="Search campaigns"
              className="min-h-10 rounded-xl border border-[#dfe3ec] px-3 text-sm"
            />
          </form>
        </div>
        <Table
          head={["Campaign", "Status", "Who", "People", "Opened", "Clicked", "Bounced"]}
        >
          {rows.map((c) => {
            const st = campaignState(c);
            const m = per.get(c.id);
            const leads = c.audience?.kind === "leads";
            return (
              <tr key={c.id}>
                <td className={td}>
                  <Link
                    href={
                      c.status === "draft"
                        ? `/admin/emails/${c.id}/edit`
                        : `/admin/emails/${c.id}`
                    }
                    className="font-bold text-brand hover:underline"
                  >
                    {c.name}
                  </Link>
                  <div className="text-xs text-muted">
                    {st.key === "scheduled"
                      ? `Goes out ${day(c.scheduled_for)}`
                      : st.key === "draft"
                        ? `Draft · created ${day(c.created_at)}`
                        : st.key === "sent"
                          ? `Sent ${day(c.sent_at ?? c.created_at)}`
                          : c.subject}
                  </div>
                </td>
                <td className={td}>
                  <Status tone={STATE_TONE[st.key]}>{st.label}</Status>
                </td>
                <td className={`${td} text-xs text-muted`}>
                  {leads ? "Leads" : "App members"}
                  {c.audience?.follow_up ? " · then an automation" : ""}
                </td>
                <td className={`${td} tabular-nums`}>
                  {c.status === "draft"
                    ? "–"
                    : `${c.sent.toLocaleString("en-CA")} / ${c.total.toLocaleString("en-CA")}`}
                </td>
                <td className={`${td} tabular-nums`}>
                  {leads && m ? rate(m.opened, m.sent) : "–"}
                </td>
                <td className={`${td} tabular-nums`}>
                  {leads && m ? rate(m.clicked, m.sent) : "–"}
                </td>
                <td className={`${td} tabular-nums`}>{leads && m ? m.bounced : "–"}</td>
              </tr>
            );
          })}
        </Table>
        {rows.length === 0 ? (
          <p className="py-3 text-sm text-muted">
            No campaigns here. Press Create campaign.
          </p>
        ) : null}
        <p className="mt-3 text-xs text-muted">
          A campaign is one email to a group, sent now, at a set time or a few each day.
          To send a series of emails over days, use{" "}
          <Link href="/admin/emails/series" className="font-bold text-brand underline">
            Automations
          </Link>
          . Opens and clicks are tracked on emails to leads.
        </p>
      </Panel>
    </>
  );
}
