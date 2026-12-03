"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { coachGate } from "@/lib/coach/access";
import { track } from "@/lib/events";
import { createAdminSupabase } from "@/lib/supabase/admin";

async function open() {
  const gate = await coachGate();
  if (gate.access !== "open") redirect("/coach");
  return { gate, db: createAdminSupabase(), uid: gate.user.id };
}

/** She agrees that her questions, photos and profile details go to the AI service (asked once). */
export async function acceptCoachNotice(): Promise<{ ok: boolean }> {
  const gate = await coachGate();
  if (gate.access !== "open") return { ok: false };
  const { error } = await createAdminSupabase()
    .from("coach_consents")
    .upsert({ user_id: gate.user.id }, { onConflict: "user_id" });
  if (!error) await track(gate.user.id, "ask_coach_consent");
  return { ok: !error };
}

/** Thumbs up or down on one answer, with an optional note. Feeds the learning loop. */
export async function rateAnswer(
  messageId: string,
  value: 1 | -1 | 0,
  note?: string,
): Promise<{ ok: boolean }> {
  const { db, uid } = await open();
  const { error } = await db
    .from("coach_messages")
    .update({
      feedback: value === 0 ? null : value,
      feedback_note: note ? note.trim().slice(0, 500) || null : null,
      feedback_at: value === 0 ? null : new Date().toISOString(),
    })
    .eq("id", messageId)
    .eq("user_id", uid)
    .eq("role", "assistant");
  return { ok: !error };
}

export async function deleteChat(formData: FormData): Promise<void> {
  const { db, uid } = await open();
  const id = String(formData.get("id") ?? "");
  await db.from("coach_conversations").delete().eq("id", id).eq("user_id", uid);
  revalidatePath("/coach/history");
  redirect("/coach/history");
}

export async function forgetMemory(formData: FormData): Promise<void> {
  const { db, uid } = await open();
  const id = String(formData.get("id") ?? "");
  if (id === "all") await db.from("coach_memories").delete().eq("user_id", uid);
  else await db.from("coach_memories").delete().eq("id", id).eq("user_id", uid);
  revalidatePath("/coach/memory");
  redirect("/coach/memory");
}

/** She stops one of the check-ins Coach scheduled for her. */
export async function stopCheckIn(formData: FormData): Promise<void> {
  const { db, uid } = await open();
  const id = String(formData.get("id") ?? "");
  await db
    .from("coach_checkins")
    .update({ active: false })
    .eq("id", id)
    .eq("user_id", uid);
  revalidatePath("/coach/memory");
  redirect("/coach/memory");
}
