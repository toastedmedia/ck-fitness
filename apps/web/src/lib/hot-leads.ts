import "server-only";
import {
  CALL_OUTCOMES,
  CHECKOUT_OFFERS,
  HOT_LEADS_PER_DAY,
  HOT_WINDOW_DAYS,
  asksAboutPrice,
  checkoutOffer,
  dayKey,
  nameCase,
  personName,
  rankHotLeads,
  resolveMembership,
  zonedTime,
  type HotCandidate,
  type HotLead,
  type HotSignal,
  type MembershipRow,
} from "@ck/core";
import { readAll } from "@/lib/leads";
import type { createAdminSupabase } from "@/lib/supabase/admin";

type Db = ReturnType<typeof createAdminSupabase>;
type Result = PromiseLike<{ data: unknown; error: { message: string } | null }>;
const TZ = "America/Vancouver";
/** Written to the audit log when someone on the list was contacted; it counts today's 5. */
export const HOT_CONTACT_ACTION = "hot_lead.contact";
const REACHED_KINDS = ["call", "whatsapp", "email", "meeting"];
const NOT_REACHED = CALL_OUTCOMES.filter(([k]) => k === "no_answer").map(([, l]) => l);

/** Rows for a list of ids, 100 ids at a time (long addresses are refused). */
async function byIds<T>(ids: string[], q: (part: string[]) => Result): Promise<T[]> {
  const parts: string[][] = [];
  for (let i = 0; i < ids.length; i += 100) parts.push(ids.slice(i, i + 100));
  const res = await Promise.all(parts.map((p) => q(p)));
  return res.flatMap((r) => {
    if (r.error) throw new Error(r.error.message);
    return (r.data ?? []) as T[];
  });
}

type Contact = {
  id: string;
  user_id: string | null;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  stage: string;
};
type Profile = {
  user_id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
};

/**
 * The people Chanveer should contact today: at most 5 a day, the closest to buying first, from what
 * they did in the last 14 days. Members, clients, lost leads, staff, test accounts and anyone with
 * a consultation already booked are left out. Read-only.
 */
