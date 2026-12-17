"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cleanWaText, isTemplateName, validateWaSettings, waIdOf } from "@ck/core";
import { OPS, audit, requireStaff } from "@/lib/admin";
import { learnFromEdit, writeDraft } from "@/lib/assistant/inbox";
import { sealSecret } from "@/lib/secret-box";
import {
  checkWaConnection,
  deleteWaChats,
  finishEmbeddedSignup,
  finishWaConnection,
  listWaTemplates,
  loadWaSettings,
  sendWaTemplate,
  sendWaText,
  subscribeWaApp,
  threadForNumber,
} from "@/lib/whatsapp";

const CHAT_ROLES = ["owner", "admin", "coach"] as const;
const val = (f: FormData, k: string, max = 600) => String(f.get(k) ?? "").slice(0, max);
const enc = encodeURIComponent;
const setupBack = (q: string) => redirect(`/admin/whatsapp/setup?${q}`);
const chatBack = (t: string, q = "") =>
  redirect(`/admin/whatsapp?t=${enc(t)}${q ? `&${q}` : ""}`);

/** Saves the connection details. Owners and admins only; the key and App secret are stored encrypted. */
export async function saveWaSettings(formData: FormData): Promise<void> {
  const { supabase, user, db } = await requireStaff(OPS);
  const { row, missing } = await loadWaSettings(db);
  if (missing) setupBack("error=" + enc("Run SQL 0054 in Supabase first."));
  const r = validateWaSettings({
    phoneNumberId: val(formData, "phone_number_id", 40),
    wabaId: val(formData, "waba_id", 40),
    displayNumber: val(formData, "display_number", 40),
    token: val(formData, "token", 1000),
    hasSavedToken: Boolean(row?.token_enc),
    appSecret: val(formData, "app_secret", 80),
    hasSavedSecret: Boolean(row?.app_secret_enc),
    metaAppId: val(formData, "meta_app_id", 40),
    configId: val(formData, "signup_config_id", 40),
    enabled: formData.get("enabled") === "on",
  });
  if (!r.ok) return setupBack("error=" + enc(r.error));
  const v = r.value;
  const now = new Date().toISOString();
  const { error } = await db
    .from("whatsapp_settings")
    .update({
      enabled: v.enabled,
      phone_number_id: v.phoneNumberId,
      waba_id: v.wabaId,
      display_number: v.displayNumber,
      meta_app_id: v.metaAppId,
      signup_config_id: v.configId,
      coexistence: formData.get("coexistence") === "on",
      ...(v.token
        ? {
            token_enc: sealSecret(v.token),
            token_hint: v.token.slice(-4),
            connected_at: row?.connected_at ?? now,
          }
        : {}),
      ...(v.appSecret ? { app_secret_enc: sealSecret(v.appSecret) } : {}),
      updated_at: now,
      updated_by: user.id,
    })
    .eq("id", 1);
  if (error) return setupBack("error=" + enc("That did not save. Please try again."));
  // Never the key or secret themselves.
  await audit(supabase, user.id, "whatsapp.settings", "whatsapp_settings", {
    enabled: v.enabled,
    phone_number_id: v.phoneNumberId,
    key_changed: Boolean(v.token),
    secret_changed: Boolean(v.appSecret),
  });
  setupBack("saved=1");
}

/** Asks Meta whether the key and number work. */
export async function checkWa(): Promise<void> {
  const { db } = await requireStaff(OPS);
  const r = await checkWaConnection(db);
  if (!r.ok) {
    await db.from("whatsapp_settings").update({ last_error: r.error }).eq("id", 1);
    return setupBack("error=" + enc(r.error));
  }
  await db.from("whatsapp_settings").update({ last_error: null }).eq("id", 1);
  setupBack(
    "checked=" +
      enc(
        [
          r.verified_name,
          r.display_phone_number,
          r.quality_rating && `quality ${r.quality_rating}`,
        ]
          .filter(Boolean)
          .join(" · ") || "OK",
      ),
  );
}

