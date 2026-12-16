"use server";

import { revalidatePath } from "next/cache";
import { findRepeat, recentSupportCount, SUPPORT_DAILY_LIMIT } from "@ck/core";
import { queueBrowserEvent } from "@/lib/ad-events-server";
import { getContext } from "@/lib/app";
import { sendMemberEmail } from "@/lib/email/send";
import { queueCrm, track } from "@/lib/events";
import { alertTeam } from "@/lib/support-alert";

export type HelpState =
  | { status: "idle" }
  | { status: "sent"; category: string }
  | { status: "repeat" }
  | { status: "limit" }
  | { status: "error"; reason: "message" | "save" };

/**
 * A member explicitly asks for a real person. Creates a support request and a CRM task.
 * The same words on the same topic while the first one is still open are not saved again, and
 * a member can open only a few new requests a day, so repeated sends do not flood the inbox.
 */
export async function sendHelpRequest(
  _prev: HelpState,
  formData: FormData,
): Promise<HelpState> {
  const { supabase, user } = await getContext();
  const message = String(formData.get("message") ?? "")
    .trim()
    .slice(0, 2000);
  const raw = String(formData.get("category") ?? "help");
  const category = ["help", "coaching", "billing", "other"].includes(raw) ? raw : "help";
  const program = String(formData.get("program") ?? "").slice(0, 120) || null;
  if (!message) return { status: "error", reason: "message" };

  const since = new Date(Date.now() - 48 * 3_600_000).toISOString();
  const { data: recent } = await supabase
    .from("support_requests")
    .select("id,category,message,status,created_at")
    .eq("user_id", user.id)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(50);
  const rows = (recent ?? []) as {
    id: string;
    category: string;
    message: string;
    status: string;
    created_at: string;
  }[];
  if (findRepeat(rows, category, message)) {
    revalidatePath("/accountability/help");
    return { status: "repeat" };
  }
  if (recentSupportCount(rows) >= SUPPORT_DAILY_LIMIT) return { status: "limit" };

  const { error } = await supabase
    .from("support_requests")
    .insert({ user_id: user.id, category, message, program_slug: program });
  if (error) return { status: "error", reason: "save" };

  try {
    const event = category === "coaching" ? "coaching_interest" : "help_requested";
    await queueCrm(user.id, event, { category, program, message: message.slice(0, 500) });
    await track(user.id, event, { category });
    await sendMemberEmail(user.id, "support_received");
    await alertTeam(user.id, category);
    await queueBrowserEvent("contact", { topic: category });
  } catch {
    // The request is saved; a failed side message must not make the member send it again.
  }
  revalidatePath("/accountability/help");
  return { status: "sent", category };
}
