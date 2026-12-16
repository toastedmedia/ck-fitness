import { NextResponse, type NextRequest } from "next/server";
import { openSecret } from "@/lib/secret-box";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { handleWaWebhook, loadWaSettings, waSignatureOk } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Meta checks the webhook address once: it must echo the challenge when the verify word matches. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const { row } = await loadWaSettings();
  if (
    q.get("hub.mode") === "subscribe" &&
    row?.verify_token &&
    q.get("hub.verify_token") === row.verify_token
  )
    return new NextResponse(q.get("hub.challenge") ?? "", {
      headers: { "content-type": "text/plain" },
    });
  return new NextResponse("Forbidden", { status: 403 });
}

/** Messages, replies sent from the phone app, and delivery updates. Only Meta-signed deliveries count. */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  const db = createAdminSupabase();
  const { row } = await loadWaSettings(db);
  if (
    !waSignatureOk(
      raw,
      req.headers.get("x-hub-signature-256"),
      openSecret(row?.app_secret_enc),
    )
  )
    return new NextResponse("Bad signature", { status: 401 });
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: true });
  }
  await handleWaWebhook(db, payload);
  return NextResponse.json({ ok: true });
}
