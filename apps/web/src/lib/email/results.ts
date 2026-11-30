import "server-only";
import { resolveMembership, type EmailResult, type MembershipRow } from "@ck/core";
import { readAll } from "@/lib/leads";
import type { createAdminSupabase } from "@/lib/supabase/admin";

type Db = ReturnType<typeof createAdminSupabase>;

export interface PersonResult extends EmailResult {
  contactId: string;
  name: string;
  email: string;
  sentAt: string | null;
  note: string;
}

interface SendRow {
  contact_id: string;
  status: EmailResult["status"];
  error: string | null;
  sent_at: string | null;
  delivered_at: string | null;
  bounced_at: string | null;
  complained_at: string | null;
  opened_at: string | null;
  clicked_at: string | null;
}

const chunks = <T>(list: T[], size = 300) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
    list.slice(i * size, (i + 1) * size),
  );

/** What happened to each person on a leads email, up to joining the app and becoming a member. */
export async function campaignResults(
  db: Db,
  campaignId: string,
): Promise<PersonResult[]> {
  const { rows: sends } = await readAll<SendRow>((x, y) =>
    db
      .from("crm_campaign_sends")
      .select(
        "contact_id,status,error,sent_at,delivered_at,bounced_at,complained_at,opened_at,clicked_at",
      )
      .eq("campaign_id", campaignId)
      .order("contact_id")
      .range(x, y),
  );
  type Contact = {
    id: string;
    first_name: string;
    last_name: string;
    email: string | null;
    user_id: string | null;
  };
  const contacts = new Map<string, Contact>();
  for (const part of chunks(sends.map((s) => s.contact_id))) {
    const { data } = await db
      .from("crm_contacts")
      .select("id,first_name,last_name,email,user_id")
      .in("id", part);
    for (const c of (data ?? []) as Contact[]) contacts.set(c.id, c);
  }
  const { rows: profiles } = await readAll<{ user_id: string; email: string | null }>(
    (x, y) => db.from("profiles").select("user_id,email").order("user_id").range(x, y),
  );
  const byEmail = new Map(
    profiles.filter((p) => p.email).map((p) => [p.email!.toLowerCase(), p.user_id]),
  );
  const userOf = (c?: Contact) =>
    c?.user_id ?? byEmail.get((c?.email ?? "").toLowerCase()) ?? null;
  const users = [...new Set([...contacts.values()].map(userOf))].filter(
    Boolean,
  ) as string[];
  const app = new Set<string>();
  const push = new Set<string>();
  const member = new Map<string, "paid" | "given">();
  for (const part of chunks(users)) {
    const [seen, tokens, memberships] = await Promise.all([
      db.from("native_app_seen").select("user_id").in("user_id", part),
      db.from("native_push_tokens").select("user_id").in("user_id", part),
      db
        .from("memberships")
        .select("user_id,provider,entitlement,status,period_end,cancel_at_period_end")
        .in("user_id", part),
    ]);
    for (const r of (seen.data ?? []) as { user_id: string }[]) app.add(r.user_id);
    for (const r of (tokens.data ?? []) as { user_id: string }[]) {
      push.add(r.user_id);
      app.add(r.user_id);
    }
    for (const r of (memberships.data ?? []) as (MembershipRow & {
      user_id: string;
      provider: string;
    })[])
      if (resolveMembership(r).entitlement !== "free")
        member.set(r.user_id, r.provider === "manual" ? "given" : "paid");
  }
  return sends
    .map((s) => {
      const c = contacts.get(s.contact_id);
      const user = userOf(c);
      return {
        contactId: s.contact_id,
        name: `${c?.first_name ?? ""} ${c?.last_name ?? ""}`.trim() || "(no name)",
        email: c?.email ?? "",
        status: s.status,
        sentAt: s.sent_at,
        note: s.status === "sent" ? "" : (s.error ?? ""),
        delivered: Boolean(s.delivered_at),
        bounced: Boolean(s.bounced_at),
        complained: Boolean(s.complained_at),
        opened: Boolean(s.opened_at),
        clicked: Boolean(s.clicked_at),
        joined: Boolean(user),
        app: user ? app.has(user) : false,
        push: user ? push.has(user) : false,
        member: user ? (member.get(user) ?? null) : null,
      };
    })
    .sort((a, b) => (b.sentAt ?? "").localeCompare(a.sentAt ?? ""));
}
