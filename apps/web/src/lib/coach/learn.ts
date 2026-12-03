import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import * as z from "zod/v4";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { coachConfigured } from "./agent";
import { getCoachKnowledge } from "./knowledge";
import { COACH_RULES } from "./prompt";

/** The model that reviews the coach's week (slower and more careful than the chat model). */
const reviewModel = () => process.env.ANTHROPIC_COACH_REVIEW_MODEL || "claude-opus-5-5";

const Review = z.object({
  suggestions: z.array(
    z.object({
      kind: z.enum(["knowledge", "content_idea", "insight"]),
      title: z.string(),
      body: z.string(),
      reason: z.string(),
    }),
  ),
});

const REVIEW_PROMPT = `You review the AI coach of the Chardikala Fitness app (CK Fitness, a women's strength coaching studio in Surrey, BC) so it gets better every week. You get the coach's rules, the owners' current coaching notes, and recent member conversations, including answers members marked "not helpful" with their notes.

Propose at most 8 suggestions, best first, as JSON:
- kind "knowledge": a coaching note the owners can approve, written as an instruction or fact for the coach (for example how CK wants a topic handled, a correction to a wrong or weak answer, a CK fact the coach did not know). "title" is short; "body" is the exact note (under 120 words). Only propose what the conversations show is needed. Never duplicate an existing note. Never invent CK facts (prices, schedules, policies): if a fact is missing, propose that the owners write it, saying what to fill in.
- kind "content_idea": a training, lesson, meal plan or guide members keep asking for that CK does not have yet.
- kind "insight": a short pattern the owners should know (what members struggle with, common worries).
"reason" says which conversations led to it (no member names). Use plain English. Return an empty list if nothing is worth changing.`;

export interface LearnResult {
  ok: boolean;
  added: number;
  reviewed: number;
  error?: string;
}

/**
 * The learning loop: read recent chats (unhelpful ones first), ask a careful model what the coach
 * should learn, and store its proposals for the owners to approve in Admin -> Ask Coach.
 * Nothing changes what members see until a person approves it.
 */
export async function learnFromChats(days = 7): Promise<LearnResult> {
  if (!coachConfigured())
    return { ok: false, added: 0, reviewed: 0, error: "No API key." };
  const db = createAdminSupabase();
  const since = new Date(Date.now() - days * 86400_000).toISOString();
  const { data: rows } = await db
    .from("coach_messages")
    .select("conversation_id,role,content,feedback,feedback_note,created_at")
    .gte("created_at", since)
    .order("created_at")
    .limit(2000);
  const msgs = (rows ?? []) as {
    conversation_id: string;
    role: string;
    content: string;
    feedback: number | null;
    feedback_note: string | null;
  }[];
  if (!msgs.length) return { ok: true, added: 0, reviewed: 0 };

  const byConvo = new Map<string, typeof msgs>();
  for (const m of msgs) {
    const list = byConvo.get(m.conversation_id) ?? [];
    list.push(m);
    byConvo.set(m.conversation_id, list);
  }
  // Unhelpful chats first, then helpful ones, then the rest; about 60k characters in all.
  const rank = (list: typeof msgs) =>
    list.some((m) => m.feedback === -1) ? 0 : list.some((m) => m.feedback === 1) ? 1 : 2;
  const convos = [...byConvo.values()].sort((a, b) => rank(a) - rank(b));
  let budget = 60_000;
  const parts: string[] = [];
  for (const [i, list] of convos.entries()) {
    const text = list
      .map((m) => {
        const fb =
          m.feedback === -1
            ? ` [MARKED NOT HELPFUL${m.feedback_note ? `: "${m.feedback_note}"` : ""}]`
            : m.feedback === 1
              ? " [marked helpful]"
              : "";
        return `${m.role === "user" ? "Member" : "Coach"}: ${m.content.slice(0, 1500)}${fb}`;
      })
      .join("\n");
    if (text.length > budget) break;
    budget -= text.length;
    parts.push(`--- Conversation ${i + 1} ---\n${text}`);
  }

  const knowledge = await getCoachKnowledge();
  const notes = knowledge.notes.length
    ? knowledge.notes.map((n) => `- ${n.title}: ${n.body}`).join("\n")
    : "(none yet)";
  const trainings = knowledge.data.programs
    .map((p) => `- ${p.title}${p.published ? "" : " (draft)"}`)
    .join("\n");

  try {
    const client = new Anthropic({ maxRetries: 1, timeout: 240_000 });
    const res = await client.beta.messages.create({
      model: reviewModel(),
      max_tokens: 16_000,
      system: REVIEW_PROMPT,
      messages: [
        {
          role: "user",
          content: `COACH RULES:\n${COACH_RULES}\n\nCURRENT COACHING NOTES:\n${notes}\n\nCK TRAININGS:\n${trainings}\n\nRECENT CONVERSATIONS (last ${days} days):\n${parts.join("\n\n")}`,
        },
      ],
      output_config: { effort: "high", format: betaZodOutputFormat(Review) },
    });
    if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens")
      return {
        ok: false,
        added: 0,
        reviewed: parts.length,
        error: `Stopped: ${res.stop_reason}`,
      };
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const parsed = Review.safeParse(JSON.parse(text));
    if (!parsed.success)
      return { ok: false, added: 0, reviewed: parts.length, error: "Unreadable review." };
    const rowsToAdd = parsed.data.suggestions.slice(0, 8).map((s) => ({
      kind: s.kind,
      title: s.title.slice(0, 120),
      body: s.body.slice(0, 4000),
      reason: s.reason.slice(0, 1000),
    }));
    if (rowsToAdd.length) await db.from("coach_suggestions").insert(rowsToAdd);
    return { ok: true, added: rowsToAdd.length, reviewed: parts.length };
  } catch (e) {
    const detail =
      e instanceof Anthropic.APIError
        ? `${e.status}: ${e.message}`
        : (e as Error).message;
    console.error("coach learn failed", detail);
    return { ok: false, added: 0, reviewed: parts.length, error: detail.slice(0, 300) };
  }
}
