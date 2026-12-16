import "server-only";
import { randomUUID } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import * as z from "zod/v4";
import {
  addStyleExample,
  dayKey,
  followupsDue,
  leadNeedsDraft,
  leadNeedsFollowUp,
  notesBlock,
  pruneInbox,
  pushSalesProblem,
  readFollowups,
  readInbox,
  recentlyHandled,
  styleBlock,
  toE164,
  type InboxItem,
  type StyleExample,
} from "@ck/core";
import { notifyUser } from "@/lib/events";
import type { createAdminSupabase } from "@/lib/supabase/admin";
import { loadNotes } from "./notes";

type Db = ReturnType<typeof createAdminSupabase>;
// Same model as the chat (not imported from agent.ts, which would import this file back).
const assistantModel = () => process.env.ANTHROPIC_ASSISTANT_MODEL || "claude-sonnet-5-5";
const INBOX = "assistant_inbox";
const CURSOR = "assistant_inbox_cursor";
export const AUTODRAFT = "assistant_autodraft";
/** At most this many drafts per 5-minute run (keeps the Claude bill and the run time small). */
const PER_RUN = 2;

async function get(db: Db, key: string): Promise<unknown> {
  const { data } = await db
    .from("app_settings")
    .select("value")
    .eq("key", key)
    .maybeSingle();
  return (data as { value: unknown } | null)?.value ?? null;
}
async function put(db: Db, key: string, value: unknown) {
  const { error } = await db
    .from("app_settings")
    .upsert({ key, value }, { onConflict: "key" });
  if (error) throw new Error(error.message);
}

const STYLE = "assistant_style";
export async function loadStyle(db: Db): Promise<StyleExample[]> {
  const v = await get(db, STYLE);
  return Array.isArray(v) ? (v as StyleExample[]) : [];
}
/** Remembers how an owner changed a draft (only real changes), so later drafts sound like them. */
export async function learnFromEdit(db: Db, kind: string, before: string, after: string) {
  const next = addStyleExample(await loadStyle(db), {
    kind,
    before,
    after,
    at: new Date().toISOString(),
  });
  await put(db, STYLE, next);
}

export async function loadInbox(db: Db): Promise<InboxItem[]> {
  return pruneInbox(readInbox(await get(db, INBOX)));
}
export async function saveInbox(db: Db, list: InboxItem[]) {
  await put(db, INBOX, pruneInbox(list));
}
export async function autoDraftOn(db: Db): Promise<boolean> {
  const v = (await get(db, AUTODRAFT)) as { on?: boolean } | null;
  return v?.on !== false;
}
export async function setAutoDraft(db: Db, on: boolean) {
  await put(db, AUTODRAFT, { on });
}

const Draft = z.object({ subject: z.string(), body: z.string() });

const RULES = `You write replies for CK Fitness (Chardikala Fitness & Performance), a women's strength and fitness studio in Surrey, BC, run by Coach Chanveer and Kv. There is also a free app (Chardikala Fitness on the App Store, or app.chardikalafitness.com).
Write as the CK team in a warm, simple, encouraging voice, like a real coach texting: short paragraphs, no hype, no shaming, no emojis except at most one. Use her first name. Answer what she actually asked or wants.
For a new enquiry: thank her, respond to her goal in one or two sentences, and invite her to book a free 15-minute consultation with Coach Chanveer at https://chardikalafitness.com/consult (or reply / WhatsApp 672-962-2219). Do not quote prices unless her message asks about price; if it does, say Coach Chanveer will go through options on the free call.
For a help request from an app member: answer it directly if you can from the facts given (the app has trainings, My Week, weekly check-in, progress, meal plans for members, Ask Coach, and Profile settings); otherwise say the team is looking into it and will follow up. Never promise things you do not know, never give medical advice (suggest a doctor or physio for pain or pregnancy questions), and never mention prices, buying or membership offers in an app reply.
For a follow-up to a lead who went quiet after our reply: one short, friendly nudge, no pressure, offer the free consultation again, make it easy to say "not now".
After a consultation: thank her for the call, recap her goal in one line, and give the next step Coach Chanveer suggested if it is in the notes, otherwise invite her to reply with any questions.
For a quiet app member (no workouts for a week or more): a short, kind check-in as her coach, no guilt, suggest one small step (a short workout today, or tell us what got in the way). 1-3 sentences, no prices or membership offers.
Email body format: blank line between paragraphs, sign off "Coach Chanveer and the CK team". For WhatsApp: 2-4 short lines, no sign-off block, no links except the consult link. For app replies and coach messages: 2-5 sentences, no sign-off.
"subject": a short email subject (empty for WhatsApp and app replies).
Follow the owner notes below when they apply.`;

