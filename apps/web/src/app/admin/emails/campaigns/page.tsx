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
  const [all, sends, { data: resendRows }] = await Promise.all([
    campaignList(db),
    leadSends(db),
    db
      .from("admin_audit_log")
      .select("created_at,actor_id,details")
      .eq("action", "emails.resend_confirmations")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  const resends = (resendRows ?? []) as {
    created_at: string;
    actor_id: string | null;
    details: { sent?: number; failed?: number } | null;
  }[];
  const actorIds = [
    ...new Set(resends.map((r) => r.actor_id).filter(Boolean)),
  ] as string[];
  const { data: actorRows } = actorIds.length
    ? await db
        .from("profiles")
        .select("user_id,first_name,last_name")
        .in("user_id", actorIds)
    : { data: [] };
  const actorName = new Map(
    (
      (actorRows ?? []) as {
        user_id: string;
        first_name: string | null;
        last_name: string | null;
      }[]
    ).map((a) => [
      a.user_id,
      [a.first_name, a.last_name].filter(Boolean).join(" ") || "Staff",
    ]),
  );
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
              className="min-h-10 rounded-[10px] border border-[#c9ccda] px-3 text-sm"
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
      {resends.length ? (
        <Panel>
          <h2 className="font-display text-lg text-brand">Confirmation emails resent</h2>
          <p className="mb-3 text-sm text-muted">
            Sent with &ldquo;Resend the confirmation email&rdquo; to people who signed up
            but never confirmed their email. These are sign-up emails from the login
            service, not campaigns, so they have no opens or clicks. A person confirmed
            when they leave the &ldquo;never confirmed&rdquo; count in Create campaign.
          </p>
          <Table head={["When", "Who pressed it", "Sent", "Could not send"]}>
            {resends.map((r) => (
              <tr key={r.created_at}>
                <td className={td}>{day(r.created_at)}</td>
                <td className={td}>
                  {r.actor_id ? (actorName.get(r.actor_id) ?? "Staff") : "Staff"}
                </td>
                <td className={`${td} tabular-nums`}>{r.details?.sent ?? 0}</td>
                <td className={`${td} tabular-nums`}>{r.details?.failed ?? 0}</td>
              </tr>
            ))}
          </Table>
        </Panel>
      ) : null}
    </>
  );
}
