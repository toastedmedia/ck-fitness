import "server-only";
import { redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";

/** Returns the signed-in user or sends the visitor to the login page. */
export async function requireUser() {
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

/** Only allow redirects to paths inside this app. */
export function safeNext(next: string | null | undefined, fallback = "/home"): string {
  // Browsers read "/\evil.com" like "//evil.com" (another site), so backslashes and control
  // characters are refused too.
  if (
    !next ||
    !next.startsWith("/") ||
    next.startsWith("//") ||
    /[\\\u0000-\u001f]/.test(next)
  )
    return fallback;
  return next;
}