async function writeDraft(
  db: Db,
  channel: InboxItem["channel"],
  facts: string,
): Promise<{ subject: string; body: string } | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  try {
    const notes = notesBlock(await loadNotes(db).catch(() => []));
    const style = styleBlock(await loadStyle(db).catch(() => []));
    const client = new Anthropic({ maxRetries: 0, timeout: 20_000 });
    const res = await client.beta.messages.create({
      model: assistantModel(),
      max_tokens: 1200,
      system: `${RULES}\n\n${notes}${style ? `\n\n${style}` : ""}`,
      messages: [
        {
          role: "user",
          content: `Channel: ${channel === "app" ? "app reply" : channel === "coach" ? "coach message in the app" : channel}\n\n${facts}`,
        },
      ],
      output_config: { effort: "low", format: betaZodOutputFormat(Draft) },
    });
    if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens") return null;
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const d = Draft.safeParse(JSON.parse(text));
    if (!d.success || !d.data.body.trim()) return null;
    return {
      subject: d.data.subject.trim().slice(0, 150),
      body: d.data.body.trim().slice(0, 4000),
    };
  } catch (e) {
    console.error(
      "assistant draft",
      e instanceof Anthropic.APIError ? e.status : (e as Error).name,
    );
    return null;
  }
}

/** Owners and admins: the bell and a push to their phone. */
async function tellOwners(db: Db, title: string, body: string) {
  const { data } = await db
    .from("staff_roles")
    .select("user_id")
    .eq("active", true)
    .in("role", ["owner", "admin"]);
  const ids = [...new Set(((data ?? []) as { user_id: string }[]).map((r) => r.user_id))];
  for (const id of ids)
    await notifyUser(id, { kind: "assistant", title, body, link: "/admin?assistant=1" });
}

type Lead = {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  source: string;
  stage: string;
  goal: string | null;
  created_by: string | null;
  external_id: string | null;
  created_at: string;
};
type Help = {
  id: string;
  user_id: string;
  category: string;
  message: string;
  created_at: string;
};

/**
 * Every 5 minutes (campaigns cron): new enquiries and help requests since the last run get a reply
 * drafted and waiting in "Ready for you"; owners get one notification per draft. Nothing is sent.
 */
