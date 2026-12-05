"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { COACH_DAILY_MAX, parseCoachSettings } from "@ck/core";
import { audit, OPS, requireStaff } from "@/lib/admin";
import { COACH_SETTINGS_KEY } from "@/lib/coach/access";
import { forgetCoachKnowledge } from "@/lib/coach/knowledge";
import { learnFromChats } from "@/lib/coach/learn";
import { createAdminSupabase } from "@/lib/supabase/admin";

const COACH_STAFF = ["owner", "admin", "coach"] as const;
const back = (q: string) => redirect(`/admin/coach?${q}`);

export async function saveCoachSettings(formData: FormData): Promise<void> {
  const { supabase, user } = await requireStaff(OPS);
  const value = parseCoachSettings({
    audience: formData.get("audience"),
    testers: String(formData.get("testers") ?? ""),
    dailyLimit: Math.min(COACH_DAILY_MAX, Number(formData.get("dailyLimit"))),
  });
  const { error } = await supabase
    .from("app_settings")
    .upsert({ key: COACH_SETTINGS_KEY, value }, { onConflict: "key" });
  if (error) back("tab=settings&error=settings");
  await audit(
    supabase,
    user.id,
    "coach.settings",
    COACH_SETTINGS_KEY,
    value as unknown as Record<string, unknown>,
  );
  revalidatePath("/", "layout");
  back("tab=settings&saved=settings");
}

export async function saveCoachNote(formData: FormData): Promise<void> {
  const { user, supabase } = await requireStaff([...COACH_STAFF]);
  const db = createAdminSupabase();
  const id = String(formData.get("id") ?? "");
  const row = {
    title: String(formData.get("title") ?? "")
      .trim()
      .slice(0, 120),
    body: String(formData.get("body") ?? "")
      .trim()
      .slice(0, 4000),
    category:
      String(formData.get("category") ?? "general")
        .trim()
        .slice(0, 40) || "general",
    active: formData.get("active") !== "off",
    updated_at: new Date().toISOString(),
  };
  if (!row.title || !row.body) back("tab=learning&error=note");
  const { error } = id
    ? await db.from("coach_knowledge").update(row).eq("id", id)
    : await db.from("coach_knowledge").insert({ ...row, created_by: user.id });
  if (error) back("tab=learning&error=note");
  await audit(
    supabase,
    user.id,
    id ? "coach.note_edit" : "coach.note_add",
    id || row.title,
    { title: row.title },
  );
  forgetCoachKnowledge();
  back("tab=learning&saved=note#notes");
}

export async function deleteCoachNote(formData: FormData): Promise<void> {
  const { user, supabase } = await requireStaff([...COACH_STAFF]);
  const id = String(formData.get("id") ?? "");
  await createAdminSupabase().from("coach_knowledge").delete().eq("id", id);
  await audit(supabase, user.id, "coach.note_delete", id);
  forgetCoachKnowledge();
  back("tab=learning&saved=deleted#notes");
}

/** Approve: a "knowledge" suggestion becomes an active coaching note. Others are just marked done. */
export async function decideSuggestion(formData: FormData): Promise<void> {
  const { user, supabase } = await requireStaff([...COACH_STAFF]);
  const db = createAdminSupabase();
  const id = String(formData.get("id") ?? "");
  const approve = formData.get("decision") === "approve";
  const { data: s } = await db
    .from("coach_suggestions")
    .select("kind,title,body")
    .eq("id", id)
    .maybeSingle();
  if (!s) back("tab=learning&error=suggestion");
  if (approve && s!.kind === "knowledge") {
    const title = String(formData.get("title") ?? s!.title)
      .trim()
      .slice(0, 120);
    const body = String(formData.get("body") ?? s!.body)
      .trim()
      .slice(0, 4000);
    await db.from("coach_knowledge").insert({
      title,
      body,
      category: "learned",
      source: "suggestion",
      created_by: user.id,
    });
    forgetCoachKnowledge();
  }
  await db
    .from("coach_suggestions")
    .update({
      status: approve ? "approved" : "dismissed",
      decided_by: user.id,
      decided_at: new Date().toISOString(),
    })
    .eq("id", id);
  await audit(
    supabase,
    user.id,
    approve ? "coach.suggestion_approve" : "coach.suggestion_dismiss",
    id,
  );
  back(`tab=learning&saved=${approve ? "approved" : "dismissed"}#learn`);
}

export async function runLearning(): Promise<void> {
  const { user, supabase } = await requireStaff(OPS);
  const r = await learnFromChats(14);
  await audit(supabase, user.id, "coach.learn", "manual", { ...r });
  back(
    r.ok
      ? `tab=learning&saved=learned&n=${r.added}&rev=${r.reviewed}#learn`
      : `tab=learning&error=learn&why=${encodeURIComponent(r.error ?? "")}#learn`,
  );
}

/** Sorts older Ask Coach questions into topics (about 60 at a time). */
export async function sortOlderQuestions(): Promise<void> {
  const { user, supabase } = await requireStaff(["owner", "admin", "coach"]);
  const { sortBacklog } = await import("@/lib/coach/topics");
  const r = await sortBacklog(createAdminSupabase(), 60);
  await audit(supabase, user.id, "coach.sort_topics", "manual", r);
  back(`saved=sorted&n=${r.sorted}&left=${r.left}`);
}