/** Tells Meta to send this app the account's messages (once, after connecting by hand). */
export async function subscribeWa(): Promise<void> {
  const { supabase, user, db } = await requireStaff(OPS);
  const r = await subscribeWaApp(db);
  await audit(supabase, user.id, "whatsapp.subscribe", "whatsapp_settings", { ok: r.ok });
  if (!r.ok) return setupBack("error=" + enc(r.error));
  setupBack("subscribed=1");
}

/** A new verify word (if the old one was shared by mistake). Meta's webhook settings must be updated after. */
export async function newVerifyWord(): Promise<void> {
  const { supabase, user, db } = await requireStaff(OPS);
  const word = crypto.randomUUID().replace(/-/g, "");
  await db.from("whatsapp_settings").update({ verify_token: word }).eq("id", 1);
  await audit(supabase, user.id, "whatsapp.verify_word", "whatsapp_settings", {});
  setupBack("saved=1");
}

/** Called by the "Connect WhatsApp" pop-up when Meta hands back the one-time code. */
export async function completeSignup(input: {
  code: string;
  /** Missing for a number that stays on the phone app: Meta gives only the account, we look it up. */
  phoneNumberId: string | null;
  wabaId: string;
  coexistence: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  const { supabase, user, db } = await requireStaff(OPS);
  if (
    !/^[\w\-.]{10,2000}$/.test(input.code) ||
    (input.phoneNumberId !== null && !/^\d{5,30}$/.test(input.phoneNumberId)) ||
    !/^\d{5,30}$/.test(input.wabaId)
  )
    return { ok: false, error: "Meta's answer was incomplete. Please try again." };
  const r = await finishEmbeddedSignup(db, input, user.id);
  await audit(supabase, user.id, "whatsapp.connect", "whatsapp_settings", {
    phone_number_id: input.phoneNumberId,
    coexistence: input.coexistence,
    ok: r.ok,
  });
  revalidatePath("/admin/whatsapp/setup");
  return r.ok ? { ok: true } : { ok: false, error: r.error };
}

/** Continues a connection that stopped part way (number, messages, then contacts and old chats). */
export async function finishWa(): Promise<void> {
  const { supabase, user, db } = await requireStaff(OPS);
  const r = await finishWaConnection(db);
  await audit(supabase, user.id, "whatsapp.finish", "whatsapp_settings", { ok: r.ok });
  if (!r.ok) return setupBack("error=" + enc(r.error));
  setupBack("finished=1");
}

/** Deletes a chat for good, for example when the person asks. Owners and admins only. */
export async function deleteChat(formData: FormData): Promise<void> {
  const { supabase, user, db } = await requireStaff(OPS);
  const t = val(formData, "thread", 40);
  if (val(formData, "confirm", 10) !== "DELETE")
    return chatBack(t, "error=" + enc("Type DELETE to delete this chat."));
  const r = await deleteWaChats(db, [t]);
  // Never who it was or what was said.
  await audit(supabase, user.id, "whatsapp.chat_delete", t, { ok: r.ok });
  if (!r.ok) return chatBack(t, "error=" + enc(r.error));
  redirect("/admin/whatsapp?deleted=1");
}

/** Sends a reply typed (or edited) in the inbox. */
export async function replyWa(formData: FormData): Promise<void> {
  const { supabase, user, db } = await requireStaff(CHAT_ROLES);
  const t = val(formData, "thread", 40);
  const text = val(formData, "body", 4096);
  const r = await sendWaText(db, t, text, user.id);
  if (!r.ok) return chatBack(t, "error=" + enc(r.error));
  const draft = val(formData, "draft", 4096);
  if (draft && cleanWaText(draft) !== cleanWaText(text))
    await learnFromEdit(db, "whatsapp", draft, text).catch(() => undefined);
  await audit(supabase, user.id, "whatsapp.reply", t, {
    length: text.length,
    from_draft: Boolean(draft),
  });
  chatBack(t, "sent=1");
}

/** A ready reply written by the assistant from the chat so far (nothing is sent). */
export async function draftWaReply(
  threadId: string,
): Promise<{ ok: boolean; text?: string; error?: string }> {
  const { db } = await requireStaff(CHAT_ROLES);
  const { data: t } = await db
    .from("whatsapp_threads")
    .select("id,name,wa_id,contact_id")
    .eq("id", threadId)
    .maybeSingle();
  if (!t) return { ok: false, error: "That chat no longer exists." };
  const { data: msgs } = await db
    .from("whatsapp_messages")
    .select("direction,body,created_at")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: false })
    .limit(20);
  let lead = "";
  if (t.contact_id) {
    const { data: c } = await db
      .from("crm_contacts")
      .select("first_name,stage,goal,source")
      .eq("id", t.contact_id as string)
      .maybeSingle();
    if (c)
      lead = `Lead: stage ${c.stage}, came from ${c.source}${c.goal ? `, goal: ${c.goal}` : ""}.\n`;
  }
  const chat = ((msgs ?? []) as { direction: string; body: string; created_at: string }[])
    .reverse()
    .map((m) => `${m.direction === "in" ? "Her" : "CK"}: ${m.body}`)
    .join("\n");
  const d = await writeDraft(
    db,
    "whatsapp",
    `Write the next WhatsApp reply from CK to ${t.name || "this person"}.\n${lead}Chat so far (oldest first):\n${chat}`,
  );
  if (!d)
    return {
      ok: false,
      error: "The assistant could not write a reply just now (check the Claude credit).",
    };
  return { ok: true, text: d.body };
}

