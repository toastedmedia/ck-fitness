"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { FormReference } from "@ck/core";
import { claimFormCheck, formCheckAccess, saveReference } from "@/lib/form-check";

/** First owner to open the prototype makes it private to her own account. */
export async function claimAction(): Promise<void> {
  const a = await formCheckAccess();
  if (!a.claim || !a.user.email) redirect("/home");
  await claimFormCheck(a.user.email);
  redirect("/form-check");
}

const num = (x: unknown, lo: number, hi: number) =>
  typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi;

/** Saves the coach's reference reps (numbers and one stick figure only, never video). */
export async function saveReferenceAction(json: string): Promise<{ ok: boolean }> {
  const a = await formCheckAccess();
  if (!a.allowed) return { ok: false };
  let r: FormReference;
  try {
    r = JSON.parse(json) as FormReference;
  } catch {
    return { ok: false };
  }
  if (
    r.exercise !== "squat" ||
    typeof r.lessonId !== "string" ||
    !num(r.thighBottom, -90, 90) ||
    !num(r.torsoBottom, 0, 90) ||
    !num(r.downSec, 0, 20) ||
    !num(r.upSec, 0, 20) ||
    !num(r.reps, 1, 30)
  )
    return { ok: false };
  const ok = await saveReference({
    ...r,
    lessonTitle: String(r.lessonTitle).slice(0, 160),
    savedAt: new Date().toISOString(),
  });
  revalidatePath("/form-check");
  return { ok };
}
