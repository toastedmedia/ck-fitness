import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import * as z from "zod/v4";
import {
  COACH_MEMORY_MAX,
  addDays,
  bodyNumbers,
  cleanFact,
  currentPlan,
  effectiveDiet,
  programStatus,
  searchLessons,
  type Viewer,
} from "@ck/core";
import { queueCrm } from "@/lib/events";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { alertTeam } from "@/lib/support-alert";
import type { CoachKnowledge } from "./knowledge";
import { canOpenProgram, type MemberFacts } from "./member";

export interface ToolContext {
  knowledge: CoachKnowledge;
  member: MemberFacts;
  viewer: Viewer;
  /** Set once she has been handed to a person in this answer, so it happens only once. */
  handedOver?: boolean;
}

/** Short status lines shown in the chat while a tool runs. */
export const TOOL_STATUS: Record<string, string> = {
  search_trainings: "Searching CK trainings",
  get_training: "Opening the training",
  get_lesson: "Reading the lesson",
  get_my_progress: "Checking your progress",
  body_numbers: "Working out your numbers",
  get_meal_plan: "Opening your meal plan",
  remember_about_member: "Saving that for next time",
  request_human_coach: "Letting your CK coach know",
};

const schemas = {
  search_trainings: z.object({ query: z.string().min(1).max(200) }),
  get_training: z.object({ slug: z.string().min(1).max(120) }),
  get_lesson: z.object({ lesson_id: z.string().min(1).max(60) }),
  get_my_progress: z.object({ days: z.number().int().min(1).max(180).optional() }),
  body_numbers: z.object({
    weight_kg: z.number().min(35).max(300).optional(),
    activity: z.enum(["seated", "light", "active", "very"]).optional(),
  }),
  get_meal_plan: z.object({}),
  remember_about_member: z.object({ fact: z.string().min(1).max(300) }),
  request_human_coach: z.object({
    summary: z.string().min(1).max(1500),
    topic: z.enum(["coaching", "help", "other"]).optional(),
  }),
};
export type ToolName = keyof typeof schemas;

export const COACH_TOOLS: Anthropic.Tool[] = [
  {
    name: "search_trainings",
    description:
      "Search every CK lesson (all trainings, including drafts) by exercise, body part, equipment or topic. Returns matching lessons with their training, a short excerpt, whether this member can open it and the in-app link. Use before recommending a specific workout or answering about an exercise.",
    input_schema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description:
            "Words to look for, e.g. 'glute bridge' or 'pelvic floor breathing'",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "get_training",
    description:
      "Full outline of one CK training by its slug: description, status, every week and lesson with ids, whether this member can open it, and her progress in it.",
    input_schema: {
      type: "object",
      properties: { slug: { type: "string" } },
      required: ["slug"],
    },
  },
  {
    name: "get_lesson",
    description:
      "Everything written for one lesson (instructions, equipment, safety notes, duration) by its id, plus whether this member can open it and its link.",
    input_schema: {
      type: "object",
      properties: { lesson_id: { type: "string" } },
      required: ["lesson_id"],
    },
  },
  {
    name: "get_my_progress",
    description:
      "This member's recent progress: weigh-ins and change, waist and other measurements, steps and water, workouts and lessons completed, daily check-ins (energy, sleep, mood, soreness), weekly check-ins and what got in the way. Use for any question about her progress, results, consistency or how she is doing.",
    input_schema: {
      type: "object",
      properties: {
        days: {
          type: "integer",
          description: "How many days back to look (default 30, up to 180)",
        },
      },
    },
  },
  {
    name: "body_numbers",
    description:
      "Works out her BMI and what it means, the weight range for a typical BMI at her height, her estimated daily calorie needs at four activity levels (Mifflin-St Jeor), a protein range and a water range, from her profile. Optionally for another weight (kg) or a chosen activity level.",
    input_schema: {
      type: "object",
      properties: {
        weight_kg: {
          type: "number",
          description: "Use this weight instead of her latest weigh-in",
        },
        activity: { type: "string", enum: ["seated", "light", "active", "very"] },
      },
    },
  },
  {
    name: "get_meal_plan",
    description:
      "The CK meal plan currently live for her diet (vegetarian or non-vegetarian), as written by the CK coaches.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "remember_about_member",
    description:
      "Save one lasting fact about this member for future chats (an injury, a condition she mentioned, a food preference, her schedule, an event date, a preference). One short sentence in the third person, e.g. 'Has lower back pain when lifting from the floor.'",
    input_schema: {
      type: "object",
      properties: { fact: { type: "string" } },
      required: ["fact"],
    },
  },
  {
    name: "request_human_coach",
    description:
      "Send this member's question to the real CK coaching team as a support request (they reply in the app). Use when she asks for a person, needs her plan changed by her coach, has pain or an injury, a complaint, or something worrying. Write a clear summary for the coach.",
    input_schema: {
      type: "object",
      properties: {
        summary: {
          type: "string",
          description: "What she needs, in a few sentences, for the coach",
        },
        topic: { type: "string", enum: ["coaching", "help", "other"] },
      },
      required: ["summary"],
    },
  },
];

