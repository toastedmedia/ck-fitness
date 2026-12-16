import { NextResponse, type NextRequest } from "next/server";
import { cleanAssistantHistory } from "@ck/core";
import { ALL_STAFF, OPS, requireStaff } from "@/lib/admin";
import { runAssistant } from "@/lib/assistant/agent";
import { isSameOrigin } from "@/lib/same-origin";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Admin assistant: one request in, the answer (and any cards to tap) streamed back as JSON lines. */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request))
    return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  const { user, db, roles } = await requireStaff(ALL_STAFF);
  const full = roles.some((r) => OPS.includes(r));
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const question = String(body.question ?? "")
    .trim()
    .slice(0, 4000);
  if (!question) return NextResponse.json({ error: "Type a request." }, { status: 400 });
  const history = cleanAssistantHistory(body.history);
  const { data: me } = await db
    .from("profiles")
    .select("first_name")
    .eq("user_id", user.id)
    .maybeSingle();

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (o: unknown) =>
        controller.enqueue(encoder.encode(`${JSON.stringify(o)}\n`));
      try {
        for await (const ev of runAssistant({
          db,
          actor: user.id,
          actorName:
            (me as { first_name: string | null } | null)?.first_name ||
            (full ? "an owner" : "a staff member"),
          roles,
          full,
          history,
          question,
        }))
          send(ev);
      } catch (e) {
        console.error("admin assistant stream", (e as Error).message);
        send({
          t: "error",
          text: "The assistant could not answer just now. Please try again.",
        });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
      "x-accel-buffering": "no",
    },
  });
}
