import { NextResponse, type NextRequest } from "next/server";
import { isSameOrigin } from "@/lib/same-origin";
import { track } from "@/lib/events";
import { deleteAccount } from "@/lib/account-delete";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Permanently deletes the signed-in member. Related rows are removed by database cascade. */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request))
    return NextResponse.json({ error: "Bad request." }, { status: 403 });
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return NextResponse.redirect(new URL("/login", request.url), { status: 303 });

  const form = await request.formData();
  if (
    String(form.get("confirm") ?? "")
      .trim()
      .toUpperCase() !== "DELETE"
  ) {
    return NextResponse.redirect(new URL("/profile/delete?error=confirm", request.url), {
      status: 303,
    });
  }
  const result = await deleteAccount(user.id);
  if (result === "billing")
    // Do not delete while billing might continue: ask her to cancel in the billing portal instead.
    return NextResponse.redirect(new URL("/profile/delete?error=billing", request.url), {
      status: 303,
    });
  if (result === "error")
    return NextResponse.redirect(new URL("/profile/delete?error=delete", request.url), {
      status: 303,
    });
  await track(null, "account_deleted");
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL("/?deleted=1", request.url), { status: 303 });
}
