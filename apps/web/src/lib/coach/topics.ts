import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import * as z from "zod/v4";
import { COACH_TOPICS, cleanTheme, coachTopic, type CoachTopic } from "@ck/core";
import type { createAdminSupabase } from "@/lib/supabase/admin";

type Db = ReturnType<typeof createAdminSupabase>;

/** A small, fast model is plenty for sorting; change it in Vercel without a code change. */
export const topicModel = () =>
  process.env.ANTHROPIC_COACH_TOPIC_MODEL || "claude-haiku-5-5";

const Sorted = z.object({
  topic: z.enum(COACH_TOPICS.map((t) => t.key) as [CoachTopic, ...CoachTopic[]]),
  theme: z.string(),
  safety: z.boolean(),
  unsure: z.boolean(),
});
export type SortedQuestion = {
  topic: CoachTopic;
  theme: string;
  safety: boolean;
  unsure: boolean;
};

const SYSTEM = `You sort questions that women ask "Ask Coach", the AI coach in the Chardikala Fitness app, so the coaching team can see what members need.

Topics (pick exactly one):
${COACH_TOPICS.map((t) => `- ${t.key}: ${t.label} (${t.hint})`).join("\n")}

"theme": 3 to 8 plain English words naming the question itself, so the same question asked in different words gets the same theme. Write it as a short noun phrase in sentence case, no names, no numbers about her body, no punctuation at the end, for example "Roti portions at dinner", "Knee pain during lunges", "Protein for vegetarians", "Getting the member trainings". If one of the existing themes fits, reuse it exactly.

"safety": true when the question involves pain, an injury, pregnancy or recent birth, a medical condition, medication, an eating disorder or self-harm.
"unsure": true when Coach's answer says it does not know, cannot help, or sends her to a person instead of answering.`;

/** Sorts one question (with Coach's answer). Never throws; returns null if it could not. */
export async function sortQuestion(
  question: string,
  answer: string,
  knownThemes: string[] = [],
): Promise<SortedQuestion | null> {
  if (!process.env.ANTHROPIC_API_KEY || !question.trim()) return null;
  try {
    const client = new Anthropic({ maxRetries: 1, timeout: 20_000 });
    const res = await client.beta.messages.create({
      model: topicModel(),
      max_tokens: 400,
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `Existing themes: ${knownThemes.slice(0, 60).join(" | ") || "none yet"}\n\nQuestion:\n${question.slice(0, 1500)}\n\nCoach's answer:\n${answer.slice(0, 1500)}`,
        },
      ],
      output_config: { format: betaZodOutputFormat(Sorted) },
    });
    if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens") return null;
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const parsed = Sorted.safeParse(JSON.parse(text));
    if (!parsed.success) return null;
    return {
      topic: coachTopic(parsed.data.topic),
      theme: cleanTheme(parsed.data.theme),
      safety: parsed.data.safety,
      unsure: parsed.data.unsure,
    };
  } catch (e) {
    console.error(
      "coach topic sort",
      e instanceof Anthropic.APIError ? e.status : (e as Error).name,
    );
    return null;
  }
}

/** The most used themes lately, offered to the model so wording stays consistent. */
export async function recentThemes(db: Db): Promise<string[]> {
  const { data } = await db
    .from("coach_messages")
    .select("theme")
    .eq("role", "user")
    .not("theme", "is", null)
    .order("created_at", { ascending: false })
    .limit(400);
  const count = new Map<string, number>();
  for (const r of (data ?? []) as { theme: string }[])
    count.set(r.theme, (count.get(r.theme) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
}

/** Sorts one saved question row and stores the result. Safe to call twice. */
export async function sortSavedQuestion(
  db: Db,
  messageId: string,
  question: string,
  answer: string,
  themes?: string[],
) {
  const s = await sortQuestion(question, answer, themes ?? (await recentThemes(db)));
  if (!s) return false;
  const { error } = await db
    .from("coach_messages")
    .update({
      topic: s.topic,
      theme: s.theme || null,
      safety: s.safety,
      unsure: s.unsure,
      sorted_at: new Date().toISOString(),
    })
    .eq("id", messageId);
  return !error;
}

/** Sorts older questions that have no topic yet (newest first). Returns how many it sorted. */
export async function sortBacklog(
  db: Db,
  limit = 60,
): Promise<{ sorted: number; left: number }> {
  const { data, error } = await db
    .from("coach_messages")
    .select("id,conversation_id,content,created_at")
    .eq("role", "user")
    .is("sorted_at", null)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return { sorted: 0, left: 0 };
  const rows = (data ?? []) as {
    id: string;
    conversation_id: string;
    content: string;
    created_at: string;
  }[];
  const themes = await recentThemes(db);
  let sorted = 0;
  for (let i = 0; i < rows.length; i += 6) {
    const batch = rows.slice(i, i + 6);
    const done = await Promise.all(
      batch.map(async (q) => {
        const { data: a } = await db
          .from("coach_messages")
          .select("content")
          .eq("conversation_id", q.conversation_id)
          .eq("role", "assistant")
          .gt("created_at", q.created_at)
          .order("created_at")
          .limit(1);
        const answer = ((a ?? [])[0] as { content: string } | undefined)?.content ?? "";
        return sortSavedQuestion(db, q.id, q.content, answer, themes);
      }),
    );
    sorted += done.filter(Boolean).length;
  }
  const { count } = await db
    .from("coach_messages")
    .select("*", { count: "exact", head: true })
    .eq("role", "user")
    .is("sorted_at", null);
  return { sorted, left: count ?? 0 };
}
