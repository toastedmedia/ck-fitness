import "server-only";
import { mergePushSettings, type PushSettings } from "@ck/core";
import { createAdminSupabase } from "@/lib/supabase/admin";

export const PUSH_SETTINGS_KEY = "push_automations";

/** Admin -> Messages -> Automatic pushes (defaults until the owners save their own). */
export async function loadPushSettings(): Promise<PushSettings> {
  try {
    const { data } = await createAdminSupabase()
      .from("app_settings")
      .select("value")
      .eq("key", PUSH_SETTINGS_KEY)
      .maybeSingle();
    return mergePushSettings(data?.value);
  } catch {
    return mergePushSettings(null);
  }
}
