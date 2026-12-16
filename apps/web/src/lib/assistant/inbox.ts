import "server-only";
import { randomUUID } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import * as z from "zod/v4";
import {
  leadNeedsDraft,
  notesBlock,
  pruneInbox,
  readInbox,
  toE164,
  type InboxItem,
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
Email body format: blank line between paragraphs, sign off "Coach Chanveer and the CK team". For WhatsApp: 2-4 short lines, no sign-off block, no links except the consult link. For app replies: 2-5 sentences, no sign-off.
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
    const client = new Anthropic({ maxRetries: 0, timeout: 20_000 });
    const res = await client.beta.messages.create({
      model: assistantModel(),
      max_tokens: 1200,
      system: `${RULES}\n\n${notes}`,
      messages: [
        {
          role: "user",
          content: `Channel: ${channel === "app" ? "app reply" : channel}\n\n${facts}`,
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
