import { sortSavedQuestion } from "@/lib/coach/topics";
import { NextResponse, type NextRequest } from "next/server";
import {
  cleanQuestion,
  conversationTitle,
  COACH_HISTORY,
  COACH_PHOTO_MAX,
} from "@ck/core";
import { runCoach } from "@/lib/coach/agent";
import { coachGate } from "@/lib/coach/access";
import { track } from "@/lib/events";
import { isInternalPath, isSameOrigin } from "@/lib/same-origin";
import { createAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const json = (status: number, error: string, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ error, ...extra }, { status });

/** Ask Coach: one question in, the answer streamed back as lines of JSON. */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return json(403, "Not allowed.");
  const gate = await coachGate();
  if (gate.access !== "open") return json(403, "Ask Coach is part of CK Membership.");
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  // Photos: JPEG data shrunk in the browser; at most 3, about 1.5 MB each. Never stored.
  const images = (Array.isArray(body.images) ? body.images : [])
    .filter((x): x is string => typeof x === "string" && /^[A-Za-z0-9+/=]+$/.test(x))
    .slice(0, COACH_PHOTO_MAX);
  if (images.some((x) => x.length > 2_000_000))
    return json(413, "That photo is too big. Please try another one.");
  const question =
    cleanQuestion(body.question) ??
    (images.length
      ? "Here are my photos. What do you see, and what should I work on?"
      : null);
  if (!question) return json(400, "Please type a question.");
  const page =
    typeof body.page === "string" && isInternalPath(body.page)
      ? body.page.slice(0, 200)
      : null;

  const db = createAdminSupabase();
  const uid = gate.user.id;
  const { data: consent } = await db
    .from("coach_consents")
    .select("agreed_at")
    .eq("user_id", uid)
    .maybeSingle();
  if (!consent) return json(403, "consent", { consent: true });

  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { count } = await db
    .from("coach_messages")
    .select("id", { count: "exact", head: true })
    .eq("user_id", uid)
    .eq("role", "user")
    .gte("created_at", since);
  const staff = gate.viewer.staffRoles.length > 0;
  if (!staff && (count ?? 0) >= gate.settings.dailyLimit)
    return json(
      429,
      `You've asked ${gate.settings.dailyLimit} questions in the last 24 hours. Coach will be ready again soon.`,
    );

  // Her conversation, or a new one.
  let conversationId =
    typeof body.conversationId === "string" ? body.conversationId : null;
  let history: { role: "user" | "assistant"; content: string }[] = [];
  if (conversationId) {
    const { data: convo } = await db
      .from("coach_conversations")
      .select("id")
      .eq("id", conversationId)
      .eq("user_id", uid)
      .maybeSingle();
    if (!convo) conversationId = null;
    else {
      const { data } = await db
        .from("coach_messages")
        .select("role,content")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: false })
        .limit(COACH_HISTORY);
      history = ((data ?? []) as typeof history).reverse().filter((m) => m.content);
    }
  }
  if (!conversationId) {
    const { data, error } = await db
      .from("coach_conversations")
      .insert({ user_id: uid, title: conversationTitle(question) })
      .select("id")
      .single();
    if (error) return json(500, "Could not start a chat. Please try again.");
    conversationId = data.id as string;
  }
  const { data: asked } = await db
    .from("coach_messages")
    .insert({
      conversation_id: conversationId,
      user_id: uid,
      role: "user",
      content: images.length
        ? `${question}\n[Shared ${images.length} photo${images.length > 1 ? "s" : ""}]`
        : question,
      page,
    })
    .select("id")
    .single();
  const askedId = (asked as { id: string } | null)?.id ?? null;
  await track(uid, "ask_coach_question", { page, photos: images.length });

  const encoder = new TextEncoder();
  const convoId = conversationId;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (o: unknown) =>
        controller.enqueue(encoder.encode(`${JSON.stringify(o)}\n`));
      send({ t: "start", conversationId: convoId });
      try {
        for await (const ev of runCoach({
          userId: uid,
          viewer: gate.viewer,
          tz: gate.tz,
          today: gate.today,
          page,
          history,
          question,
          images,
          app: gate,
        })) {
          if (ev.t === "final") {
            const { data: saved } = await db
              .from("coach_messages")
              .insert({
                conversation_id: convoId,
                user_id: uid,
                role: "assistant",
                content: ev.text,
                tools: ev.tools,
                model: ev.model,
                input_tokens:
                  ev.usage.input_tokens +
                  ev.usage.cache_read_input_tokens +
                  ev.usage.cache_creation_input_tokens,
                output_tokens: ev.usage.output_tokens,
                cost_usd: ev.usage.cost_usd,
              })
              .select("id")
              .single();
            await db
              .from("coach_conversations")
              .update({ updated_at: new Date().toISOString() })
              .eq("id", convoId);
            send({ t: "done", id: saved?.id ?? null, conversationId: convoId });
            // Sort the question into a topic for Admin -> Ask Coach (after she has her answer).
            if (askedId)
              await sortSavedQuestion(db, askedId, question, ev.text).catch(() => false);
          } else send(ev);
        }
      } catch (e) {
        console.error("ask coach stream", (e as Error).message);
        send({ t: "error", text: "Coach could not answer just now. Please try again." });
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
