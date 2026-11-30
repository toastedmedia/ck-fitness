import { NextResponse, type NextRequest } from "next/server";
import { verifyResendWebhook } from "@/lib/email/tracking";
import { createAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const COLUMN: Record<string, string> = {
  "email.delivered": "delivered_at",
  "email.bounced": "bounced_at",
  "email.complained": "complained_at",
};

/**
 * Resend tells us what happened to each email (delivered, bounced, marked as spam). Needs the webhook's
 * signing secret in RESEND_WEBHOOK_SECRET. A spam report or a permanent bounce stops future emails.
 */
export async function POST(request: NextRequest) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Not set up." }, { status: 503 });
  const body = await request.text();
  const ok = verifyResendWebhook(
    secret,
    {
      id: request.headers.get("svix-id"),
      timestamp: request.headers.get("svix-timestamp"),
      signature: request.headers.get("svix-signature"),
    },
    body,
    Math.floor(Date.now() / 1000),
  );
  if (!ok) return NextResponse.json({ error: "Bad signature." }, { status: 401 });
  const event = JSON.parse(body) as {
    type?: string;
    data?: { email_id?: string; bounce?: { type?: string } };
  };
  const column = COLUMN[event.type ?? ""];
  const id = event.data?.email_id;
  if (!column || !id) return NextResponse.json({ ok: true });
  const db = createAdminSupabase();
  const now = new Date().toISOString();
  const { data: row } = await db
    .from("crm_campaign_sends")
    .select("contact_id")
    .eq("message_id", id)
    .maybeSingle();
  if (!row) return NextResponse.json({ ok: true });
  await db
    .from("crm_campaign_sends")
    .update({ [column]: now })
    .eq("message_id", id)
    .is(column, null);
  const permanent =
    event.type === "email.bounced" &&
    (event.data?.bounce?.type ?? "").toLowerCase() === "permanent";
  if (event.type === "email.complained" || permanent) {
    const why = permanent ? "Email bounced for good" : "Marked our email as spam";
    await db
      .from("crm_contacts")
      .update({ unsubscribed_at: now, consent_note: why, updated_at: now })
      .eq("id", row.contact_id)
      .is("unsubscribed_at", null);
    await db
      .from("crm_automation_runs")
      .update({ status: "stopped", stop_reason: why, updated_at: now })
      .eq("contact_id", row.contact_id)
      .eq("status", "active");
    await db
      .from("crm_activities")
      .insert({ contact_id: row.contact_id, kind: "sent", body: `${why}.` });
  }
  return NextResponse.json({ ok: true });
}
