import "server-only";
import { coachAccess, parseCoachSettings, type CoachSettings } from "@ck/core";
import { getContext } from "@/lib/app";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { getViewer } from "@/lib/viewer";

export const COACH_SETTINGS_KEY = "ask_coach";

/** Read with the server key: the list of early testers is staff-only, so members cannot read it. */
export async function loadCoachSettings(): Promise<CoachSettings> {
  const { data } = await createAdminSupabase()
    .from("app_settings")
    .select("value")
    .eq("key", COACH_SETTINGS_KEY)
    .maybeSingle();
  return parseCoachSettings(data?.value);
}

/** Who may use Ask Coach right now: open, locked (free account) or hidden (members while the owners test). */
export async function coachGate() {
  const ctx = await getContext();
  const [{ viewer }, settings] = await Promise.all([getViewer(), loadCoachSettings()]);
  return {
    ...ctx,
    viewer,
    settings,
    access: coachAccess({ ...viewer, email: ctx.user.email }, settings),
  };
}

export type CoachGate = Awaited<ReturnType<typeof coachGate>>;
