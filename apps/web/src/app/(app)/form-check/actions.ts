"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  FORM_EXERCISE_KEYS,
  validMotion,
  type FormExercise,
  type FormReference,
} from "@ck/core";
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
  if (!a.allowed || !a.owner) return { ok: false };
  let r: FormReference;
  try {
    r = JSON.parse(json) as FormReference;
  } catch {
    return { ok: false };
  }
  if (
    !FORM_EXERCISE_KEYS.includes(r.exercise) ||
    typeof r.lessonId !== "string" ||
    !num(r.reps, 1, 30) ||
    !num(r.start, 0, 36_000) ||
    !num(r.end, 0, 36_000) ||
    !Array.isArray(r.motions) ||
    r.motions.length !== 1 ||
    !r.motions.every(validMotion)
  )
    return { ok: false };
  const m = r.motions[0]!;
  const ok = await saveReference(r.exercise, {
    exercise: r.exercise,
    lessonId: r.lessonId.slice(0, 60),
    lessonTitle: String(r.lessonTitle).slice(0, 160),
    start: r.start,
    end: r.end,
    reps: r.reps,
    savedAt: new Date().toISOString(),
    motions: [{ path: m.path, inSec: m.inSec, holdSec: m.holdSec, outSec: m.outSec }],
  });
  revalidatePath("/form-check");
  return { ok };
}

/** Back to the built-in movement for one exercise. */
export async function resetReferenceAction(
  exercise: FormExercise,
): Promise<{ ok: boolean }> {
  const a = await formCheckAccess();
  if (!a.allowed || !a.owner || !FORM_EXERCISE_KEYS.includes(exercise))
    return { ok: false };
  const ok = await saveReference(exercise, null);
  revalidatePath("/form-check");
  return { ok };
}
