import { NextResponse, type NextRequest } from "next/server";
import { recordSiteCheck } from "@/lib/site-health";

export const dynamic = "force-dynamic";

/**
 * The GitHub "Check after update" job reports its result here. It uses the VIDEO_JOB_SECRET that is
 * already the same in GitHub and Vercel (no new secret to set up).
 */
export async function POST(request: NextRequest) {
  const s = process.env.VIDEO_JOB_SECRET;
  if (!s || request.headers.get("authorization") !== `Bearer ${s}`)
    return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b || typeof b.ok !== "boolean")
    return NextResponse.json({ error: "Bad report." }, { status: 400 });
  const text = (v: unknown, max: number) =>
    typeof v === "string" ? v.slice(0, max) : "";
  const url = text(b.url, 300);
  await recordSiteCheck({
    at: new Date().toISOString(),
    ok: b.ok,
    sha: text(b.sha, 12).replace(/[^0-9a-f]/gi, ""),
    summary: text(b.summary, 400),
    url: /^https:\/\/github\.com\//.test(url) ? url : "",
  });
  return NextResponse.json({ ok: true });
}
