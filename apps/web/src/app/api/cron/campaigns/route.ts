import { NextResponse, type NextRequest } from "next/server";
import { runAutoDrafts, runFollowUps } from "@/lib/assistant/inbox";
import { sendAlerts } from "@/lib/assistant/settings";
import { runDailySummary, runDuePushes } from "@/lib/assistant/scheduled";
import { runWeeklyReview } from "@/lib/assistant/learning";
import { runWeeklyPlan } from "@/lib/assistant/weekly";
import { cronGuard } from "@/lib/cron";
import { runReportReminder } from "@/lib/daily-report";
import { processCampaign, startCampaign, type CampaignRow } from "@/lib/email/campaign";
import { emailConfigured } from "@/lib/email/send";
import { createAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Every 5 minutes: starts scheduled emails whose time has come, then keeps sending the rest. Also
 * sends pushes the Admin assistant scheduled, drafts replies to new enquiries and help requests
 * (waiting in the assistant's "Ready for you"), once a day the morning summary to owners/admins and
 * on Mondays the weekly plan. At 9 PM it emails the reminder to fill in the daily report.
 */
export async function GET(request: NextRequest) {
  const denied = cronGuard(request);
  if (denied) return denied;
  const db = createAdminSupabase();
  // Scheduled drafts (SQL 0051). The column may be missing on an older database: then nothing starts.
  let started = 0;
  if (emailConfigured()) {
    const { data: due } = await db
      .from("email_campaigns")
      .select("*")
      .eq("status", "draft")
      .not("scheduled_for", "is", null)
      .lte("scheduled_for", new Date().toISOString())
      .limit(5);
    for (const c of (due ?? []) as CampaignRow[]) {
      // Claim it first so two runs never start it twice.
      const { data: claimed } = await db
        .from("email_campaigns")
        .update({ scheduled_for: null })
        .eq("id", c.id)
        .eq("status", "draft")
        .not("scheduled_for", "is", null)
        .select("id");
      if (!claimed?.length) continue;
      await startCampaign(db, c);
      started++;
    }
  }
  // Assistant extras never block the email queue.
  const pushes = await runDuePushes(db).catch((e) => {
    console.error("scheduled pushes", (e as Error).message);
    return 0;
  });
  const summary = emailConfigured()
    ? await runDailySummary(db).catch((e) => {
        console.error("daily summary", (e as Error).message);
        return 0;
      })
    : 0;
  const reportReminder = emailConfigured()
    ? await runReportReminder(db).catch((e) => {
        console.error("daily report reminder", (e as Error).message);
        return false;
      })
    : false;
  // The Monday plan (once a week). The run that makes it skips drafting, to stay short.
  const weekly = await runWeeklyPlan(db).catch((e) => {
    console.error("weekly plan", (e as Error).message);
    return false;
  });
  // Its look back at its own week, on the next run after the plan.
  const review = weekly
    ? false
    : await runWeeklyReview(db).catch((e) => {
        console.error("weekly review", (e as Error).message);
        return false;
      });
  const drafts =
    weekly || review
      ? 0
      : await runAutoDrafts(db).catch((e) => {
          console.error("assistant drafts", (e as Error).message);
          return 0;
        });
  // Follow-ups only when no new enquiry needed a draft this run (keeps each run short).
  const followUps =
    drafts || weekly || review
      ? 0
      : await runFollowUps(db).catch((e) => {
          console.error("assistant follow-ups", (e as Error).message);
          return 0;
        });
  // Alerts held during quiet hours go out as one after them.
  if (!drafts && !followUps)
    await sendAlerts(db, []).catch((e) =>
      console.error("assistant alerts", (e as Error).message),
    );
  const { data } = await db
    .from("email_campaigns")
    .select("id")
    .eq("status", "sending")
    .is("paused_at", null)
    .order("created_at")
    .limit(10);
  const results = [];
  for (const c of (data ?? []) as { id: string }[])
    results.push(await processCampaign(db, c.id, 270));
  return NextResponse.json({
    started,
    campaigns: results.length,
    results,
    pushes,
    summary,
    reportReminder,
    weekly,
    drafts,
    followUps,
  });
}
