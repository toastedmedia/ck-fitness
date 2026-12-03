import "server-only";
import {
  ageFromBirthDate,
  bmiLabel,
  calcBmi,
  canAccess,
  type AccessLevel,
  type Viewer,
} from "@ck/core";
import { createAdminSupabase } from "@/lib/supabase/admin";
import type { TrainingData } from "./knowledge";

export interface MemberFacts {
  userId: string;
  firstName: string;
  units: "metric" | "imperial";
  tz: string;
  today: string;
  age: number | null;
  sex: string | null;
  heightCm: number | null;
  startWeightKg: number | null;
  latestWeightKg: number | null;
  latestWeightDate: string | null;
  goal: string | null;
  location: string | null;
  pregnancy: string | null;
  enrolledSlugs: string[];
  memories: { id: string; fact: string }[];
  snapshot: string;
}

const kgToLb = (kg: number) => Math.round(kg * 2.20462 * 10) / 10;
const cmToIn = (cm: number) => Math.round((cm / 2.54) * 10) / 10;

/** May she open this training? Mirrors the training pages (grants, plan, "selected members only"). */
export function canOpenProgram(viewer: Viewer, p: TrainingData["programs"][number]) {
  return (
    p.published &&
    canAccess(viewer, p.access_level as AccessLevel, p.id, p.members_included !== false)
  );
}

