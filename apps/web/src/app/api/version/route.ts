import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Which update is live (the automatic check waits for this to match the new commit). */
export function GET() {
  return NextResponse.json(
    { commit: process.env.VERCEL_GIT_COMMIT_SHA ?? null },
    { headers: { "cache-control": "no-store" } },
  );
}
