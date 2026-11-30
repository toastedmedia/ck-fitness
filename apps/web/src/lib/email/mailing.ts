import type { createAdminSupabase } from "@/lib/supabase/admin";

type Db = Pick<ReturnType<typeof createAdminSupabase>, "from">;

/** The postal address for email footers (Admin -> Settings). Empty when not set. */
export async function mailingAddress(db: Db): Promise<string> {
  const { data } = await db
    .from("app_settings")
    .select("value")
    .eq("key", "mailing_address")
    .maybeSingle();
  return typeof data?.value === "string" ? data.value : "";
}
