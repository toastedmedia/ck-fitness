import "server-only";
import { sendRaw } from "@/lib/email/send";
import { createAdminSupabase } from "@/lib/supabase/admin";

const TOPICS: Record<string, string> = {
  billing: "Membership",
  coaching: "Coaching",
  help: "Help",
  other: "Something else",
};

/**
 * Tells the support inbox that a member sent a message. The message itself stays in Admin (it can
 * hold health details). Never throws.
 */
export async function alertTeam(userId: string, category: string) {
  try {
    const db = createAdminSupabase();
    const [{ data: p }, { data: support }] = await Promise.all([
      db
        .from("profiles")
        .select("first_name,last_name")
        .eq("user_id", userId)
        .maybeSingle(),
      db.from("app_settings").select("value").eq("key", "support_email").maybeSingle(),
    ]);
    const to = typeof support?.value === "string" ? support.value : "";
    if (!to) return;
    const who = [p?.first_name, p?.last_name].filter(Boolean).join(" ") || "A member";
    const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://app.chardikalafitness.com";
    const text = `${who} sent a message (${TOPICS[category] ?? "Help"}). Read and reply: ${site}/admin/support`;
    await sendRaw({
      to,
      subject: `New app message from ${who}`,
      text,
      html: `<p>${text.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>`,
    });
  } catch (e) {
    console.error("support alert failed", (e as Error).message);
  }
}