const clip = (s: string | null | undefined, max: number) => {
  const t = (s ?? "").trim();
  return t.length > max ? `${t.slice(0, max)}…` : t;
};

function lessonPlace(k: CoachKnowledge, lessonId: string) {
  const l = k.data.lessons.find((x) => x.id === lessonId);
  if (!l) return null;
  const s = k.data.sections.find((x) => x.id === l.section_id);
  const p = s ? k.data.programs.find((x) => x.id === s.program_id) : undefined;
  return { l, s, p };
}

/** Runs one tool for this member. Always returns text for the model; never throws. */
export async function runCoachTool(
  name: string,
  rawInput: unknown,
  ctx: ToolContext,
): Promise<{ text: string; isError?: boolean }> {
  const schema = schemas[name as ToolName];
  if (!schema) return { text: `Unknown tool ${name}.`, isError: true };
  const parsed = schema.safeParse(rawInput ?? {});
  if (!parsed.success)
    return { text: `Invalid input: ${parsed.error.message}`, isError: true };
  const input = parsed.data as Record<string, unknown>;
  const k = ctx.knowledge;
  const db = createAdminSupabase();
  const uid = ctx.member.userId;
  try {
    switch (name as ToolName) {
      case "search_trainings": {
        const hits = searchLessons(k.data.lessons, String(input.query), 8);
        if (!hits.length) return { text: "No CK lesson matches those words." };
        return {
          text: hits
            .map(({ lesson }) => {
              const at = lessonPlace(k, lesson.id);
              const p = at?.p;
              const can = p ? canOpenProgram(ctx.viewer, p) && lesson.published : false;
              return [
                `- ${lesson.title} (lesson id ${lesson.id}${lesson.duration_minutes ? `, ${lesson.duration_minutes} min` : ""}) in "${p?.title ?? "?"}" > ${at?.s?.title ?? "?"}`,
                `  Training status: ${p ? programStatus(p) : "?"}. She can open it: ${can ? `yes, link /programs/${p!.slug}/${lesson.id}` : "no"}.`,
                `  ${clip(lesson.summary || lesson.instructions, 300)}`,
              ].join("\n");
            })
            .join("\n"),
        };
      }
      case "get_training": {
        const p = k.data.programs.find((x) => x.slug === String(input.slug));
        if (!p) return { text: "No training with that slug." };
        const can = canOpenProgram(ctx.viewer, p);
        const { data: done } = await db
          .from("lesson_progress")
          .select("lesson_id")
          .eq("user_id", uid)
          .not("completed_at", "is", null);
        const doneSet = new Set(
          ((done ?? []) as { lesson_id: string }[]).map((d) => d.lesson_id),
        );
        const secs = k.data.sections
          .filter((s) => s.program_id === p.id)
          .sort((a, b) => a.order_index - b.order_index);
        const lines = [
          `${p.title} (slug ${p.slug}). Status: ${programStatus(p)}. She can open it: ${can ? `yes, link /programs/${p.slug}` : "no"}.`,
          `Level ${p.level ?? "any"}, length ${p.duration_label ?? "not set"}.`,
          clip(p.long_description || p.short_description, 3000),
        ];
        for (const s of secs) {
          lines.push(`${s.title}${s.published ? "" : " [draft]"}:`);
          for (const l of k.data.lessons
            .filter((x) => x.section_id === s.id)
            .sort((a, b) => a.order_index - b.order_index))
            lines.push(
              `  - ${l.title} (id ${l.id}, ${l.content_type}${l.duration_minutes ? `, ${l.duration_minutes} min` : ""}${l.published ? "" : ", draft"}${doneSet.has(l.id) ? ", DONE by her" : ""})`,
            );
        }
        return { text: lines.join("\n") };
      }
      case "get_lesson": {
        const at = lessonPlace(k, String(input.lesson_id));
        if (!at) return { text: "No lesson with that id." };
        const { l, s, p } = at;
        const can = p ? canOpenProgram(ctx.viewer, p) && l.published : false;
        return {
          text: [
            `${l.title} (${l.content_type}${l.duration_minutes ? `, ${l.duration_minutes} min` : ""}${l.published ? "" : ", draft"}) in "${p?.title}" > ${s?.title}.`,
            `Training status: ${p ? programStatus(p) : "?"}. She can open it: ${can ? `yes, link /programs/${p!.slug}/${l.id}` : "no"}.`,
            l.summary ? `Summary: ${l.summary}` : "",
            l.equipment ? `Equipment: ${l.equipment}` : "",
            l.instructions
              ? `Instructions:\n${clip(l.instructions, 6000)}`
              : "No written instructions (video only).",
            l.safety_notes ? `Safety notes: ${l.safety_notes}` : "",
          ]
            .filter(Boolean)
            .join("\n"),
        };
      }
      case "get_my_progress": {
        const days = Number(input.days ?? 30);
        const since = addDays(ctx.member.today, -days);
        const [w, m, h, lp, dc, wc] = await Promise.all([
          db
            .from("weigh_ins")
            .select("log_date,weight_kg")
            .eq("user_id", uid)
            .gte("log_date", since)
            .order("log_date"),
          db
            .from("body_measurements")
            .select("log_date,waist_cm,hips_cm,bust_cm,thigh_cm")
            .eq("user_id", uid)
            .order("log_date", { ascending: false })
            .limit(2),
          db
            .from("habit_logs")
            .select("log_date,habit_type,value")
            .eq("user_id", uid)
            .gte("log_date", since),
          db
            .from("lesson_progress")
            .select("lesson_id,completed_at")
            .eq("user_id", uid)
            .gte("completed_at", `${since}T00:00:00Z`),
          db
            .from("daily_checkins")
            .select("check_date,energy,sleep,mood,soreness,optional_note")
            .eq("user_id", uid)
            .gte("check_date", since)
            .order("check_date", { ascending: false })
            .limit(14),
          db
            .from("weekly_checkins")
            .select("week_start,planned_workouts,completed_workouts,obstacle,note")
            .eq("user_id", uid)
            .order("week_start", { ascending: false })
            .limit(4),
        ]);
        const weights = (w.data ?? []) as { log_date: string; weight_kg: number }[];
        const habits = (h.data ?? []) as {
          log_date: string;
          habit_type: string;
          value: number;
        }[];
        const sumBy = (type: string) => {
          const byDay = new Map<string, number>();
          for (const r of habits.filter((x) => x.habit_type === type))
            byDay.set(r.log_date, (byDay.get(r.log_date) ?? 0) + Number(r.value));
          const vals = [...byDay.values()];
          return vals.length
            ? `${Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)} a day on ${vals.length} logged days`
            : "nothing logged";
        };
        const completed = (
          (lp.data ?? []) as { lesson_id: string; completed_at: string | null }[]
        ).filter((x) => x.completed_at);
        const lines = [
          `Last ${days} days (all weights in kg; convert to her units when you answer).`,
          weights.length
            ? `Weigh-ins: ${weights.length}. First ${weights[0].weight_kg} kg on ${weights[0].log_date}, latest ${weights[weights.length - 1].weight_kg} kg on ${weights[weights.length - 1].log_date} (change ${Math.round((weights[weights.length - 1].weight_kg - weights[0].weight_kg) * 10) / 10} kg). All: ${weights.map((x) => `${x.log_date} ${x.weight_kg}`).join(", ")}.`
            : "No weigh-ins in this period.",
          `Starting weight at sign-up: ${ctx.member.startWeightKg ?? "unknown"} kg.`,
          `Measurements (latest first, cm): ${JSON.stringify(m.data ?? [])}.`,
          `Steps: ${sumBy("steps")}. Water (mL): ${sumBy("water_ml")}.`,
          `Lessons and workouts completed: ${completed.length}${
            completed.length
              ? ` (${completed
                  .map((c) => lessonPlace(k, c.lesson_id)?.l.title ?? "lesson")
                  .slice(0, 25)
                  .join(", ")})`
              : ""
          }.`,
          `Daily check-ins (latest first): ${JSON.stringify(dc.data ?? [])}.`,
          `Weekly check-ins (latest first): ${JSON.stringify(wc.data ?? [])}.`,
        ];
        return { text: lines.join("\n") };
      }
      case "body_numbers": {
        const weightKg =
          (input.weight_kg as number | undefined) ??
          ctx.member.latestWeightKg ??
          ctx.member.startWeightKg;
        const b = bodyNumbers({
          weightKg,
          heightCm: ctx.member.heightCm,
          age: ctx.member.age,
          sex: ctx.member.sex,
        });
        return {
          text: JSON.stringify({
            based_on: {
              weight_kg: weightKg,
              height_cm: ctx.member.heightCm,
              age: ctx.member.age,
              units_she_uses: ctx.member.units,
            },
            ...b,
            chosen_activity: input.activity ?? null,
            note: "Estimates only. BMI ignores muscle and frame. Energy needs are a starting point to adjust from real results over 2 to 3 weeks.",
          }),
        };
      }
      case "get_meal_plan": {
        const [{ data: pref }, { data: ob }, { data: plans }] = await Promise.all([
          db.from("member_diet_pref").select("diet").eq("user_id", uid).maybeSingle(),
          db
            .from("onboarding_profiles")
            .select("nutrition_preference")
            .eq("user_id", uid)
            .maybeSingle(),
          db
            .from("diet_plans")
            .select("title,diet,body,starts_on,ends_on,published")
            .eq("published", true),
        ]);
        const diet = effectiveDiet(pref?.diet, ob?.nutrition_preference);
        if (!diet)
          return {
            text: "She has not chosen vegetarian or non-vegetarian yet. Link [Meal plan](/accountability/diet).",
          };
        const plan = currentPlan(
          (plans ?? []) as {
            title: string;
            diet: string;
            body: string;
            starts_on: string;
            ends_on: string | null;
            published: boolean;
          }[],
          diet,
          ctx.member.today,
        );
        if (!plan)
          return { text: `No ${diet.replace("_", "-")} meal plan is live right now.` };
        return {
          text: `${plan.title} (${diet}, from ${plan.starts_on}). Link: /accountability/diet\n${clip(plan.body, 6000)}`,
        };
      }
      case "remember_about_member": {
        const fact = cleanFact(input.fact);
        if (!fact) return { text: "Nothing to save.", isError: true };
        const known = ctx.member.memories.map((x) => x.fact.toLowerCase());
        if (known.includes(fact.toLowerCase())) return { text: "Already remembered." };
        if (ctx.member.memories.length >= COACH_MEMORY_MAX) {
          const oldest = ctx.member.memories.shift();
          if (oldest) await db.from("coach_memories").delete().eq("id", oldest.id);
        }
        const { data, error } = await db
          .from("coach_memories")
          .insert({ user_id: uid, fact })
          .select("id")
          .single();
        if (error) return { text: "Could not save it.", isError: true };
        ctx.member.memories.push({ id: data.id, fact });
        return {
          text: "Saved. She can see and delete it under Ask Coach > What Coach remembers.",
        };
      }
      case "request_human_coach": {
        if (ctx.handedOver) return { text: "Already sent to the team in this answer." };
        const topic = (input.topic as string) ?? "coaching";
        const message = `From Ask Coach: ${String(input.summary).slice(0, 1800)}`;
        const { error } = await db
          .from("support_requests")
          .insert({ user_id: uid, category: topic, message });
        if (error)
          return {
            text: "Could not reach the team. Suggest [Message the CK team](/accountability/help).",
            isError: true,
          };
        ctx.handedOver = true;
        await Promise.all([
          alertTeam(uid, topic),
          queueCrm(uid, topic === "coaching" ? "coaching_interest" : "help_requested", {
            category: topic,
            source: "ask_coach",
          }),
        ]);
        return {
          text: "Sent. The CK team replies inside the app (Support), usually within a day.",
        };
      }
    }
  } catch (e) {
    console.error("coach tool failed", name, (e as Error).message);
    return { text: "That did not work just now.", isError: true };
  }
  return { text: "Unknown tool.", isError: true };
}
