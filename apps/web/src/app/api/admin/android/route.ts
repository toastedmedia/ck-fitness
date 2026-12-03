import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/admin";
import { playbackLink, r2Configured } from "@/lib/r2";

export const dynamic = "force-dynamic";

/** Staff only: a 15-minute download link for the Android test app (built by GitHub, kept in R2). */
export async function GET() {
  await requireStaff(["owner", "admin", "coach", "content_manager", "support"]);
  if (!r2Configured())
    return NextResponse.json({ error: "Storage is not set up." }, { status: 503 });
  const url = await playbackLink("android/ck-fitness-android-test.apk", 15 * 60);
  return NextResponse.redirect(url, 302);
}
