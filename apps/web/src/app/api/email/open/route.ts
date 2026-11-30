import { NextResponse, type NextRequest } from "next/server";
import { verifyOpen } from "@/lib/email/tracking";
import { createAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const GIF = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64",
);

/** Invisible picture in a lead email. "Opened" is approximate: some mail apps load it by themselves. */
export async function GET(request: NextRequest) {
  const hit = verifyOpen(request.nextUrl.searchParams);
  if (hit) {
    try {
      await createAdminSupabase()
        .from("crm_campaign_sends")
        .update({ opened_at: new Date().toISOString() })
        .eq("campaign_id", hit.campaign)
        .eq("contact_id", hit.contact)
        .is("opened_at", null);
    } catch (e) {
      console.error("open tracking failed", (e as Error).message);
    }
  }
  return new NextResponse(GIF, {
    headers: { "content-type": "image/gif", "cache-control": "no-store" },
  });
}
