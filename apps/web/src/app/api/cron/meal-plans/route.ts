import { NextResponse, type NextRequest } from "next/server";
import { dayKey, resolveMembership } from "@ck/core";
import { cronGuard } from "@/lib/cron";
import { sendMemberEmail } from "@/lib/email/send";
import { createAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Daily (about 8 am Vancouver): for each published meal plan whose "notify on" date has come and
 * that has not been announced, tell every member in the app and by email (their Email switch).
 * The plan is claimed first, so a retry never announces it twice.
 */
export async function GET(request: NextRequest) {
  const denied = cronGuard(request);
  if (denied) return denied;
  const db = createAdminSupabase();
  const today = dayKey(new Date(), "America/Vancouver");
  const { data: due } = await db
    .from("diet_plans")
    .select("id,title")
    .eq("published", true)
    .is("notified_at", null)
    .not("notify_on", "is", null)
    .lte("notify_on", today);
  let announced = 0;
  for (const plan of (due ?? []) as { id: string; title: string }[]) {
    const { data: claimed } = await db
      .from("diet_plans")
      .update({ notified_at: new Date().toISOString() })
      .eq("id", plan.id)
      .is("notified_at", null)
      .select("id");
    if (!claimed?.length) continue;
    const { data: members } = await db
      .from("profiles")
      .select("user_id")
      .eq("onboarding_complete", true);
    // Meal plans are for CK Members (and staff): free accounts are not told about them.
    const [{ data: subs }, { data: staff }] = await Promise.all([
      db
        .from("memberships")
        .select("user_id,entitlement,status,period_end,cancel_at_period_end"),
      db.from("staff_roles").select("user_id").eq("active", true),
    ]);
    const allowed = new Set<string>([
      ...((staff ?? []) as { user_id: string }[]).map((r) => r.user_id),
      ...(
        (subs ?? []) as ({ user_id: string } & Parameters<typeof resolveMembership>[0])[]
      )
        .filter((r) => resolveMembership(r).entitlement !== "free")
        .map((r) => r.user_id),
    ]);
    for (const m of ((members ?? []) as { user_id: string }[]).filter((x) =>
      allowed.has(x.user_id),
    )) {
      const { error } = await db.from("notifications").insert({
        user_id: m.user_id,
        kind: "content",
        title: "Your new meal plan is ready",
        body: plan.title,
        link: "/accountability/diet",
        dedupe_key: `mealplan:${plan.id}`,
      });
      if (!error) await sendMemberEmail(m.user_id, "meal_plan");
    }
    announced++;
  }
  return NextResponse.json({ announced });
}
