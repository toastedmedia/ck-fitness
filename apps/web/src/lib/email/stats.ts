import "server-only";
import { bucketCounts, countBetween, dashWindow, pct, type DashRange } from "@ck/core";
import { readAll } from "@/lib/leads";
import type { createAdminSupabase } from "@/lib/supabase/admin";

type Db = ReturnType<typeof createAdminSupabase>;
const TZ = "America/Vancouver";

export type LeadSend = {
  campaign_id: string;
  contact_id: string;
  status: string;
  sent_at: string | null;
  delivered_at: string | null;
  opened_at: string | null;
  clicked_at: string | null;
  bounced_at: string | null;
  complained_at: string | null;
};
export type CampaignListRow = {
  id: string;
  name: string;
  subject: string;
  status: "draft" | "sending" | "sent" | "cancelled";
  total: number;
  sent: number;
  failed: number;
  created_at: string;
  sent_at: string | null;
  paused_at: string | null;
  scheduled_for?: string | null;
  audience: { kind?: string; daily_plan?: number[]; follow_up?: string } | null;
};

/** Every lead email's tracking row (a few thousand at most). */
export async function leadSends(db: Db): Promise<LeadSend[]> {
  const { rows } = await readAll<LeadSend>((x, y) =>
    db
      .from("crm_campaign_sends")
      .select(
        "campaign_id,contact_id,status,sent_at,delivered_at,opened_at,clicked_at,bounced_at,complained_at",
      )
      .order("campaign_id")
      .range(x, y),
  );
  return rows;
}

/** All campaigns, newest first (scheduled_for only once SQL 0051 is in). */
export async function campaignList(db: Db): Promise<CampaignListRow[]> {
  const { data } = await db
    .from("email_campaigns")
    .select("*")
    .order("created_at", { ascending: false });
  return (data ?? []) as CampaignListRow[];
}

/** Badge colour for each campaign state. */
export const STATE_TONE = {
  draft: "mute",
  scheduled: "warn",
  sending: "ok",
  paused: "warn",
  sent: "ok",
  stopped: "bad",
} as const;

/** What the campaign is doing, in words the owners use. */
export function campaignState(c: CampaignListRow): {
  key: "draft" | "scheduled" | "sending" | "paused" | "sent" | "stopped";
  label: string;
} {
  if (c.status === "draft")
    return c.scheduled_for
      ? { key: "scheduled", label: "Scheduled" }
      : { key: "draft", label: "Draft" };
  if (c.status === "sending")
    return c.paused_at
      ? { key: "paused", label: "Paused" }
      : { key: "sending", label: "Sending" };
  if (c.status === "cancelled") return { key: "stopped", label: "Stopped" };
  return { key: "sent", label: "Sent" };
}

/** Per campaign: sent, delivered, opened, clicked, bounced (lead emails are tracked). */
export function perCampaign(sends: LeadSend[]) {
  const per = new Map<
    string,
    { sent: number; delivered: number; opened: number; clicked: number; bounced: number }
  >();
  for (const r of sends) {
    const m = per.get(r.campaign_id) ?? {
      sent: 0,
      delivered: 0,
      opened: 0,
      clicked: 0,
      bounced: 0,
    };
    if (r.status === "sent") m.sent++;
    if (r.delivered_at) m.delivered++;
    if (r.opened_at) m.opened++;
    if (r.clicked_at) m.clicked++;
    if (r.bounced_at) m.bounced++;
    per.set(r.campaign_id, m);
  }
  return per;
}

