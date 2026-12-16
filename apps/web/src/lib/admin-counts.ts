import "server-only";
import { dayKey, zonedTime } from "@ck/core";
import type { createAdminSupabase } from "@/lib/supabase/admin";

const TZ = "America/Vancouver";

/**
 * The small numbers in the admin menu: work that is waiting, by page address. Only things a person
 * can clear (a reply, a follow-up, a payment), never totals, so a number always means "do this".
 */
export async function navCounts(
  db: ReturnType<typeof createAdminSupabase>,
  ops: boolean,
  now = new Date(),
): Promise<Record<string, number>> {
  const today = dayKey(now, TZ);
  const end = zonedTime(today, "23:59", TZ).toISOString();
  const head = { count: "exact" as const, head: true };
  const none = Promise.resolve({ count: 0 });
  try {
    const [help, tasks, consults, chats, learning, pastDue, waiting] = await Promise.all([
      db.from("support_requests").select("id", head).eq("status", "open"),
      db.from("crm_tasks").select("id", head).is("done_at", null).lte("due_at", end),
      db
        .from("bookings")
        .select("id", head)
        .eq("status", "booked")
        .gte("starts_at", now.toISOString())
        .lte("starts_at", end),
      db.from("whatsapp_threads").select("id", head).eq("status", "open").gt("unread", 0),
      db.from("coach_suggestions").select("id", head).eq("status", "pending"),
      ops ? db.from("memberships").select("id", head).eq("status", "past_due") : none,
      ops ? db.from("assistant_feedback").select("id", head).eq("status", "open") : none,
    ]);
    return {
      "/admin/support": help.count ?? 0,
      "/admin/leads": tasks.count ?? 0,
      "/admin/calendar": consults.count ?? 0,
      "/admin/whatsapp": chats.count ?? 0,
      "/admin/coach": learning.count ?? 0,
      "/admin/billing": pastDue.count ?? 0,
      "/admin/assistant": waiting.count ?? 0,
    };
  } catch {
    return {};
  }
}
