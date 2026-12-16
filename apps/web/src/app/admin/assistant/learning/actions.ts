"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { guideSlug, parseSteps } from "@ck/core";
import { OPS, audit, requireStaff } from "@/lib/admin";
import { buildWeeklyReview } from "@/lib/assistant/learning";
import { loadGuides } from "@/lib/knowledge";

const BACK = "/admin/assistant/learning";

/** Approve a correction (with the owner's final words): the Assistant follows it from now on. */
export async function approveCorrection(id: string, form: FormData): Promise<void> {
  const { supabase, user, db } = await requireStaff(OPS);
  const note = String(form.get("note") ?? "")
    .trim()
    .slice(0, 600);
  if (!note) redirect(`${BACK}?error=empty`);
  await db
    .from("assistant_feedback")
    .update({
      status: "approved",
      note,
      decided_by: user.id,
      decided_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("kind", "wrong");
  await audit(supabase, user.id, "assistant.learn_approve", id, { note });
  revalidatePath("/admin", "layout");
  redirect(`${BACK}?saved=learned`);
}

/** Dismiss anything waiting, or forget something approved earlier. */
export async function dismissFeedback(id: string): Promise<void> {
  const { supabase, user, db } = await requireStaff(OPS);
  await db
    .from("assistant_feedback")
    .update({
      status: "dismissed",
      decided_by: user.id,
      decided_at: new Date().toISOString(),
    })
    .eq("id", id);
  await audit(supabase, user.id, "assistant.learn_dismiss", id, {});
  revalidatePath("/admin", "layout");
  redirect(`${BACK}?saved=dismissed`);
}

/** Answers a question nobody had a guide for: the steps become a guide at once. */
export async function answerQuestion(id: string, form: FormData): Promise<void> {
  const { supabase, user, db } = await requireStaff(OPS);
  const title = String(form.get("title") ?? "")
    .trim()
    .slice(0, 140);
  const steps = parseSteps(String(form.get("steps") ?? ""));
  if (title.length < 3 || !steps.length) redirect(`${BACK}?error=empty`);
  const { data } = await db
    .from("assistant_feedback")
    .select("question")
    .eq("id", id)
    .eq("status", "open")
    .maybeSingle();
  const row = data as { question: string } | null;
  if (!row) redirect(BACK);
  const taken = new Set([...(await loadGuides()).map((g) => g.slug), "new"]);
  const base = guideSlug(title);
  let slug = base;
  for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
  const { error } = await db.from("kb_guides").insert({
    slug,
    place: "start",
    title,
    steps,
    minutes: Math.max(1, Math.ceil(steps.length / 2)),
    // The words it was asked in, so the next search in those words finds it.
    keywords: row.question.slice(0, 400),
    updated_by: user.id,
  });
  if (error) {
    console.error("guide from question", error.message);
    redirect(`${BACK}?error=save`);
  }
  await db
    .from("assistant_feedback")
    .update({
      status: "approved",
      guide: slug,
      decided_by: user.id,
      decided_at: new Date().toISOString(),
    })
    .eq("id", id);
  await audit(supabase, user.id, "guide.save", slug, { title, from: "question" });
  revalidatePath("/admin", "layout");
  redirect(`${BACK}?saved=guide&g=${slug}`);
}

/** The look back at the last 7 days, now instead of on Monday. */
export async function reviewNow(): Promise<void> {
  const { supabase, user, db } = await requireStaff(OPS);
  const r = await buildWeeklyReview(db);
  await audit(supabase, user.id, "assistant.review", r.week, { suggested: r.suggested });
  redirect(`${BACK}?saved=review`);
}
