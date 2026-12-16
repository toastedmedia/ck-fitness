import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import {
  WA_GRAPH_VERSION,
  cleanWaText,
  inQuietHours,
  parseWaWebhook,
  samePhoneDigits,
  waDisplay,
  waStatusRank,
  waWindowOpen,
  type WaEvents,
} from "@ck/core";
import { notifyUser } from "@/lib/events";
import { loadAssistantSettings, ownersAndAdmins } from "@/lib/assistant/settings";
import { logActivity, readAll, upsertContact } from "@/lib/leads";
import { openSecret } from "@/lib/secret-box";
import { createAdminSupabase } from "@/lib/supabase/admin";

type Db = ReturnType<typeof createAdminSupabase>;

export type WaSettingsRow = {
  enabled: boolean;
  phone_number_id: string | null;
  waba_id: string | null;
  display_number: string | null;
  token_enc: string | null;
  token_hint: string | null;
  app_secret_enc: string | null;
  verify_token: string;
  meta_app_id: string | null;
  signup_config_id: string | null;
  coexistence: boolean;
  connected_at: string | null;
  last_webhook_at: string | null;
  last_error: string | null;
  updated_at: string | null;
};

export type WaThread = {
  id: string;
  wa_id: string;
  name: string | null;
  contact_id: string | null;
  user_id: string | null;
  status: "open" | "done";
  unread: number;
  last_message_at: string;
  last_inbound_at: string | null;
  last_preview: string | null;
};

export type WaMessage = {
  id: string;
  thread_id: string;
  wa_message_id: string | null;
  direction: "in" | "out";
  source: "customer" | "admin" | "phone" | "template";
  kind: string;
  body: string;
  media_id: string | null;
  status: string;
  error: string | null;
  sent_by: string | null;
  created_at: string;
};

const GRAPH = `https://graph.facebook.com/${WA_GRAPH_VERSION}`;

