"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { callOutcomeLabel, isCallOutcome, isUuid } from "@ck/core";
import { audit, requireStaff } from "@/lib/admin";
import { HOT_CONTACT_ACTION } from "@/lib/hot-leads";
import { logActivity, setStage } from "@/lib/leads";

/**
 * Someone on the "Contact today" list was contacted. Saved on the lead's timeline and, for an app
 * account, with the calls, so the Call list rests them too.
 */
export async function logHotContact(
  userId: string | null,
  contactId: string | null,
  formData: FormData,
): Promise<void> {
  const { db, supabase, user } = await requireStaff(["owner", "admin", "coach"]);
  const how = String(formData.get("outcome") ?? "");
  const messaged = how === "messaged";
  const note = String(formData.get("note") ?? "")
    .trim()
    .slice(0, 400);
  if (
    (!messaged && !isCallOutcome(how)) ||
    (!userId && !contactId) ||
    (userId && !isUuid(userId)) ||
    (contactId && !isUuid(contactId))
  )
    redirect("/admin?hot=error");
  if (userId) {
    // The calls table has no "message" outcome; a message left is closest to a voicemail.
    const { error } = await supabase.from("member_calls").insert({
      user_id: userId,
      called_by: user.id,
      outcome: messaged ? "voicemail" : how,
      note: (messaged ? `Sent a message. ${note}` : note).trim() || null,
    });
    if (error) redirect("/admin?hot=error");
  }
  if (contactId) {
    const line = messaged ? "Sent a message" : callOutcomeLabel(how);
    await logActivity(
      db,
      contactId,
      messaged ? "whatsapp" : "call",
      note ? `${line}: ${note}` : line,
      user.id,
    );
    const { data } = await db
      .from("crm_contacts")
      .select("stage")
      .eq("id", contactId)
      .maybeSingle();
    if (data?.stage === "new" && (messaged || how === "talked" || how === "voicemail"))
      await setStage(db, contactId, "contacted", user.id);
  }
  await audit(
    supabase,
    user.id,
    HOT_CONTACT_ACTION,
    userId ? `member:${userId}` : `lead:${contactId}`,
    { outcome: how },
  );
  revalidatePath("/admin");
  redirect("/admin?hot=saved");
}