/** Sends an approved template (to re-open an old chat, or message a lead first). */
export async function sendTemplateWa(formData: FormData): Promise<void> {
  const { supabase, user, db } = await requireStaff(CHAT_ROLES);
  let t = val(formData, "thread", 40);
  const name = val(formData, "template", 520);
  const [tplName, lang] = name.split("|");
  if (!tplName || !lang || !isTemplateName(tplName))
    return t
      ? chatBack(t, "error=" + enc("Choose a template."))
      : redirect("/admin/whatsapp?error=" + enc("Choose a template."));
  if (!t) {
    const waId = waIdOf(val(formData, "to", 40));
    if (!waId)
      return redirect(
        "/admin/whatsapp?new=1&error=" +
          enc("Write the number with its area code, for example 604-555-0123."),
      );
    const made = await threadForNumber(db, waId, val(formData, "name", 80) || null);
    if (!made)
      return redirect("/admin/whatsapp?new=1&error=" + enc("Could not start that chat."));
    t = made.id;
  }
  const list = await listWaTemplates(db);
  const tpl = list.ok
    ? list.list.find((x) => x.name === tplName && x.language === lang)
    : null;
  if (!tpl)
    return chatBack(
      t,
      "error=" + enc(list.ok ? "That template was not found." : list.error),
    );
  if (tpl.status !== "APPROVED")
    return chatBack(t, "error=" + enc("Meta has not approved that template yet."));
  const params = Array.from({ length: tpl.params }, (_, i) =>
    val(formData, `p${i + 1}`, 1000).trim(),
  );
  if (params.some((p) => !p))
    return chatBack(t, "error=" + enc("Fill in every blank in the template."));
  const r = await sendWaTemplate(db, t, tpl, params, user.id);
  await audit(supabase, user.id, "whatsapp.template", t, { template: tplName, ok: r.ok });
  if (!r.ok) return chatBack(t, "error=" + enc(r.error));
  chatBack(t, "sent=1");
}

/** Marks a chat done (it leaves the "Open" list until she writes again) or opens it again. */
export async function setThreadStatus(formData: FormData): Promise<void> {
  const { db } = await requireStaff(CHAT_ROLES);
  const t = val(formData, "thread", 40);
  const status = formData.get("status") === "done" ? "done" : "open";
  await db.from("whatsapp_threads").update({ status, unread: 0 }).eq("id", t);
  chatBack(t);
}