export async function loadHotLeads(
  db: Db,
  now = new Date(),
): Promise<{ people: HotLead[]; done: number }> {
  const since = new Date(now.getTime() - HOT_WINDOW_DAYS * 86_400_000).toISOString();
  const startOfToday = zonedTime(dayKey(now, TZ), "00:00", TZ).toISOString();
  const all = <T>(
    q: (a: number, b: number) => PromiseLike<{ data: unknown; error: unknown }>,
  ) => readAll<T>(q).then((r) => r.rows);

  const [
    events,
    support,
    asked,
    chats,
    workouts,
    lessons,
    books,
    clicks,
    staff,
    doneLog,
  ] = await Promise.all([
    all<{
      user_id: string | null;
      event_name: string;
      properties: { contact_id?: string | null; offer?: string } | null;
      created_at: string;
    }>((a, b) =>
      db
        .from("analytics_events")
        .select("user_id,event_name,properties,created_at")
        .in("event_name", [
          "checkout_opened",
          "checkout_started",
          "checkout_paid",
          "paywall_viewed",
        ])
        .gte("created_at", since)
        .order("created_at")
        .order("id")
        .range(a, b),
    ),
    all<{ user_id: string; category: string; message: string; created_at: string }>(
      (a, b) =>
        db
          .from("support_requests")
          .select("user_id,category,message,created_at")
          .gte("created_at", since)
          .order("id")
          .range(a, b),
    ),
    all<{ user_id: string; created_at: string }>((a, b) =>
      db
        .from("coach_messages")
        .select("user_id,created_at")
        .eq("role", "user")
        .eq("topic", "access")
        .gte("created_at", since)
        .order("id")
        .range(a, b),
    ),
    all<{
      body: string;
      created_at: string;
      whatsapp_threads: { contact_id: string | null; user_id: string | null } | null;
    }>((a, b) =>
      db
        .from("whatsapp_messages")
        .select("body,created_at,whatsapp_threads(contact_id,user_id)")
        .eq("direction", "in")
        .gte("created_at", since)
        .order("id")
        .range(a, b),
    ),
    all<{ user_id: string; completed_at: string }>((a, b) =>
      db
        .from("scheduled_actions")
        .select("user_id,completed_at")
        .eq("action_type", "workout")
        .eq("status", "completed")
        .gte("completed_at", since)
        .order("id")
        .range(a, b),
    ),
    all<{ user_id: string; completed_at: string }>((a, b) =>
      db
        .from("lesson_progress")
        .select("user_id,completed_at")
        .gte("completed_at", since)
        .order("user_id")
        .order("lesson_id")
        .range(a, b),
    ),
    all<{ contact_id: string | null; starts_at: string; status: string }>((a, b) =>
      db
        .from("bookings")
        .select("contact_id,starts_at,status")
        .in("status", ["booked", "completed", "no_show"])
        .gte("starts_at", since)
        .order("id")
        .range(a, b),
    ),
    all<{ contact_id: string; clicked_at: string }>((a, b) =>
      db
        .from("crm_campaign_sends")
        .select("contact_id,clicked_at")
        .gte("clicked_at", since)
        .order("campaign_id")
        .order("contact_id")
        .range(a, b),
    ),
    db.from("staff_roles").select("user_id").eq("active", true),
    db
      .from("admin_audit_log")
      .select("target")
      .eq("action", HOT_CONTACT_ACTION)
      .gte("created_at", startOfToday),
  ]);
  // Without these two the list could show staff, or ask for the same person twice.
  if (staff.error || doneLog.error)
    throw new Error((staff.error ?? doneLog.error)!.message);

  // Every signal, by account or by lead; the two are joined below.
  const raw: { user?: string | null; contact?: string | null; s: HotSignal }[] = [];
  const paid: { user: string | null; contact: string | null; at: string }[] = [];
  for (const e of events) {
    const contact = e.properties?.contact_id ?? null;
    if (e.event_name === "checkout_paid")
      paid.push({ user: e.user_id, contact, at: e.created_at });
    else
      raw.push({
        user: e.user_id,
        contact,
        s:
          e.event_name === "paywall_viewed"
            ? { kind: "looked", at: e.created_at }
            : {
                kind: "checkout",
                at: e.created_at,
                what: CHECKOUT_OFFERS[checkoutOffer(e.properties?.offer)].label,
              },
      });
  }
  for (const r of support)
    if (["billing", "coaching"].includes(r.category) || asksAboutPrice(r.message))
      raw.push({ user: r.user_id, s: { kind: "asked", at: r.created_at } });
  for (const r of asked)
    raw.push({ user: r.user_id, s: { kind: "asked", at: r.created_at } });
  for (const r of chats)
    if (r.whatsapp_threads && asksAboutPrice(r.body))
      raw.push({
        user: r.whatsapp_threads.user_id,
        contact: r.whatsapp_threads.contact_id,
        s: { kind: "asked", at: r.created_at },
      });
  const trained = new Map<string, { days: Set<string>; last: string }>();
  for (const w of [...workouts, ...lessons]) {
    const t = trained.get(w.user_id) ?? { days: new Set<string>(), last: "" };
    t.days.add(dayKey(new Date(w.completed_at), TZ));
    if (w.completed_at > t.last) t.last = w.completed_at;
    trained.set(w.user_id, t);
  }
  for (const [user, t] of trained)
    raw.push({ user, s: { kind: "trained", at: t.last, days: t.days.size } });
  const nowIso = now.toISOString();
  const upcoming = new Set<string>();
  for (const b of books) {
    if (!b.contact_id) continue;
    if (b.status === "booked") {
      if (new Date(b.starts_at) >= now) upcoming.add(b.contact_id);
    } else if (new Date(b.starts_at) <= now)
      raw.push({
        contact: b.contact_id,
        s: {
          kind: b.status === "completed" ? "consult_done" : "no_show",
          at: b.starts_at,
        },
      });
  }
  for (const c of clicks)
    raw.push({ contact: c.contact_id, s: { kind: "clicked", at: c.clicked_at } });

  // Who these people are.
  const userIds = new Set(raw.map((r) => r.user).filter((x): x is string => !!x));
  const contactIds = [
    ...new Set(raw.map((r) => r.contact).filter((x): x is string => !!x)),
  ];
  const cols = "id,user_id,first_name,last_name,email,phone,stage";
  const contacts = new Map<string, Contact>();
  for (const c of (
    await Promise.all([
      byIds<Contact>(contactIds, (p) => db.from("crm_contacts").select(cols).in("id", p)),
      byIds<Contact>([...userIds], (p) =>
        db.from("crm_contacts").select(cols).in("user_id", p),
      ),
    ])
  ).flat())
    contacts.set(c.id, c);
  const contactOfUser = new Map<string, Contact>();
  for (const c of contacts.values())
    if (c.user_id) {
      contactOfUser.set(c.user_id, c);
      userIds.add(c.user_id);
    }
  const users = [...userIds];
  const [profiles, memberships, calls, acts] = await Promise.all([
    byIds<Profile>(users, (p) =>
      db
        .from("profiles")
        .select("user_id,first_name,last_name,email,phone")
        .in("user_id", p),
    ),
    byIds<MembershipRow & { user_id: string }>(users, (p) =>
      db
        .from("memberships")
        .select("user_id,entitlement,status,period_end,cancel_at_period_end")
        .in("user_id", p),
    ),
    byIds<{ user_id: string; outcome: string; created_at: string }>(users, (p) =>
      db
        .from("member_calls")
        .select("user_id,outcome,created_at")
        .in("user_id", p)
        .gte("created_at", since),
    ),
    byIds<{ contact_id: string; body: string; created_at: string }>(
      [...contacts.keys()],
      (p) =>
        db
          .from("crm_activities")
          .select("contact_id,body,created_at")
          .in("contact_id", p)
          .in("kind", REACHED_KINDS)
          .not("created_by", "is", null)
          .gte("created_at", since),
    ),
  ]);
  const profileOf = new Map(profiles.map((p) => [p.user_id, p]));
  const members = new Set(
    memberships
      .filter((m) => resolveMembership(m, now).entitlement !== "free")
      .map((m) => m.user_id),
  );
  const staffIds = new Set(
    ((staff.data ?? []) as { user_id: string }[]).map((s) => s.user_id),
  );

  // One entry per person, whether the signal came from the account or the lead.
  const people = new Map<string, HotCandidate>();
  const keyOf = (user?: string | null, contact?: string | null) => {
    const u = user ?? (contact ? contacts.get(contact)?.user_id : null);
    return u ? `member:${u}` : contact ? `lead:${contact}` : null;
  };
  for (const r of raw) {
    const key = keyOf(r.user, r.contact);
    if (!key) continue;
    let p = people.get(key);
    if (!p) {
      const userId = key.startsWith("member:") ? key.slice(7) : null;
      const c = userId ? contactOfUser.get(userId) : contacts.get(r.contact!);
      const prof = userId ? profileOf.get(userId) : undefined;
      const email = prof?.email ?? c?.email ?? null;
      if (
        (!c && !prof) || // deleted since
        (userId && (staffIds.has(userId) || members.has(userId))) ||
        (c && (["client", "lost"].includes(c.stage) || upcoming.has(c.id))) ||
        // Apple's and Meta's review accounts and our own test accounts.
        /^(appreview@|ck\.e2e|[^@]+\+metareview@)/i.test(email ?? "")
      )
        continue;
      const who = prof?.first_name ? prof : c;
      p = {
        key,
        name: personName(who) || email || "No name",
        first: nameCase(who?.first_name),
        phone: c?.phone || prof?.phone || null,
        email,
        contactId: c?.id ?? null,
        userId,
        signals: [],
        lastContact: null,
      };
      people.set(key, p);
    }
    // Paid after opening checkout: not unfinished any more.
    if (
      r.s.kind === "checkout" &&
      paid.some((x) => keyOf(x.user, x.contact) === key && x.at >= r.s.at)
    )
      continue;
    p.signals.push(r.s);
  }
  const contacted = (key: string | null, at: string, reached: boolean) => {
    const p = key ? people.get(key) : undefined;
    if (p && at <= nowIso && (!p.lastContact || at >= p.lastContact.at))
      p.lastContact = { at, reached };
  };
  for (const c of calls)
    contacted(keyOf(c.user_id), c.created_at, c.outcome !== "no_answer");
  for (const a of acts)
    contacted(
      keyOf(null, a.contact_id),
      a.created_at,
      !NOT_REACHED.some((l) => a.body.startsWith(l)),
    );

  const targets = new Set(
    ((doneLog.data ?? []) as { target: string }[]).map((x) => x.target),
  );
  const today = new Set(targets);
  for (const p of people.values())
    if (p.lastContact && p.lastContact.at >= startOfToday) today.add(p.key);
  return {
    people: rankHotLeads(
      [...people.values()],
      now,
      HOT_LEADS_PER_DAY - targets.size,
      today,
    ),
    done: targets.size,
  };
}
