import { NextResponse, type NextRequest } from "next/server";
import { isApnsToken, isFcmToken, pushPlatformOf } from "@ck/core";
import { PUSH_COOKIE } from "@/lib/push";
import { isSameOrigin } from "@/lib/same-origin";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

async function who(request: NextRequest) {
  if (!isSameOrigin(request))
    return { error: NextResponse.json({ error: "Not allowed." }, { status: 403 }) };
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return { error: NextResponse.json({ error: "Please log in." }, { status: 401 }) };
  return { supabase, user };
}

/**
 * The phone app sends its push token (Apple on iPhone, Firebase on Android) after the member allows notifications. The token
 * belongs to whoever is signed in on that phone now (server only table, see migration 0038).
 */
export async function POST(request: NextRequest) {
  const w = await who(request);
  if (w.error) return w.error;
  const b = (await request.json().catch(() => ({}))) as { token?: unknown };
  if (!isApnsToken(b.token) && !isFcmToken(b.token))
    return NextResponse.json({ error: "Bad request." }, { status: 400 });
  const platform = pushPlatformOf(b.token);
  // Apple tokens are hex (stored lowercase); Android tokens are case-sensitive.
  const token = platform === "ios" ? b.token.toLowerCase() : b.token;
  const db = createAdminSupabase();
  const { error } = await db.from("native_push_tokens").upsert(
    {
      token,
      user_id: w.user.id,
      platform,
      last_seen_at: new Date().toISOString(),
    },
    { onConflict: "token" },
  );
  if (error) return NextResponse.json({ error: "Could not save." }, { status: 500 });
  // Allowing notifications on the phone means she wants push.
  await w.supabase
    .from("notification_preferences")
    .upsert({ user_id: w.user.id, push: true }, { onConflict: "user_id" });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(PUSH_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return res;
}

/** Stops notifications on this phone. */
export async function DELETE(request: NextRequest) {
  const w = await who(request);
  if (w.error) return w.error;
  const token = request.cookies.get(PUSH_COOKIE)?.value;
  if (token)
    await createAdminSupabase()
      .from("native_push_tokens")
      .delete()
      .eq("token", token)
      .eq("user_id", w.user.id);
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(PUSH_COOKIE);
  return res;
}
