import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import * as z from "zod/v4";
import {
  dayKey,
  guidesBlock,
  mondayOf,
  parseSteps,
  questionKey,
  readReview,
  reviewSummary,
  weeklyPlanDue,
  type Correction,
  type WeeklyReview,
} from "@ck/core";
import { loadGuides } from "@/lib/knowledge";
import type { createAdminSupabase } from "@/lib/supabase/admin";
import { ASSISTANT_GUIDE } from "./guide.generated";
import { loadStyle } from "./inbox";
import { loadAssistantSettings } from "./settings";

type Db = ReturnType<typeof createAdminSupabase>;
const TZ = "America/Vancouver";
const MAX_CORRECTIONS = 60;

export type FeedbackKind =
  "helpful" | "wrong" | "question" | "guide_helpful" | "guide_change";

export interface Feedback {
  id: string;
  kind: FeedbackKind;
  status: "open" | "approved" | "dismissed" | "logged";
  question: string;
  answer: string;
  note: string;
  guide: string | null;
  suggestion: { title: string; steps: string[] } | null;
  times: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

const COLS =
  "id,kind,status,question,answer,note,guide,suggestion,times,created_by,created_at,updated_at";

/** Corrections the owners approved; part of every answer. Empty before SQL 0055. */
export async function loadCorrections(db: Db): Promise<Correction[]> {
  const { data } = await db
    .from("assistant_feedback")
    .select("question,note")
    .eq("kind", "wrong")
    .eq("status", "approved")
    .order("decided_at", { ascending: false })
    .limit(MAX_CORRECTIONS);
  return ((data ?? []) as Correction[]).reverse();
}

/** Everything waiting for an owner: corrections, guide changes and questions without an answer. */
export async function loadWaiting(db: Db): Promise<Feedback[]> {
  const { data } = await db
    .from("assistant_feedback")
    .select(COLS)
    .eq("status", "open")
    .order("updated_at", { ascending: false })
    .limit(200);
  return (data ?? []) as Feedback[];
}

export async function loadLearned(db: Db): Promise<Feedback[]> {
  const { data } = await db
    .from("assistant_feedback")
    .select(COLS)
    .eq("kind", "wrong")
    .eq("status", "approved")
    .order("decided_at", { ascending: false })
    .limit(MAX_CORRECTIONS);
  return (data ?? []) as Feedback[];
}

export async function waitingCount(db: Db): Promise<number> {
  const { count } = await db
    .from("assistant_feedback")
    .select("id", { count: "exact", head: true })
    .eq("status", "open");
  return count ?? 0;
}

/** Saves a rating, a correction or a change asked for on a guide. */
export async function saveFeedback(
  db: Db,
  by: string,
  f: {
    kind: Exclude<FeedbackKind, "question">;
    question?: string;
    answer?: string;
    note?: string;
    guide?: string | null;
  },
): Promise<boolean> {
  const note = (f.note ?? "").trim().slice(0, 1500);
  const { error } = await db.from("assistant_feedback").insert({
    kind: f.kind,
    // Ratings are only counted; a correction or a change waits for an owner.
    status: note && (f.kind === "wrong" || f.kind === "guide_change") ? "open" : "logged",
    question: (f.question ?? "").trim().slice(0, 600),
    answer: (f.answer ?? "").trim().slice(0, 3000),
    note,
    guide: f.guide ?? null,
    created_by: by,
  });
  if (error) console.error("assistant feedback", error.message);
  return !error;
}

/** A question the Assistant could not answer. The same question again only raises the count. */
export async function saveQuestion(db: Db, by: string, question: string) {
  const q = question.replace(/\s+/g, " ").trim().slice(0, 400);
  const key = questionKey(q);
  if (!key) return;
  const { data } = await db
    .from("assistant_feedback")
    .select("id,times")
    .eq("kind", "question")
    .eq("status", "open")
    .eq("question_key", key)
    .maybeSingle();
  const row = data as { id: string; times: number } | null;
  const { error } = row
    ? await db
        .from("assistant_feedback")
        .update({ times: row.times + 1, updated_at: new Date().toISOString() })
        .eq("id", row.id)
    : await db
        .from("assistant_feedback")
        .insert({ kind: "question", question: q, question_key: key, created_by: by });
  if (error) console.error("assistant question", error.message);
}

export async function loadReviews(db: Db, limit = 8): Promise<WeeklyReview[]> {
  const { data } = await db
    .from("assistant_reviews")
    .select("week,body")
    .order("week", { ascending: false })
    .limit(limit);
  return ((data ?? []) as { week: string; body: Record<string, unknown> }[])
    .map((r) => readReview({ ...r.body, week: r.week }))
    .filter((r): r is WeeklyReview => r !== null);
}

const Review = z.object({
  summary: z.string(),
  guides: z.array(
    z.object({ id: z.string(), title: z.string(), steps: z.array(z.string()) }),
  ),
});

const RULES = `You are the CK Admin assistant of CK Fitness looking back at your own week, so the owners can help you get better.
You get: how staff rated your answers, the answers marked "not right" with what they should have said, and questions you could not answer. The staff guides and the project's own documents follow.
Return:
- summary: 2 or 3 short, plain sentences: what went well, what you got wrong and what to fix first. Use only the numbers and facts given. No hype, no exclamation marks, no names of members.
- guides: for each unanswered question that the documents DO answer, a short how-to guide: the question's id, a title that starts with a verb, and 2 to 6 steps in plain words naming the exact pages and buttons the documents name. Leave a question out when the documents do not clearly answer it. Never guess a price, a policy or a button. An owner checks every guide before anyone sees it.`;

/** Looks back at the last 7 days, scores itself, and drafts guides for questions it missed. */
export async function buildWeeklyReview(db: Db, now = new Date()): Promise<WeeklyReview> {
  const since = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const week = mondayOf(dayKey(now, TZ));
  const [{ data: rows }, { count: learned }, waiting, style] = await Promise.all([
    db
      .from("assistant_feedback")
      .select("kind,question,answer,note")
      .in("kind", ["helpful", "wrong"])
      .gte("created_at", since)
      .limit(500),
    db
      .from("assistant_feedback")
      .select("id", { count: "exact", head: true })
      .eq("status", "approved")
      .gte("decided_at", since),
    loadWaiting(db),
    loadStyle(db).catch(() => []),
  ]);
  const rated = (rows ?? []) as Pick<Feedback, "kind" | "question" | "answer" | "note">[];
  const questions = waiting.filter((w) => w.kind === "question");
  const r: WeeklyReview = {
    week,
    made_at: now.toISOString(),
    helpful: rated.filter((x) => x.kind === "helpful").length,
    wrong: rated.filter((x) => x.kind === "wrong").length,
    unanswered: questions.filter((x) => x.created_at >= since).length,
    learned: learned ?? 0,
    edits: style.filter((e) => e.at >= since).length,
    suggested: 0,
    summary: "",
  };
  r.summary = reviewSummary(r);
  const open = questions.filter((x) => !x.suggestion).slice(0, 12);
  if (process.env.ANTHROPIC_API_KEY && (rated.length || open.length)) {
    try {
      const client = new Anthropic({ maxRetries: 1, timeout: 60_000 });
      const res = await client.beta.messages.create({
        model: process.env.ANTHROPIC_ASSISTANT_MODEL || "claude-sonnet-5-5",
        max_tokens: 4000,
        system: [
          { type: "text", text: RULES },
          {
            type: "text",
            text: `${guidesBlock(await loadGuides())}\n\n${ASSISTANT_GUIDE}`,
          },
        ],
        messages: [
          {
            role: "user",
            content: JSON.stringify(
              {
                ratings: { helpful: r.helpful, not_right: r.wrong },
                things_learned: r.learned,
                drafts_the_owners_changed: r.edits,
                not_right: rated
                  .filter((x) => x.kind === "wrong")
                  .slice(0, 20)
                  .map((x) => ({
                    asked: x.question,
                    you_said: x.answer.slice(0, 600),
                    should_have_said: x.note,
                  })),
                unanswered: open.map((x) => ({
                  id: x.id,
                  question: x.question,
                  times: x.times,
                })),
              },
              null,
              1,
            ),
          },
        ],
        output_config: { effort: "low", format: betaZodOutputFormat(Review) },
      });
      if (res.stop_reason !== "refusal" && res.stop_reason !== "max_tokens") {
        const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
        const parsed = Review.safeParse(JSON.parse(text));
        if (parsed.success) {
          r.summary = parsed.data.summary.trim().slice(0, 1200) || r.summary;
          for (const g of parsed.data.guides) {
            const steps = parseSteps(g.steps.join("\n"));
            if (!steps.length || !open.some((o) => o.id === g.id)) continue;
            await db
              .from("assistant_feedback")
              .update({ suggestion: { title: g.title.trim().slice(0, 140), steps } })
              .eq("id", g.id);
            r.suggested++;
          }
        }
      }
    } catch (e) {
      console.error(
        "weekly review",
        e instanceof Anthropic.APIError ? e.status : (e as Error).name,
      );
    }
  }
  const { week: _week, ...body } = r;
  void _week;
  const { error } = await db
    .from("assistant_reviews")
    .upsert({ week, body, created_at: now.toISOString() }, { onConflict: "week" });
  if (error) console.error("weekly review save", error.message);
  return r;
}

/** Mondays, with the weekly plan's hour: one self-review a week (from the 5-minute campaigns job). */
export async function runWeeklyReview(db: Db, now = new Date()): Promise<boolean> {
  const today = dayKey(now, TZ);
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: TZ,
      hour: "numeric",
      hourCycle: "h23",
    }).format(now),
  );
  const s = await loadAssistantSettings(db);
  const { data, error } = await db
    .from("assistant_reviews")
    .select("week")
    .order("week", { ascending: false })
    .limit(1);
  // Before SQL 0055 there is nowhere to keep it.
  if (error) return false;
  const last = ((data ?? []) as { week: string }[])[0]?.week ?? null;
  if (!weeklyPlanDue({ ...s, weekly_plan: true }, last, today, hour)) return false;
  // Claim the week first so two runs never both make it.
  const { error: taken } = await db
    .from("assistant_reviews")
    .insert({ week: mondayOf(today) });
  if (taken) return false;
  await buildWeeklyReview(db, now);
  return true;
}
