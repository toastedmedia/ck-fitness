import { NextResponse, type NextRequest } from "next/server";
import { learnFromChats } from "@/lib/coach/learn";
import { cronGuard } from "@/lib/cron";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Mondays (about 9 am Vancouver): Ask Coach reviews the past week's chats and stores suggestions
 * for the owners in Admin -> Ask Coach. Nothing reaches members until a person approves it.
 */
export async function GET(request: NextRequest) {
  const denied = cronGuard(request);
  if (denied) return denied;
  const result = await learnFromChats(7);
  return NextResponse.json(result, { status: result.ok ? 200 : 500 });
}
