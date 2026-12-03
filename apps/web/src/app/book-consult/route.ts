import { NextResponse } from "next/server";

/**
 * Ask Coach links here for the free 15-minute consultation with Coach Chanveer. It opens the
 * booking page on the website (in the phone app it opens in the browser), tagged for tracking.
 */
export function GET() {
  return NextResponse.redirect(
    "https://chardikalafitness.com/consult?utm_source=app&utm_medium=ask_coach&utm_campaign=ask_coach_consult",
    302,
  );
}
