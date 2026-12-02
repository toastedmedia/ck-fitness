import "server-only";
import { createAdminSupabase } from "@/lib/supabase/admin";

export interface AppStatus {
  push_state: string | null;
  health_state: string | null;
  push_asks: number;
  push_asked_at: string | null;
  health_asks: number;
  health_asked_at: string | null;
}

/** What her phone last reported (null before it ever did, or before database change 0043). */
export async function loadAppStatus(userId: string): Promise<AppStatus | null> {
  try {
    const { data, error } = await createAdminSupabase()
      .from("member_app_status")
      .select(
        "push_state,health_state,push_asks,push_asked_at,health_asks,health_asked_at",
      )
      .eq("user_id", userId)
      .maybeSingle();
    return error ? null : ((data as AppStatus | null) ?? null);
  } catch {
    return null;
  }
}
