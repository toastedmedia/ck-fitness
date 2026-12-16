import { NextResponse, type NextRequest } from "next/server";
import { briefingLine } from "@ck/core";
import { OPS, requireStaff } from "@/lib/admin";
import { loadInbox } from "@/lib/assistant/inbox";

export const dynamic = "force-dynamic";

/** What arrived since the owner last opened the assistant (counts only, for the little briefing). */
export async function GET(request: NextRequest) {
  const { db } = await requireStaff(OPS);
  const raw = Date.parse(request.nextUrl.searchParams.get("since") ?? "");
  const floor = Date.now() - 14 * 86_400_000;
  const since = new Date(
    Number.isNaN(raw) ? Date.now() - 86_400_000 : Math.max(raw, floor),
  );
  const iso = since.toISOString();
  const head = { count: "exact" as const, head: true };
  const [signups, leads, help, bookings, inbox] = await Promise.all([
    db.from("profiles").select("*", head).gte("created_at", iso),
    // App sign-ups also become leads; count only enquiries that came from elsewhere.
    db.from("crm_contacts").select("*", head).gte("created_at", iso).neq("source", "app"),
    db
      .from("support_requests")
      .select("*", head)
      .gte("created_at", iso)
      .eq("status", "open"),
    db.from("bookings").select("*", head).gte("created_at", iso).eq("status", "booked"),
    loadInbox(db).catch(() => []),
  ]);
  const counts = {
    signups: signups.count ?? 0,
    leads: leads.count ?? 0,
    help: help.count ?? 0,
    bookings: bookings.count ?? 0,
  };
  return NextResponse.json({
    line: briefingLine(counts),
    hours: Math.max(1, Math.ceil((Date.now() - since.getTime()) / 3_600_000)),
    ...counts,
    ready: inbox.filter((i) => i.state === "pending").length,
  });
}
