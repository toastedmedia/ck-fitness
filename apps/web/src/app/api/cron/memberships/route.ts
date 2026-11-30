import { NextResponse, type NextRequest } from "next/server";
import { cronGuard } from "@/lib/cron";
import { reconcileMemberships } from "@/lib/stripe";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Every 5 minutes: the 3-day rule for failed payments, and payments waiting for an account. */
export async function GET(request: NextRequest) {
  const denied = cronGuard(request);
  if (denied) return denied;
  if (!process.env.STRIPE_SECRET_KEY) return NextResponse.json({ skipped: true });
  return NextResponse.json(await reconcileMemberships());
}
