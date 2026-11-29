import { NextResponse, type NextRequest } from "next/server";
import { PUSH_COOKIE } from "@/lib/push";
import { isSameOrigin } from "@/lib/same-origin";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request))
    return NextResponse.json({ error: "Bad request." }, { status: 403 });
  const supabase = await createServerSupabase();
  // The next person to sign in on this phone must not get her notifications.
  const pushToken = request.cookies.get(PUSH_COOKIE)?.value;
  if (pushToken) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user)
      await createAdminSupabase()
        .from("native_push_tokens")
        .delete()
        .eq("token", pushToken)
        .eq("user_id", user.id);
  }
  await supabase.auth.signOut();
  const res = NextResponse.redirect(new URL("/", request.url), { status: 303 });
  if (pushToken) res.cookies.delete(PUSH_COOKIE);
  return res;
}