export async function runAutoDrafts(db: Db, now = new Date()): Promise<number> {
  if (!process.env.ANTHROPIC_API_KEY || !(await autoDraftOn(db))) return 0;
  const cursor = ((await get(db, CURSOR)) ?? {}) as { leads?: string; help?: string };
  if (!cursor.leads || !cursor.help) {
    // First run: start from now, so the old backlog is not drafted all at once.
    await put(db, CURSOR, { leads: now.toISOString(), help: now.toISOString() });
    return 0;
  }
  const [{ data: leads }, { data: help }] = await Promise.all([
    db
      .from("crm_contacts")
      .select(
        "id,first_name,last_name,email,phone,source,stage,goal,created_by,external_id,created_at",
      )
      .gt("created_at", cursor.leads)
      .order("created_at")
      .limit(PER_RUN),
    db
      .from("support_requests")
      .select("id,user_id,category,message,created_at")
      .gt("created_at", cursor.help)
      .eq("status", "open")
      .order("created_at")
      .limit(PER_RUN),
  ]);
  const inbox = await loadInbox(db);
  const added: InboxItem[] = [];
  const next = { ...cursor };

  for (const l of (leads ?? []) as Lead[]) {
    // Over the cap: stop here, so the rest are picked up by the next run.
    if (added.length >= PER_RUN) break;
    next.leads = l.created_at;
    if (!leadNeedsDraft(l)) continue;
    if (inbox.some((i) => i.source === "lead" && i.ref === l.id)) continue;
    const name = [l.first_name, l.last_name].filter(Boolean).join(" ") || "(no name)";
    const channel = l.email ? "email" : "whatsapp";
    const phone = toE164(l.phone);
    if (channel === "whatsapp" && !phone) continue;
    const d = await writeDraft(
      db,
      channel,
      `New enquiry from ${name} (came from: ${l.source}).\nHer goal or message: ${l.goal || "(none given)"}`,
    );
    if (!d) continue;
    added.push({
      id: randomUUID().slice(0, 8),
      source: "lead",
      ref: l.id,
      title: `New enquiry: ${name} (${l.source})`,
      context: (l.goal || "No message, just her details.").slice(0, 300),
      channel,
      ...(channel === "email" ? { to: "lead" as const } : { phone: phone! }),
      target: l.id,
      subject:
        channel === "email"
          ? d.subject || "Thanks for reaching out to CK Fitness"
          : undefined,
      body: d.body,
      state: "pending",
      created_at: now.toISOString(),
    });
  }

  for (const h of (help ?? []) as Help[]) {
    if (added.length >= PER_RUN) break;
    next.help = h.created_at;
    if (inbox.some((i) => i.source === "help" && i.request_ids?.includes(h.id))) continue;
    const { data: p } = await db
      .from("profiles")
      .select("first_name,last_name")
      .eq("user_id", h.user_id)
      .maybeSingle();
    const prof = p as { first_name: string | null; last_name: string | null } | null;
    const name =
      [prof?.first_name, prof?.last_name].filter(Boolean).join(" ") || "A member";
    // The same words on the same topic sent again (still open) share one reply.
    const { data: same } = await db
      .from("support_requests")
      .select("id")
      .eq("user_id", h.user_id)
      .eq("category", h.category)
      .eq("message", h.message)
      .eq("status", "open");
    const d = await writeDraft(
      db,
      "app",
      `Help request from app member ${prof?.first_name || "(no name)"}.\nTopic: ${h.category}\nHer message: ${h.message.slice(0, 1500)}`,
    );
    if (!d) continue;
    added.push({
      id: randomUUID().slice(0, 8),
      source: "help",
      ref: h.id,
      title: `Help request: ${name} (${h.category})`,
      context: h.message.slice(0, 300),
      channel: "app",
      target: h.user_id,
      request_ids: [
        ...new Set([h.id, ...((same ?? []) as { id: string }[]).map((x) => x.id)]),
      ].slice(0, 50),
      body: d.body,
      state: "pending",
      created_at: now.toISOString(),
    });
  }

  await put(db, CURSOR, next);
  if (!added.length) return 0;
  await saveInbox(db, [...added, ...inbox]);
  for (const a of added)
    await tellOwners(
      db,
      `Reply ready: ${a.title}`,
      "Open the Assistant to send, change or dismiss it.",
    );
  return added.length;
}

// ---------------------------------------------------------------- follow-ups (stage 5)

const FOLLOW = "assistant_followups";
const TZ = "America/Vancouver";

type Contact = {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  stage: string;
  goal: string | null;
  source: string;
  last_activity_at: string;
  unsubscribed_at: string | null;
};

/** Email when we may, WhatsApp when she left only a phone (or unsubscribed from email). */
function leadChannel(
  c: Contact,
): { channel: "email" } | { channel: "whatsapp"; phone: string } | null {
  if (c.email && !c.unsubscribed_at) return { channel: "email" };
  const phone = toE164(c.phone);
  return phone ? { channel: "whatsapp", phone } : null;
}

const CONTACT_COLS =
  "id,first_name,last_name,email,phone,stage,goal,source,last_activity_at,unsubscribed_at";

/**
 * Every 5 minutes from 10 AM Vancouver (campaigns cron), up to 6 a day, 2 per run: drafts
 * follow-ups the owners would otherwise have to remember. Consultations that just happened, leads
 * who went quiet after our reply, and members who stopped training. Nothing is sent.
 */
