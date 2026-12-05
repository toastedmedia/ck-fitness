import { NextResponse, type NextRequest } from "next/server";
import { cronGuard } from "@/lib/cron";
import { processCampaign, startCampaign, type CampaignRow } from "@/lib/email/campaign";
import { emailConfigured } from "@/lib/email/send";
import { createAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Every 5 minutes: starts scheduled emails whose time has come, then keeps sending the rest. */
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
  return NextResponse.json({ started, campaigns: results.length, results });
}
