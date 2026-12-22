import "server-only";
import { notFound } from "next/navigation";
import {
  BUILT_IN_REFERENCES,
  FORM_CHECK_SETTING,
  FORM_EXERCISE_KEYS,
  isTester,
  parseTesters,
  validMotion,
  type FormExercise,
  type FormReference,
} from "@ck/core";
import { getContext } from "@/lib/app";
import { getViewer } from "@/lib/viewer";
import { createAdminSupabase } from "@/lib/supabase/admin";

/**
 * Form check prototype: private to the people on the "form_check_testers" list (an owner
 * account only). While the list is empty an owner sees one button that puts her own email on
 * it ("make this mine"); everyone else gets 404, members and the App Review account included.
 */
export async function formCheckAccess() {
  const ctx = await getContext();
  const { viewer } = await getViewer();
  const owner = viewer.staffRoles.includes("owner");
  if (!owner) return { ...ctx, allowed: false as const, claim: false };
  const db = createAdminSupabase();
  const { data } = await db
    .from("app_settings")
    .select("value")
    .eq("key", FORM_CHECK_SETTING)
    .maybeSingle();
  const testers = parseTesters(data?.value);
  if (!testers.length) return { ...ctx, allowed: false as const, claim: true };
  return { ...ctx, allowed: isTester(ctx.user.email, testers), claim: false };
}

/** Pages and actions: 404 unless allowed (or an owner who may claim it). */
export async function formCheckGate() {
  const a = await formCheckAccess();
  if (!a.allowed && !a.claim) notFound();
  return a;
}

const REF_KEY = "form_check_references";

async function savedReferences() {
  const { data } = await createAdminSupabase()
    .from("app_settings")
    .select("value")
    .eq("key", REF_KEY)
    .maybeSingle();
  return (data?.value ?? {}) as Partial<Record<FormExercise, FormReference>>;
}

/** Chanveer's movement for every exercise: the owner's saved one, else the built-in one. */
export async function loadReferences(): Promise<Record<FormExercise, FormReference>> {
  const saved = await savedReferences();
  const out = { ...BUILT_IN_REFERENCES };
  for (const k of FORM_EXERCISE_KEYS) {
    const r = saved[k];
    // References from before 2026-12-22 have no movement in them and are skipped.
    if (r?.motions?.length && r.motions.every(validMotion)) out[k] = r;
  }
  return out;
}

/** Saves the owner's own reference, or with null goes back to the built-in one. */
export async function saveReference(exercise: FormExercise, ref: FormReference | null) {
  const all = await savedReferences();
  if (ref) all[exercise] = ref;
  else delete all[exercise];
  const { error } = await createAdminSupabase()
    .from("app_settings")
    .upsert({ key: REF_KEY, value: all }, { onConflict: "key" });
  return !error;
}

export async function claimFormCheck(email: string) {
  const { error } = await createAdminSupabase()
    .from("app_settings")
    .upsert(
      { key: FORM_CHECK_SETTING, value: [email.toLowerCase()] },
      { onConflict: "key" },
    );
  return !error;
}