export async function runFollowUps(db: Db, now = new Date()): Promise<number> {
  if (!process.env.ANTHROPIC_API_KEY || !(await autoDraftOn(db))) return 0;
  const today = dayKey(now, TZ);
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: TZ,
      hour: "numeric",
      hourCycle: "h23",
    }).format(now),
  );
  const state = readFollowups(await get(db, FOLLOW), today);
  if (!followupsDue(state, hour)) return 0;
  const room = Math.min(2, 6 - state.count);
  const inbox = await loadInbox(db);
  const pendingRefs = new Set(
    inbox.filter((i) => i.state === "pending").map((i) => i.ref),
  );
  const added: InboxItem[] = [];
  const mark = (key: string) => {
    state.handled[key] = today;
  };
  const tried = (key: string, days: number) =>
    recentlyHandled(state, key, today, days) || pendingRefs.has(key.split(":")[1]);

  // 1. Consultations that took place in the last 2 days: a thank-you with the next step.
  const { data: calls } = await db
    .from("bookings")
    .select("id,contact_id,first_name,goal,starts_at")
    .eq("status", "completed")
    .gte("starts_at", new Date(now.getTime() - 2 * 86_400_000).toISOString())
    .lte("starts_at", now.toISOString())
    .order("starts_at")
    .limit(10);
  for (const b of (calls ?? []) as {
    id: string;
    contact_id: string | null;
    first_name: string;
    goal: string;
    starts_at: string;
  }[]) {
    if (added.length >= room) break;
    if (!b.contact_id || tried(`consult:${b.contact_id}`, 30)) continue;
    const { data } = await db
      .from("crm_contacts")
      .select(CONTACT_COLS)
      .eq("id", b.contact_id)
      .maybeSingle();
    const c = data as Contact | null;
    mark(`consult:${b.contact_id}`);
    if (!c || c.stage === "client" || c.stage === "lost") continue;
    const ch = leadChannel(c);
    if (!ch) continue;
    const { data: notes } = await db
      .from("crm_activities")
      .select("body")
      .eq("contact_id", c.id)
      .order("created_at", { ascending: false })
      .limit(4);
    const name = [c.first_name, c.last_name].filter(Boolean).join(" ") || "(no name)";
    const d = await writeDraft(
      db,
      ch.channel,
      `After a free consultation with ${c.first_name || "her"} (today or yesterday).\nHer goal: ${b.goal || c.goal || "(not given)"}\nLatest notes on her lead: ${((notes ?? []) as { body: string }[]).map((n) => n.body.slice(0, 300)).join(" | ") || "(none)"}`,
    );
    if (!d) continue;
    added.push(
      leadItem(
        "consult",
        c,
        name,
        ch,
        d,
        `After her consultation. Goal: ${b.goal || c.goal || "not given"}`,
        now,
      ),
    );
  }

  // 2. Leads we answered who went quiet for 3 to 21 days: one gentle nudge each.
  if (added.length < room) {
    const { data: quietLeads } = await db
      .from("crm_contacts")
      .select(CONTACT_COLS)
      .eq("stage", "contacted")
      .lte("last_activity_at", new Date(now.getTime() - 3 * 86_400_000).toISOString())
      .gte("last_activity_at", new Date(now.getTime() - 21 * 86_400_000).toISOString())
      .order("last_activity_at")
      .limit(20);
    for (const c of (quietLeads ?? []) as Contact[]) {
      if (added.length >= room) break;
      if (!leadNeedsFollowUp(c, now) || tried(`followup:${c.id}`, 60)) continue;
      const ch = leadChannel(c);
      mark(`followup:${c.id}`);
      if (!ch) continue;
      const name = [c.first_name, c.last_name].filter(Boolean).join(" ") || "(no name)";
      const days = Math.round(
        (now.getTime() - new Date(c.last_activity_at).getTime()) / 86_400_000,
      );
      const d = await writeDraft(
        db,
        ch.channel,
        `Follow-up to ${c.first_name || "a lead"} (came from ${c.source}). We replied ${days} days ago and have not heard back.\nHer goal or message: ${c.goal || "(none given)"}`,
      );
      if (!d) continue;
      added.push(
        leadItem(
          "followup",
          c,
          name,
          ch,
          d,
          `No reply for ${days} days. Goal: ${c.goal || "not given"}`,
          now,
        ),
      );
    }
  }

  // 3. Members who stopped training (7+ days quiet): a kind coach check-in, members first.
  if (added.length < room) {
    const [{ data: risk }, { data: staff }] = await Promise.all([
      db
        .from("risk_states")
        .select("user_id,last_activity_at")
        .eq("state", "at_risk_7d")
        .order("detected_at", { ascending: false })
        .limit(30),
      db.from("staff_roles").select("user_id").eq("active", true),
    ]);
    const staffIds = new Set(
      ((staff ?? []) as { user_id: string }[]).map((r) => r.user_id),
    );
    for (const r of (risk ?? []) as {
      user_id: string;
      last_activity_at: string | null;
    }[]) {
      if (added.length >= room) break;
      if (staffIds.has(r.user_id) || tried(`quiet:${r.user_id}`, 30)) continue;
      const { data } = await db
        .from("profiles")
        .select("first_name,last_name,email,onboarding_complete")
        .eq("user_id", r.user_id)
        .maybeSingle();
      const p = data as {
        first_name: string | null;
        last_name: string | null;
        email: string | null;
        onboarding_complete: boolean;
      } | null;
      mark(`quiet:${r.user_id}`);
      if (!p?.onboarding_complete || p.email === "appreview@chardikalafitness.com")
        continue;
      const { data: reasons } = await db
        .from("scheduled_actions")
        .select("barrier")
        .eq("user_id", r.user_id)
        .not("barrier", "is", null)
        .order("scheduled_for", { ascending: false })
        .limit(1);
      const reason = (reasons as { barrier: string }[] | null)?.[0]?.barrier?.replace(
        /_/g,
        " ",
      );
      const d = await writeDraft(
        db,
        "coach",
        `Check-in for app member ${p.first_name || "(no name)"}: no workouts for 7+ days.${reason ? ` The last reason she gave for missing a workout: ${reason}.` : ""}`,
      );
      if (!d || pushSalesProblem(d.body)) continue;
      const name = [p.first_name, p.last_name].filter(Boolean).join(" ") || "A member";
      added.push({
        id: randomUUID().slice(0, 8),
        source: "quiet",
        ref: r.user_id,
        title: `Check in: ${name} has not trained for a week`,
        context: reason ? `Last reason she gave: ${reason}` : "No workouts for 7+ days.",
        channel: "coach",
        target: r.user_id,
        body: d.body.slice(0, 500),
        state: "pending",
        created_at: now.toISOString(),
      });
    }
  }

  state.count += added.length;
  await put(db, FOLLOW, state);
  if (!added.length) return 0;
  await saveInbox(db, [...added, ...(await loadInbox(db))]);
  for (const a of added)
    await tellOwners(
      db,
      `Follow-up ready: ${a.title}`,
      "Open the Assistant to send, change or dismiss it.",
    );
  return added.length;
}

function leadItem(
  source: "consult" | "followup",
  c: Contact,
  name: string,
  ch: { channel: "email" } | { channel: "whatsapp"; phone: string },
  d: { subject: string; body: string },
  context: string,
  now: Date,
): InboxItem {
  return {
    id: randomUUID().slice(0, 8),
    source,
    ref: c.id,
    title:
      source === "consult" ? `After the consultation: ${name}` : `Follow up: ${name}`,
    context: context.slice(0, 300),
    channel: ch.channel,
    ...(ch.channel === "email" ? { to: "lead" as const } : { phone: ch.phone }),
    target: c.id,
    subject:
      ch.channel === "email"
        ? d.subject ||
          (source === "consult" ? "Great talking with you" : "Just checking in")
        : undefined,
    body: d.body,
    state: "pending",
    created_at: now.toISOString(),
  };
}