/** The Email dashboard: totals for the range and the one before, a chart, and inbox health. */
export async function emailDashboard(db: Db, range: DashRange) {
  const w = dashWindow(range, new Date(), TZ);
  const from = w.prevStart.toISOString();
  const [sends, member, series, contacts, profiles] = await Promise.all([
    leadSends(db),
    readAll<{ sent_at: string | null }>((x, y) =>
      db
        .from("email_campaign_sends")
        .select("sent_at")
        .eq("status", "sent")
        .gte("sent_at", from)
        .range(x, y),
    ),
    readAll<{ created_at: string }>((x, y) =>
      db
        .from("crm_activities")
        .select("created_at")
        .like("body", "Email sent (automation%")
        .gte("created_at", from)
        .range(x, y),
    ),
    readAll<{
      id: string;
      user_id: string | null;
      email: string | null;
      unsubscribed_at: string | null;
    }>((x, y) =>
      db.from("crm_contacts").select("id,user_id,email,unsubscribed_at").range(x, y),
    ),
    readAll<{ user_id: string; email: string | null; created_at: string }>((x, y) =>
      db.from("profiles").select("user_id,email,created_at").range(x, y),
    ),
  ]);
  const inNow = (t: string | null) => countBetween([t], w.start, w.end) === 1;
  const inPrev = (t: string | null) => countBetween([t], w.prevStart, w.start) === 1;

  const leadSentNow = sends.filter((s) => s.status === "sent" && inNow(s.sent_at));
  const leadSentPrev = sends.filter((s) => s.status === "sent" && inPrev(s.sent_at));
  const allTimes = [
    ...sends.filter((s) => s.status === "sent").map((s) => s.sent_at),
    ...member.rows.map((m) => m.sent_at),
    ...series.rows.map((s) => s.created_at),
  ];
  const sentNow = countBetween(allTimes, w.start, w.end);
  const sentPrev = countBetween(allTimes, w.prevStart, w.start);

  // Joined the app after an email reached them (their account is newer than the email).
  const contact = new Map(contacts.rows.map((c) => [c.id, c]));
  const createdByEmail = new Map(
    profiles.rows
      .filter((p) => p.email)
      .map((p) => [p.email!.toLowerCase(), p.created_at] as const),
  );
  const createdById = new Map(profiles.rows.map((p) => [p.user_id, p.created_at]));
  const joinedAt = (contactId: string) => {
    const c = contact.get(contactId);
    if (!c) return null;
    return (
      (c.user_id ? createdById.get(c.user_id) : null) ??
      createdByEmail.get((c.email ?? "").toLowerCase()) ??
      null
    );
  };
  const joined = new Set<string>();
  for (const s of sends)
    if (s.sent_at) {
      const j = joinedAt(s.contact_id);
      if (j && j > s.sent_at && inNow(j)) joined.add(s.contact_id);
    }

  const rate = (
    list: LeadSend[],
    k: "delivered_at" | "opened_at" | "clicked_at" | "bounced_at" | "complained_at",
  ) => pct(list.filter((s) => s[k]).length, list.length);
  const unsubNow = contacts.rows.filter((c) => inNow(c.unsubscribed_at)).length;

  return {
    window: w,
    sent: { now: sentNow, before: sentPrev },
    leadSent: leadSentNow.length,
    delivered: rate(leadSentNow, "delivered_at"),
    opened: {
      now: rate(leadSentNow, "opened_at"),
      before: rate(leadSentPrev, "opened_at"),
    },
    clicked: {
      now: rate(leadSentNow, "clicked_at"),
      before: rate(leadSentPrev, "clicked_at"),
    },
    joined: joined.size,
    unsubscribed: unsubNow,
    unsubRate: pct(unsubNow, Math.max(leadSentNow.length, 1)),
    bounced: rate(leadSentNow, "bounced_at"),
    spam: leadSentNow.filter((s) => s.complained_at).length,
    labels: w.buckets.map((b) => b.label),
    series: {
      sent: bucketCounts(allTimes, w.buckets),
      opened: bucketCounts(
        sends.map((s) => s.opened_at),
        w.buckets,
      ),
      clicked: bucketCounts(
        sends.map((s) => s.clicked_at),
        w.buckets,
      ),
    },
    sends,
  };
}