/** What the coach knows about this member, read fresh for every question. Server only, for her own account. */
export async function loadMemberFacts(input: {
  userId: string;
  viewer: Viewer;
  tz: string;
  today: string;
  data: TrainingData;
  page?: string | null;
}): Promise<MemberFacts> {
  const db = createAdminSupabase();
  const uid = input.userId;
  const [
    profile,
    onboarding,
    weights,
    enrollments,
    memories,
    done,
    planRow,
    prefsRow,
    checkins,
  ] = await Promise.all([
    db
      .from("profiles")
      .select("first_name,birth_date,gender_preference,units")
      .eq("user_id", uid)
      .maybeSingle(),
    db
      .from("onboarding_profiles")
      .select(
        "height_cm,starting_weight_kg,primary_goal,secondary_goals,level,training_location,equipment,preferred_days,weekly_commitment,nutrition_preference,activity_range,sleep_range,schedule_constraints,safety_flags,starting_reason",
      )
      .eq("user_id", uid)
      .maybeSingle(),
    db
      .from("weigh_ins")
      .select("log_date,weight_kg")
      .eq("user_id", uid)
      .order("log_date", { ascending: false })
      .limit(1),
    db
      .from("program_enrollments")
      .select("program_id,status,started_at")
      .eq("user_id", uid),
    db.from("coach_memories").select("id,fact").eq("user_id", uid).order("created_at"),
    db
      .from("lesson_progress")
      .select("lesson_id,completed_at")
      .eq("user_id", uid)
      .not("completed_at", "is", null),
    db
      .from("accountability_plans")
      .select("preferred_days,weekly_target_workouts,reminder_time")
      .eq("user_id", uid)
      .maybeSingle(),
    db
      .from("notification_preferences")
      .select("workout,weekly_checkin,water,email,push")
      .eq("user_id", uid)
      .maybeSingle(),
    db
      .from("coach_checkins")
      .select("id,channel,local_time,repeat,weekday")
      .eq("user_id", uid)
      .eq("active", true),
  ]);
  const p = (profile.data ?? {}) as Record<string, unknown>;
  const o = (onboarding.data ?? {}) as Record<string, unknown>;
  const flags = (o.safety_flags ?? {}) as Record<string, unknown>;
  const units = p.units === "imperial" ? "imperial" : "metric";
  const age =
    typeof p.birth_date === "string" ? ageFromBirthDate(p.birth_date as string) : null;
  const heightCm = o.height_cm ? Number(o.height_cm) : null;
  const startWeightKg = o.starting_weight_kg ? Number(o.starting_weight_kg) : null;
  const w = (weights.data ?? [])[0] as
    { log_date: string; weight_kg: number } | undefined;
  const latestWeightKg = w ? Number(w.weight_kg) : null;
  const firstName = (p.first_name as string) || "there";
  const pregnancy = (flags.pregnancy_context as string) ?? null;

  const weight = (kg: number | null) =>
    kg == null ? "unknown" : units === "imperial" ? `${kgToLb(kg)} lb` : `${kg} kg`;
  const height =
    heightCm == null
      ? "unknown"
      : units === "imperial"
        ? `${cmToIn(heightCm)} in`
        : `${heightCm} cm`;

  // Trainings: what she is doing, and what she may open.
  const doneSet = new Set(
    ((done.data ?? []) as { lesson_id: string }[]).map((r) => r.lesson_id),
  );
  const sectionProgram = new Map(input.data.sections.map((s) => [s.id, s.program_id]));
  const lessonCount = new Map<string, { total: number; done: number }>();
  for (const l of input.data.lessons) {
    if (!l.published) continue;
    const pid = sectionProgram.get(l.section_id);
    if (!pid) continue;
    const c = lessonCount.get(pid) ?? { total: 0, done: 0 };
    c.total += 1;
    if (doneSet.has(l.id)) c.done += 1;
    lessonCount.set(pid, c);
  }
  const bySlug = new Map(input.data.programs.map((pr) => [pr.id, pr]));
  const enrolled = ((enrollments.data ?? []) as { program_id: string; status: string }[])
    .map((e) => ({ e, pr: bySlug.get(e.program_id) }))
    .filter((x) => x.pr);
  const open = input.data.programs.filter((pr) => canOpenProgram(input.viewer, pr));
  const plan = input.viewer.staffRoles.length
    ? `CK staff (${input.viewer.staffRoles.join(", ")})`
    : input.viewer.entitlement === "free"
      ? "Free account"
      : input.viewer.entitlement === "ck_premium"
        ? "CK Premium (coaching client)"
        : "CK Member";

  let pageLine = "";
  const m = /^\/programs\/([a-z0-9-]+)(?:\/([0-9a-f-]{36}))?/.exec(input.page ?? "");
  if (m) {
    const pr = input.data.programs.find((x) => x.slug === m[1]);
    const ls = m[2] ? input.data.lessons.find((x) => x.id === m[2]) : null;
    if (pr)
      pageLine = `She opened this chat from ${ls ? `the lesson "${ls.title}" (id ${ls.id}) in ` : ""}the training "${pr.title}" (slug ${pr.slug}). Questions like "this exercise" or "this workout" probably mean that page.`;
  }

  const nowKg = latestWeightKg ?? startWeightKg;
  const bmi = nowKg && heightCm ? calcBmi(nowKg, heightCm) : null;
  const diffKg =
    latestWeightKg != null && startWeightKg != null
      ? Math.round((latestWeightKg - startWeightKg) * 10) / 10
      : null;
  const change =
    diffKg == null
      ? "unknown"
      : `${diffKg > 0 ? "+" : ""}${units === "imperial" ? `${Math.round(diffKg * 2.20462 * 10) / 10} lb` : `${diffKg} kg`}`;
  const weekAgo = Date.now() - 7 * 86400_000;
  const weekDone = ((done.data ?? []) as { completed_at: string | null }[]).filter(
    (r) => r.completed_at && Date.parse(r.completed_at) >= weekAgo,
  ).length;
  const list = (v: unknown) =>
    Array.isArray(v) && v.length ? (v as unknown[]).map(String).join(", ") : "not given";
  const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const days = Array.isArray(o.preferred_days)
    ? (o.preferred_days as number[]).map((d) => DAYS[d] ?? d).join(", ")
    : "not given";
  const mems = ((memories.data ?? []) as { id: string; fact: string }[]).slice(-40);

  const snapshot = [
    "# THIS MEMBER (private; use it to personalise, never read it back as a list)",
    `Name: ${firstName}. Plan: ${plan}. Today: ${input.today} (${input.tz}). Units: ${units === "imperial" ? "lb and inches" : "kg and cm"}.`,
    `Age: ${age ?? "unknown"}. Height: ${height}. Starting weight: ${weight(startWeightKg)}. Latest weigh-in: ${weight(latestWeightKg)}${w ? ` on ${w.log_date}` : " (none logged yet)"}.`,
    `BMI (from her latest weight, or her starting weight if none): ${bmi ? `${bmi} (${bmiLabel(bmi)})` : "unknown"}. Change since she started: ${change}. Workouts and lessons completed in the last 7 days: ${weekDone}.`,
    `Main goal: ${o.primary_goal ?? "not given"}. Other goals: ${list(o.secondary_goals)}. Level: ${o.level ?? "not given"}. Trains at: ${o.training_location ?? "not given"}. Equipment: ${list(o.equipment)}.`,
    `Preferred days: ${days}. Workouts a week she committed to: ${o.weekly_commitment ?? "not given"}. Food: ${o.nutrition_preference ?? "not given"}. Daily activity: ${o.activity_range ?? "not given"}. Sleep: ${o.sleep_range ?? "not given"}.`,
    `Schedule notes: ${o.schedule_constraints || "none"}. Injuries or limitations: ${flags.limitations || "none mentioned"}. Pregnant or postpartum: ${pregnancy ?? "not answered"}. Why she started: ${o.starting_reason || "not given"}.`,
    `Trainings she has started: ${
      enrolled.length
        ? enrolled
            .map(({ e, pr }) => {
              const c = lessonCount.get(pr!.id);
              return `${pr!.title} (slug ${pr!.slug}, ${e.status}${c ? `, ${c.done} of ${c.total} lessons done` : ""})`;
            })
            .join("; ")
        : "none yet"
    }.`,
    `Trainings she can open: ${open.length ? open.map((pr) => `${pr.title} (${pr.slug})`).join("; ") : "none"}. Anything else is locked for her.`,
    `Her training plan: ${
      planRow.data
        ? `${(planRow.data.preferred_days as number[]).map((d) => DAYS[d] ?? d).join(", ") || "no days set"}; ${planRow.data.weekly_target_workouts} workouts a week; workout reminder at ${String(planRow.data.reminder_time).slice(0, 5)}`
        : "not set yet"
    }. Reminders: ${
      prefsRow.data
        ? (["workout", "weekly_checkin", "water", "email", "push"] as const)
            .map(
              (k) =>
                `${k} ${(prefsRow.data as Record<string, boolean>)[k] ? "on" : "off"}`,
            )
            .join(", ")
        : "defaults"
    }. Your scheduled check-ins with her: ${
      checkins.data?.length
        ? (
            checkins.data as {
              channel: string;
              local_time: string;
              repeat: string;
              weekday: number | null;
            }[]
          )
            .map(
              (c) =>
                `${c.repeat}${c.weekday != null ? ` (${DAYS[c.weekday]})` : ""} at ${c.local_time} by ${c.channel}`,
            )
            .join("; ")
        : "none"
    }.`,
    `What you remember about her: ${mems.length ? mems.map((x) => x.fact).join(" | ") : "nothing yet"}.`,
    pageLine,
  ]
    .filter(Boolean)
    .join("\n");

  return {
    userId: uid,
    firstName,
    units,
    tz: input.tz,
    today: input.today,
    age,
    sex: (p.gender_preference as string) ?? null,
    heightCm,
    startWeightKg,
    latestWeightKg,
    latestWeightDate: w?.log_date ?? null,
    goal: (o.primary_goal as string) ?? null,
    location: (o.training_location as string) ?? null,
    pregnancy,
    enrolledSlugs: enrolled.map(({ pr }) => pr!.slug),
    memories: mems,
    snapshot,
  };
}
