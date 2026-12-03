import { NextResponse, type NextRequest } from "next/server";
import { sendDueCheckIns } from "@/lib/coach/checkins";
import { cronGuard } from "@/lib/cron";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Every 15 minutes: send the personal check-ins Ask Coach scheduled for members (with their OK). */
export async function GET(request: NextRequest) {
  const denied = cronGuard(request);
  if (denied) return denied;
  return NextResponse.json(await sendDueCheckIns());
}
