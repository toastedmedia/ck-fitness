import { NextResponse, type NextRequest } from "next/server";
import { STATUS_EVENT } from "@/lib/app-status";
import { isSameOrigin } from "@/lib/same-origin";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const PUSH = ["on", "blocked", "prompt", "old-app"];
const HEALTH = ["on", "off", "old-app"];

/**
 * The phone app reports whether notifications are allowed and Apple Health is connected, and when
 * one of our "please turn this on" popups was shown (so Admin can see it and the popups keep their
 * schedule across reinstalls). Only for the signed-in member; never fails the page.
 */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request))
    return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please log in." }, { status: 401 });
  const b = (await request.json().catch(() => ({}))) as {
    push?: unknown;
    health?: unknown;
    asked?: unknown;
  };
  const db = createAdminSupabase();
  const { data: row } = await db
    .from("member_app_status")
    .select("push_asks,health_asks")
    .eq("user_id", user.id)
    .maybeSingle()
    .then((r) => (r.error ? { data: null } : r));
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { user_id: user.id, updated_at: now };
  if (typeof b.push === "string" && PUSH.includes(b.push)) patch.push_state = b.push;
  if (typeof b.health === "string" && HEALTH.includes(b.health))
    patch.health_state = b.health;
  if (b.asked === "push") {
    patch.push_asks = (row?.push_asks ?? 0) + 1;
    patch.push_asked_at = now;
  }
  if (b.asked === "health") {
    patch.health_asks = (row?.health_asks ?? 0) + 1;
    patch.health_asked_at = now;
  }
  const { error } = await db
    .from("member_app_status")
    .upsert(patch, { onConflict: "user_id" });
  if (!error) return NextResponse.json({ ok: true });
  // Before database change 0043 is applied: keep it as an activity event instead (same information).
  const properties: Record<string, string> = {};
  if (patch.push_state) properties.push = String(patch.push_state);
  if (patch.health_state) properties.health = String(patch.health_state);
  if (b.asked === "push" || b.asked === "health") properties.asked = b.asked;
  if (!Object.keys(properties).length) return NextResponse.json({ ok: true });
  const { error: e2 } = await db
    .from("analytics_events")
    .insert({ user_id: user.id, event_name: STATUS_EVENT, properties });
  return NextResponse.json({ ok: !e2 });
}
