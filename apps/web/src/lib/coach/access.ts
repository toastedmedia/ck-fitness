import "server-only";
import { coachAccess, parseCoachSettings, type CoachSettings } from "@ck/core";
import { getContext, type AppContext } from "@/lib/app";
import { getViewer } from "@/lib/viewer";

export const COACH_SETTINGS_KEY = "ask_coach";

export async function loadCoachSettings(
  supabase: AppContext["supabase"],
): Promise<CoachSettings> {
  const { data } = await supabase
    .from("app_settings")
    .select("value")
    .eq("key", COACH_SETTINGS_KEY)
    .maybeSingle();
  return parseCoachSettings(data?.value);
}

/** Who may use Ask Coach right now: open, locked (free account) or hidden (members while the owners test). */
export async function coachGate() {
  const ctx = await getContext();
  const [{ viewer }, settings] = await Promise.all([
    getViewer(),
    loadCoachSettings(ctx.supabase),
  ]);
  return {
    ...ctx,
    viewer,
    settings,
    access: coachAccess({ ...viewer, email: ctx.user.email }, settings),
  };
}

export type CoachGate = Awaited<ReturnType<typeof coachGate>>;
