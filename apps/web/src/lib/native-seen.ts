import "server-only";
import { isNativeApp } from "@/lib/native";
import { createAdminSupabase } from "@/lib/supabase/admin";

/** Already written by this server instance, so most page views cost nothing. */
const written = new Set<string>();

/**
 * Remembers that a member has used the phone app (for email results: "did they get the app?").
 * Never gets in the way of the page.
 */
export async function recordNativeApp(userId: string): Promise<void> {
  try {
    if (written.has(userId) || !(await isNativeApp())) return;
    const { error } = await createAdminSupabase()
      .from("native_app_seen")
      .upsert({ user_id: userId }, { onConflict: "user_id", ignoreDuplicates: true });
    if (!error) written.add(userId);
  } catch (e) {
    console.error("native app record failed", (e as Error).message);
  }
}
