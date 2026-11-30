import { NextResponse, type NextRequest } from "next/server";
import { verifyClick } from "@/lib/email/tracking";
import { createAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** A tracked link in a lead email: count the click, then go to the real address. */
export async function GET(request: NextRequest) {
  const hit = verifyClick(request.nextUrl.searchParams);
  if (!hit) return NextResponse.redirect("https://chardikalafitness.com", 302);
  try {
    const db = createAdminSupabase();
    const { data } = await db
      .from("crm_campaign_sends")
      .select("clicked_at,click_count")
      .eq("campaign_id", hit.campaign)
      .eq("contact_id", hit.contact)
      .maybeSingle();
    if (data) {
      const now = new Date().toISOString();
      await db
        .from("crm_campaign_sends")
        .update({
          clicked_at: data.clicked_at ?? now,
          click_count: Number(data.click_count ?? 0) + 1,
        })
        .eq("campaign_id", hit.campaign)
        .eq("contact_id", hit.contact);
      if (!data.clicked_at)
        await db.from("crm_activities").insert({
          contact_id: hit.contact,
          kind: "sent",
          body: "Clicked a link in our email.",
        });
    }
  } catch (e) {
    console.error("click tracking failed", (e as Error).message);
  }
  return NextResponse.redirect(hit.url, 302);
}