/** The saved connection, or `missing` when SQL 0054 has not been run yet. Server only. */
export async function loadWaSettings(
  db: Db = createAdminSupabase(),
): Promise<{ row: WaSettingsRow | null; missing: boolean }> {
  const { data, error } = await db
    .from("whatsapp_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();
  if (error) return { row: null, missing: true };
  return { row: (data as WaSettingsRow | null) ?? null, missing: false };
}

type Ready = { token: string; phoneNumberId: string; wabaId: string | null };

/** The keys needed to send, or why WhatsApp cannot send yet. */
export function waReady(row: WaSettingsRow | null): Ready | { problem: string } {
  if (!row?.phone_number_id) return { problem: "WhatsApp is not connected yet." };
  const token = openSecret(row.token_enc);
  if (!token)
    return {
      problem: row.token_enc
        ? "The saved access key cannot be read any more. Paste it again in the connection settings."
        : "Add the access key in the connection settings.",
    };
  return { token, phoneNumberId: row.phone_number_id, wabaId: row.waba_id };
}

/** Meta signs every webhook with the App secret; anything unsigned or wrongly signed is ignored. */
export function waSignatureOk(raw: string, header: string | null, secret: string | null) {
  if (!secret || !header?.startsWith("sha256=")) return false;
  const want = createHmac("sha256", secret).update(raw, "utf8").digest();
  const got = Buffer.from(header.slice(7), "hex");
  return got.length === want.length && timingSafeEqual(got, want);
}

/** One call to Meta's Graph API. Never throws. */
export async function graph<T = Record<string, unknown>>(
  path: string,
  token: string,
  init: { method?: string; body?: unknown; query?: Record<string, string> } = {},
): Promise<{ ok: true; data: T } | { ok: false; error: string; status: number }> {
  const url = new URL(`${GRAPH}/${path.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(init.query ?? {})) url.searchParams.set(k, v);
  try {
    const res = await fetch(url, {
      method: init.method ?? (init.body ? "POST" : "GET"),
      headers: {
        authorization: `Bearer ${token}`,
        ...(init.body ? { "content-type": "application/json" } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as T & {
      error?: { message?: string; error_user_msg?: string; code?: number };
    };
    if (res.ok) return { ok: true, data: json };
    const e = json.error;
    const msg =
      res.status === 401 || e?.code === 190
        ? "Meta refused the access key (expired or wrong). Make a new one and paste it in the settings."
        : (e?.error_user_msg ?? e?.message ?? `Meta answered ${res.status}.`);
    return { ok: false, error: msg.slice(0, 300), status: res.status };
  } catch (err) {
    return {
      ok: false,
      error:
        (err as Error).name === "TimeoutError"
          ? "Meta did not answer in time."
          : "Could not reach Meta.",
      status: 0,
    };
  }
}

/** Finds the lead with this phone number (any format), or creates one from the WhatsApp chat. */
async function contactFor(
  db: Db,
  waId: string,
  name: string | null,
): Promise<{ id: string; user_id: string | null } | null> {
  const { rows } = await readAll<{
    id: string;
    phone: string | null;
    user_id: string | null;
  }>((from, to) =>
    db
      .from("crm_contacts")
      .select("id,phone,user_id")
      .not("phone", "is", null)
      .range(from, to),
  );
  const hit = rows.find((r) => samePhoneDigits(r.phone, waId));
  if (hit) return { id: hit.id, user_id: hit.user_id };
  const [first, ...rest] = (name ?? "").trim().split(/\s+/);
  const made = await upsertContact(db, {
    email: null,
    first_name: first || "",
    last_name: rest.join(" "),
    phone: waDisplay(waId),
    source: "whatsapp",
  });
  return made ? { id: made.id, user_id: null } : null;
}

/** The conversation for this number, created (and linked to a lead) the first time. */
async function threadFor(
  db: Db,
  waId: string,
  name: string | null,
  createLead: boolean,
): Promise<WaThread | null> {
  const { data } = await db
    .from("whatsapp_threads")
    .select("*")
    .eq("wa_id", waId)
    .maybeSingle();
  if (data) {
    const t = data as WaThread;
    if (name && !t.name)
      await db.from("whatsapp_threads").update({ name }).eq("id", t.id);
    if (!t.contact_id && createLead) {
      const c = await contactFor(db, waId, name ?? t.name);
      if (c) {
        await db
          .from("whatsapp_threads")
          .update({ contact_id: c.id, user_id: c.user_id })
          .eq("id", t.id);
        return { ...t, contact_id: c.id, user_id: c.user_id };
      }
    }
    return t;
  }
  const c = createLead ? await contactFor(db, waId, name) : null;
  const { data: made, error } = await db
    .from("whatsapp_threads")
    .insert({ wa_id: waId, name, contact_id: c?.id ?? null, user_id: c?.user_id ?? null })
    .select("*")
    .single();
  if (error) {
    // Made a moment ago by another delivery.
    const { data: again } = await db
      .from("whatsapp_threads")
      .select("*")
      .eq("wa_id", waId)
      .maybeSingle();
    return (again as WaThread | null) ?? null;
  }
  return made as WaThread;
}

const VANCOUVER_HOUR = () =>
  Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Vancouver",
      hour: "numeric",
      hourCycle: "h23",
    }).format(new Date()),
  );

/** Phone alert to owners/admins for a new WhatsApp message (follows Assistant alert settings; quiet hours: none). */
async function alertTeam(db: Db, t: WaThread, preview: string) {
  const s = await loadAssistantSettings(db);
  if (s.alerts === "off" || inQuietHours(VANCOUVER_HOUR(), s.quiet_start, s.quiet_end))
    return;
  const people = await ownersAndAdmins(db);
  const to = people
    .map((p) => p.id)
    .filter((id) => !s.alert_to.length || s.alert_to.includes(id));
  for (const id of to)
    await notifyUser(id, {
      kind: "whatsapp",
      title: `WhatsApp from ${t.name || waDisplay(t.wa_id)}`,
      body: preview.slice(0, 140),
      link: `/admin/whatsapp?t=${t.id}`,
    });
}

/** Saves what one webhook delivery from Meta contains. Never throws. */
export async function handleWaEvents(
  db: Db,
  ev: WaEvents,
): Promise<{ inbound: number; echoes: number; statuses: number }> {
  let inbound = 0;
  let echoes = 0;
  for (const m of ev.inbound) {
    try {
      const t = await threadFor(db, m.waId, m.name, true);
      if (!t) continue;
      const { data: ins } = await db
        .from("whatsapp_messages")
        .upsert(
          {
            thread_id: t.id,
            wa_message_id: m.id,
            direction: "in",
            source: "customer",
            kind: m.kind,
            body: m.body.slice(0, 4096),
            media_id: m.mediaId,
            status: "received",
            created_at: m.at,
          },
          { onConflict: "wa_message_id", ignoreDuplicates: true },
        )
        .select("id");
      if (!ins?.length) continue; // Meta sent it again.
      inbound++;
      // Alert at most once per 30 minutes per chat, so a burst of messages is one alert.
      const quietBefore =
        !t.last_inbound_at ||
        Date.parse(m.at) - Date.parse(t.last_inbound_at) > 30 * 60_000;
      await db
        .from("whatsapp_threads")
        .update({
          unread: t.unread + 1,
          status: "open",
          last_inbound_at: m.at,
          last_message_at: m.at,
          last_preview: m.body.slice(0, 140),
          ...(m.name && !t.name ? { name: m.name } : {}),
        })
        .eq("id", t.id);
      t.last_inbound_at = m.at;
      t.unread += 1;
      if (t.contact_id)
        await logActivity(db, t.contact_id, "whatsapp", `WhatsApp from her: ${m.body}`);
      if (quietBefore) await alertTeam(db, t, m.body);
    } catch (e) {
      console.error("whatsapp inbound", (e as Error).message);
    }
  }
  for (const m of ev.echoes) {
    try {
      const t = await threadFor(db, m.to, null, true);
      if (!t) continue;
      const { data: ins } = await db
        .from("whatsapp_messages")
        .upsert(
          {
            thread_id: t.id,
            wa_message_id: m.id,
            direction: "out",
            source: "phone",
            kind: m.kind,
            body: m.body.slice(0, 4096),
            status: "sent",
            created_at: m.at,
          },
          { onConflict: "wa_message_id", ignoreDuplicates: true },
        )
        .select("id");
      if (!ins?.length) continue;
      echoes++;
      // Answered from the phone: the chat is read.
      await db
        .from("whatsapp_threads")
        .update({
          unread: 0,
          last_message_at: m.at,
          last_preview: `You: ${m.body}`.slice(0, 140),
        })
        .eq("id", t.id);
    } catch (e) {
      console.error("whatsapp echo", (e as Error).message);
    }
  }
  for (const s of ev.statuses) {
    const { data } = await db
      .from("whatsapp_messages")
      .select("id,status")
      .eq("wa_message_id", s.id)
      .maybeSingle();
    if (!data || waStatusRank(s.status) <= waStatusRank(data.status as string)) continue;
    await db
      .from("whatsapp_messages")
      .update({ status: s.status, error: s.error })
      .eq("id", data.id as string);
  }
  return { inbound, echoes, statuses: ev.statuses.length };
}

/** Reads and saves a raw webhook body (already signature-checked). */
export async function handleWaWebhook(db: Db, payload: unknown) {
  const ev = parseWaWebhook(payload);
  const r = await handleWaEvents(db, ev);
  await db
    .from("whatsapp_settings")
    .update({ last_webhook_at: new Date().toISOString() })
    .eq("id", 1);
  return r;
}

async function recordOut(
  db: Db,
  t: WaThread,
  fields: { source: "admin" | "template"; kind: string; body: string; by: string },
  send: () => Promise<
    { ok: true; data: { messages?: { id?: string }[] } } | { ok: false; error: string }
  >,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: row, error } = await db
    .from("whatsapp_messages")
    .insert({
      thread_id: t.id,
      direction: "out",
      source: fields.source,
      kind: fields.kind,
      body: fields.body.slice(0, 4096),
      status: "sending",
      sent_by: fields.by,
    })
    .select("id")
    .single();
  if (error || !row)
    return { ok: false, error: "Could not save the message. Please try again." };
  const r = await send();
  const now = new Date().toISOString();
  if (!r.ok) {
    await db
      .from("whatsapp_messages")
      .update({ status: "failed", error: r.error })
      .eq("id", row.id as string);
    return { ok: false, error: r.error };
  }
  await db
    .from("whatsapp_messages")
    .update({ status: "sent", wa_message_id: r.data.messages?.[0]?.id ?? null })
    .eq("id", row.id as string);
  await db
    .from("whatsapp_threads")
    .update({
      unread: 0,
      last_message_at: now,
      last_preview: `You: ${fields.body}`.slice(0, 140),
    })
    .eq("id", t.id);
  if (t.contact_id)
    await logActivity(
      db,
      t.contact_id,
      "whatsapp",
      `WhatsApp to her: ${fields.body}`,
      fields.by,
    );
  return { ok: true };
}

async function loadThread(db: Db, threadId: string): Promise<WaThread | null> {
  const { data } = await db
    .from("whatsapp_threads")
    .select("*")
    .eq("id", threadId)
    .maybeSingle();
  return (data as WaThread | null) ?? null;
}

/** Sends a free-form reply (only inside the 24-hour window Meta allows). */
export async function sendWaText(db: Db, threadId: string, text: string, by: string) {
  const body = cleanWaText(text);
  if (!body) return { ok: false as const, error: "Write a message first." };
  const { row } = await loadWaSettings(db);
  if (!row?.enabled)
    return {
      ok: false as const,
      error: "WhatsApp is switched off in the connection settings.",
    };
  const ready = waReady(row);
  if ("problem" in ready) return { ok: false as const, error: ready.problem };
  const t = await loadThread(db, threadId);
  if (!t) return { ok: false as const, error: "That chat no longer exists." };
  if (!waWindowOpen(t.last_inbound_at))
    return {
      ok: false as const,
      error:
        "Her last message was more than 24 hours ago, so WhatsApp only allows an approved template. Choose one below.",
    };
  return recordOut(db, t, { source: "admin", kind: "text", body, by }, () =>
    graph<{ messages?: { id?: string }[] }>(
      `${ready.phoneNumberId}/messages`,
      ready.token,
      {
        body: {
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: t.wa_id,
          type: "text",
          text: { body, preview_url: true },
        },
      },
    ),
  );
}

export type WaTemplate = {
  name: string;
  language: string;
  status: string;
  category: string;
  body: string;
  params: number;
};

/** The message templates on the WhatsApp account (approved ones can start a chat or re-open one). */
export async function listWaTemplates(
  db: Db,
): Promise<{ ok: true; list: WaTemplate[] } | { ok: false; error: string }> {
  const { row } = await loadWaSettings(db);
  const ready = waReady(row);
  if ("problem" in ready) return { ok: false, error: ready.problem };
  if (!ready.wabaId)
    return { ok: false, error: "Add the WhatsApp Business Account ID to see templates." };
  const r = await graph<{
    data?: {
      name: string;
      language: string;
      status: string;
      category: string;
      components?: { type: string; text?: string }[];
    }[];
  }>(`${ready.wabaId}/message_templates`, ready.token, {
    query: { fields: "name,language,status,category,components", limit: "100" },
  });
  if (!r.ok) return r;
  return {
    ok: true,
    list: (r.data.data ?? []).map((t) => {
      const body = t.components?.find((c) => c.type === "BODY")?.text ?? "";
      return {
        name: t.name,
        language: t.language,
        status: t.status,
        category: t.category,
        body,
        params: new Set(body.match(/\{\{\d+\}\}/g) ?? []).size,
      };
    }),
  };
}

/** Sends an approved template (allowed any time; Meta charges for it). */
export async function sendWaTemplate(
  db: Db,
  threadId: string,
  tpl: { name: string; language: string; body: string },
  params: string[],
  by: string,
) {
  const { row } = await loadWaSettings(db);
  if (!row?.enabled)
    return {
      ok: false as const,
      error: "WhatsApp is switched off in the connection settings.",
    };
  const ready = waReady(row);
  if ("problem" in ready) return { ok: false as const, error: ready.problem };
  const t = await loadThread(db, threadId);
  if (!t) return { ok: false as const, error: "That chat no longer exists." };
  const shown = tpl.body.replace(/\{\{(\d+)\}\}/g, (_, n) => params[Number(n) - 1] ?? "");
  return recordOut(
    db,
    t,
    { source: "template", kind: "template", body: shown || tpl.name, by },
    () =>
      graph<{ messages?: { id?: string }[] }>(
        `${ready.phoneNumberId}/messages`,
        ready.token,
        {
          body: {
            messaging_product: "whatsapp",
            to: t.wa_id,
            type: "template",
            template: {
              name: tpl.name,
              language: { code: tpl.language },
              ...(params.length
                ? {
                    components: [
                      {
                        type: "body",
                        parameters: params.map((p) => ({
                          type: "text",
                          text: p.slice(0, 1000),
                        })),
                      },
                    ],
                  }
                : {}),
            },
          },
        },
      ),
  );
}

/** Starts (or finds) a chat with a number, for messaging a lead first with a template. */
export async function threadForNumber(db: Db, waId: string, name: string | null) {
  return threadFor(db, waId, name, true);
}

/** Tells Meta to send this app the WhatsApp account's webhooks (needed once after connecting). */
export async function subscribeWaApp(db: Db) {
  const { row } = await loadWaSettings(db);
  const ready = waReady(row);
  if ("problem" in ready) return { ok: false as const, error: ready.problem };
  if (!ready.wabaId)
    return { ok: false as const, error: "Add the WhatsApp Business Account ID first." };
  const r = await graph(`${ready.wabaId}/subscribed_apps`, ready.token, {
    method: "POST",
  });
  return r.ok ? { ok: true as const } : { ok: false as const, error: r.error };
}

/** Checks the access key and number with Meta, and returns how Meta shows the number. */
export async function checkWaConnection(db: Db) {
  const { row } = await loadWaSettings(db);
  const ready = waReady(row);
  if ("problem" in ready) return { ok: false as const, error: ready.problem };
  const r = await graph<{
    display_phone_number?: string;
    verified_name?: string;
    quality_rating?: string;
  }>(ready.phoneNumberId, ready.token, {
    query: { fields: "display_phone_number,verified_name,quality_rating" },
  });
  if (!r.ok) return { ok: false as const, error: r.error };
  return { ok: true as const, ...r.data };
}

/**
 * The connection from Meta's "Connect WhatsApp" pop-up (Embedded Signup): swaps the one-time code
 * for an access key for this business, subscribes the app to its webhooks, and, for a number that
 * stays on the WhatsApp Business app (coexistence), asks Meta to share the phone's contacts and
 * recent chats. Needs the Meta app ID and App secret saved first.
 */
export async function finishEmbeddedSignup(
  db: Db,
  input: { code: string; phoneNumberId: string; wabaId: string; coexistence: boolean },
  by: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { row } = await loadWaSettings(db);
  const secret = openSecret(row?.app_secret_enc);
  if (!row?.meta_app_id || !secret)
    return { ok: false, error: "Save the Meta app ID and App secret first." };
  const url = new URL(`${GRAPH}/oauth/access_token`);
  url.searchParams.set("client_id", row.meta_app_id);
  url.searchParams.set("client_secret", secret);
  url.searchParams.set("code", input.code);
  let token: string | null = null;
  try {
    const res = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    const json = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      error?: { message?: string };
    };
    if (!res.ok || !json.access_token)
      return {
        ok: false,
        error: json.error?.message ?? "Meta did not give an access key.",
      };
    token = json.access_token;
  } catch {
    return { ok: false, error: "Could not reach Meta." };
  }
  const { sealSecret } = await import("@/lib/secret-box");
  await db
    .from("whatsapp_settings")
    .update({
      phone_number_id: input.phoneNumberId,
      waba_id: input.wabaId,
      token_enc: sealSecret(token),
      token_hint: token.slice(-4),
      coexistence: input.coexistence,
      connected_at: new Date().toISOString(),
      last_error: null,
      updated_at: new Date().toISOString(),
      updated_by: by,
    })
    .eq("id", 1);
  const sub = await graph(`${input.wabaId}/subscribed_apps`, token, { method: "POST" });
  const problems: string[] = [];
  if (!sub.ok) problems.push(`Webhooks: ${sub.error}`);
  if (input.coexistence)
    for (const sync of ["smb_app_state_sync", "history"]) {
      const r = await graph(`${input.phoneNumberId}/smb_app_data`, token, {
        body: { messaging_product: "whatsapp", sync_type: sync },
      });
      if (!r.ok)
        problems.push(`${sync === "history" ? "Chat history" : "Contacts"}: ${r.error}`);
    }
  if (problems.length) {
    await db
      .from("whatsapp_settings")
      .update({ last_error: problems.join(" ").slice(0, 500) })
      .eq("id", 1);
    return { ok: false, error: `Connected, but: ${problems.join(" ")}` };
  }
  return { ok: true };
}

/** A photo, voice note or file someone sent, fetched from Meta for staff to view. */
export async function fetchWaMedia(
  db: Db,
  mediaId: string,
): Promise<{ type: string; bytes: ArrayBuffer } | null> {
  if (!/^\d{5,30}$/.test(mediaId)) return null;
  const { row } = await loadWaSettings(db);
  const ready = waReady(row);
  if ("problem" in ready) return null;
  const meta = await graph<{ url?: string; mime_type?: string }>(mediaId, ready.token);
  if (!meta.ok || !meta.data.url) return null;
  try {
    const res = await fetch(meta.data.url, {
      headers: { authorization: `Bearer ${ready.token}` },
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    return {
      type:
        meta.data.mime_type ??
        res.headers.get("content-type") ??
        "application/octet-stream",
      bytes: await res.arrayBuffer(),
    };
  } catch {
    return null;
  }
}
