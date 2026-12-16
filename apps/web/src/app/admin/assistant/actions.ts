"use server";

import { redirect } from "next/navigation";
import { NOTE_MAX, readAssistantSettings } from "@ck/core";
import { OPS, audit, requireStaff } from "@/lib/admin";
import { autoDraftOn, loadStyle, saveStyle, setAutoDraft } from "@/lib/assistant/inbox";
import { addNote, removeNote } from "@/lib/assistant/notes";
import { readSummary, saveSummary } from "@/lib/assistant/scheduled";
import { loadAssistantSettings, saveAssistantSettings } from "@/lib/assistant/settings";

const BACK = "/admin/assistant";
const num = (f: FormData, k: string) => Number(String(f.get(k) ?? ""));

/** Who gets the "reply ready" alerts, how, and the quiet hours. */
export async function saveAssistantAlerts(formData: FormData): Promise<void> {
  const { supabase, user, db } = await requireStaff(OPS);
  const before = await loadAssistantSettings(db);
  const after = readAssistantSettings({
    ...before,
    alerts: String(formData.get("alerts") ?? ""),
    alert_to: formData.getAll("alert_to").map(String),
    quiet_start: num(formData, "quiet_start"),
    quiet_end: num(formData, "quiet_end"),
  });
  await saveAssistantSettings(db, after);
  await audit(supabase, user.id, "assistant.settings", "alerts", { before, after });
  redirect(`${BACK}?saved=alerts`);
}

/** Ready-made replies on/off, which follow-ups, and how many a day. */
export async function saveAssistantDrafting(formData: FormData): Promise<void> {
  const { supabase, user, db } = await requireStaff(OPS);
  const before = await loadAssistantSettings(db);
  const wasOn = await autoDraftOn(db);
  const on = formData.get("auto") === "on";
  const after = readAssistantSettings({
    ...before,
    followup_consult: formData.get("followup_consult") === "on",
    followup_lead: formData.get("followup_lead") === "on",
    followup_quiet: formData.get("followup_quiet") === "on",
    followups_per_day: num(formData, "followups_per_day"),
  });
  await saveAssistantSettings(db, after);
  if (on !== wasOn) await setAutoDraft(db, on);
  await audit(supabase, user.id, "assistant.settings", "drafting", {
    before: { ...before, auto: wasOn },
    after: { ...after, auto: on },
  });
  redirect(`${BACK}?saved=drafting`);
}

export async function saveAssistantSummary(formData: FormData): Promise<void> {
  const { supabase, user, db } = await requireStaff(OPS);
  const before = await readSummary(db);
  const on = formData.get("on") === "on";
  const hour = num(formData, "hour");
  await saveSummary(db, on, hour);
  const was = await loadAssistantSettings(db);
  const weekly = readAssistantSettings({
    ...was,
    weekly_plan: formData.get("weekly_plan") === "on",
    weekly_hour: num(formData, "weekly_hour"),
  });
  await saveAssistantSettings(db, weekly);
  await audit(supabase, user.id, "assistant.settings", "summary", {
    before: { ...before, weekly_plan: was.weekly_plan, weekly_hour: was.weekly_hour },
    after: { on, hour, weekly_plan: weekly.weekly_plan, weekly_hour: weekly.weekly_hour },
  });
  redirect(`${BACK}?saved=summary`);
}

export async function addAssistantNote(formData: FormData): Promise<void> {
  const { supabase, user, db } = await requireStaff(OPS);
  const text = String(formData.get("text") ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NOTE_MAX);
  if (!text) redirect(`${BACK}?error=note`);
  try {
    const n = await addNote(db, text, user.id);
    await audit(supabase, user.id, "assistant.note_add", n.id, { text });
  } catch {
    redirect(`${BACK}?error=notes_full`);
  }
  redirect(`${BACK}?saved=note#notes`);
}

export async function removeAssistantNote(id: string): Promise<void> {
  const { supabase, user, db } = await requireStaff(OPS);
  const n = await removeNote(db, id);
  if (n) await audit(supabase, user.id, "assistant.note_remove", id, { text: n.text });
  redirect(`${BACK}?saved=note#notes`);
}

/** Forgets one learned edit (by position), or all of them when `index` is -1. */
export async function forgetStyle(index: number): Promise<void> {
  const { supabase, user, db } = await requireStaff(OPS);
  const list = await loadStyle(db);
  const next = index < 0 ? [] : list.filter((_, i) => i !== index);
  await saveStyle(db, next);
  await audit(supabase, user.id, "assistant.style_forget", String(index), {
    removed: list.length - next.length,
  });
  redirect(`${BACK}?saved=style#style`);
}
