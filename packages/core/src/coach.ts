/* Ask Coach: the AI coach inside the app. Pure rules only (no network, no database). */
import { zonedTime } from "./booking";
import { addDays, dayKey, dayOfWeek } from "./dates";
import { bmiLabel, bmiTypicalRangeKg, calcBmi } from "./onboarding";

/* ----------------------------------------------------------------- settings */
export const COACH_DAILY_LIMIT = 30;
export const COACH_DAILY_MAX = 200;
/** Messages of one chat sent back to the model with each new question. */
export const COACH_HISTORY = 20;
export const COACH_MESSAGE_MAX = 2000;
export const COACH_MEMORY_MAX = 40;

/**
 * Who sees Ask Coach:
 * - "staff": only owners, admins and coaches (the default, for testing).
 * - "selected": staff plus the members listed by email (any plan), chosen by the owners.
 * - "members": every CK Member (free accounts see a locked bar).
 */
export type CoachAudience = "staff" | "selected" | "members";

export interface CoachSettings {
  audience: CoachAudience;
  /** Emails of members who may use it while the audience is "selected". */
  testers: string[];
  /** Questions per member per day. */
  dailyLimit: number;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function parseEmails(value: unknown): string[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/[\s,;]+/)
      : [];
  return [
    ...new Set(
      raw.map((e) => String(e).trim().toLowerCase()).filter((e) => EMAIL.test(e)),
    ),
  ].slice(0, 500);
}

export function parseCoachSettings(raw: unknown): CoachSettings {
  const v = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const n = Math.round(Number(v.dailyLimit));
  const audience: CoachAudience =
    v.audience === "selected" || v.audience === "members"
      ? v.audience
      : v.membersOn === true
        ? "members"
        : "staff";
  return {
    audience,
    testers: parseEmails(v.testers),
    dailyLimit:
      Number.isFinite(n) && n >= 1 ? Math.min(COACH_DAILY_MAX, n) : COACH_DAILY_LIMIT,
  };
}

/* ------------------------------------------------------------------- access */
export type CoachAccess = "open" | "locked" | "hidden";
const COACH_STAFF = ["owner", "admin", "coach"];

/**
 * open: she can chat. locked: she sees the bar and a "part of CK Membership" card.
 * hidden: no bar at all.
 */
export function coachAccess(
  viewer: { entitlement: string; staffRoles: readonly string[]; email?: string | null },
  settings: Pick<CoachSettings, "audience" | "testers">,
): CoachAccess {
  if (viewer.staffRoles.some((r) => COACH_STAFF.includes(r))) return "open";
  const email = (viewer.email ?? "").trim().toLowerCase();
  if (settings.audience !== "staff" && email && settings.testers.includes(email))
    return "open";
  if (settings.audience !== "members") return "hidden";
  return viewer.entitlement !== "free" ? "open" : "locked";
}

export const questionsLeft = (used: number, limit: number) => Math.max(0, limit - used);

/* ------------------------------------------------------------- body numbers */
export type CoachActivity = "seated" | "light" | "active" | "very";
const FACTORS: Record<CoachActivity, number> = {
  seated: 1.2,
  light: 1.375,
  active: 1.55,
  very: 1.725,
};

export interface BodyInput {
  weightKg: number | null;
  heightCm: number | null;
  age: number | null;
  /** Assumed female unless she said otherwise (CK coaches women). */
  sex?: string | null;
}

export interface BodyNumbers {
  bmi: number | null;
  bmiLabel: string | null;
  typicalWeightKg: { low: number; high: number } | null;
  bmr: number | null;
  maintenance: Record<CoachActivity, number> | null;
  proteinG: { low: number; high: number } | null;
  waterMl: { low: number; high: number } | null;
  missing: string[];
}

/** BMI, a Mifflin-St Jeor energy estimate and everyday ranges. Estimates, never a diagnosis. */
export function bodyNumbers(i: BodyInput): BodyNumbers {
  const w = i.weightKg && i.weightKg >= 35 && i.weightKg <= 300 ? i.weightKg : null;
  const h = i.heightCm && i.heightCm >= 120 && i.heightCm <= 230 ? i.heightCm : null;
  const a = i.age && i.age >= 18 && i.age <= 100 ? i.age : null;
  const missing = [!w && "weight", !h && "height", !a && "age"].filter(
    Boolean,
  ) as string[];
  const bmi = w && h ? calcBmi(w, h) : null;
  const range = h ? bmiTypicalRangeKg(h) : null;
  let bmr: number | null = null;
  if (w && h && a) {
    const base = 10 * w + 6.25 * h - 5 * a;
    bmr = Math.round(i.sex === "male" ? base + 5 : base - 161);
  }
  const maintenance = bmr
    ? (Object.fromEntries(
        Object.entries(FACTORS).map(([k, f]) => [k, Math.round((bmr * f) / 10) * 10]),
      ) as Record<CoachActivity, number>)
    : null;
  return {
    bmi,
    bmiLabel: bmi ? bmiLabel(bmi) : null,
    typicalWeightKg: range,
    bmr,
    maintenance,
    proteinG: w
      ? { low: Math.round((w * 1.2) / 5) * 5, high: Math.round((w * 1.6) / 5) * 5 }
      : null,
    waterMl: w
      ? { low: Math.round((w * 30) / 100) * 100, high: Math.round((w * 35) / 100) * 100 }
      : null,
    missing,
  };
}

/* ------------------------------------------------------------ training data */
export interface CoachProgram {
  id: string;
  slug: string;
  title: string;
  short_description: string | null;
  long_description: string | null;
  access_level: string;
  level: string | null;
  duration_label: string | null;
  published: boolean;
  members_included?: boolean | null;
}
export interface CoachSection {
  id: string;
  program_id: string;
  title: string;
  section_type: string;
  order_index: number;
  published: boolean;
}
export interface CoachLesson {
  id: string;
  section_id: string;
  title: string;
  content_type: string;
  summary: string | null;
  instructions: string | null;
  equipment: string | null;
  safety_notes: string | null;
  duration_minutes: number | null;
  order_index: number;
  published: boolean;
}

/** How the coach should talk about a training's availability. */
export function programStatus(p: CoachProgram): string {
  if (!p.published)
    return "DRAFT, not released yet (say it is coming soon; never link it)";
  if (p.access_level === "hidden") return "HIDDEN (do not mention to members)";
  if (p.members_included === false)
    return "SEPARATE PROGRAM, only for the people given it (do not offer it; they can ask the team)";
  if (p.access_level === "free") return "Free for everyone";
  if (p.access_level === "coach_only") return "Coaching clients only";
  return "CK Members";
}

const oneLine = (s: string | null | undefined, max: number) => {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

/** Every training, week and lesson as compact text, in a fixed order (so the prompt can be cached). */
export function formatCatalog(
  programs: CoachProgram[],
  sections: CoachSection[],
  lessons: CoachLesson[],
): string {
  const bySection = new Map<string, CoachLesson[]>();
  for (const l of [...lessons].sort(
    (a, b) => a.order_index - b.order_index || a.id.localeCompare(b.id),
  )) {
    const list = bySection.get(l.section_id) ?? [];
    list.push(l);
    bySection.set(l.section_id, list);
  }
  const out: string[] = [];
  for (const p of [...programs].sort((a, b) => a.title.localeCompare(b.title))) {
    out.push(
      `## ${p.title} (slug: ${p.slug})`,
      `Status: ${programStatus(p)}. Level: ${p.level ?? "any"}. Length: ${p.duration_label ?? "not set"}.`,
    );
    const about = oneLine(p.long_description || p.short_description, 900);
    if (about) out.push(`About: ${about}`);
    const secs = sections
      .filter((s) => s.program_id === p.id)
      .sort((a, b) => a.order_index - b.order_index || a.id.localeCompare(b.id));
    for (const s of secs) {
      const ls = bySection.get(s.id) ?? [];
      if (!ls.length) {
        out.push(`- ${s.section_type === "phase" ? "PHASE" : "Section"}: ${s.title}`);
        continue;
      }
      out.push(`- ${s.title}${s.published ? "" : " [draft]"}:`);
      for (const l of ls) {
        const mins = l.duration_minutes ? `, ${l.duration_minutes} min` : "";
        const sum = oneLine(l.summary, 140);
        out.push(
          `  - ${l.title} (${l.content_type}${mins}${l.published ? "" : ", draft"}; id ${l.id})${sum ? `: ${sum}` : ""}`,
        );
      }
    }
    out.push("");
  }
  return out.join("\n").trim();
}

const WORD = /[a-z0-9]+/g;
const STOP = new Set([
  "the",
  "and",
  "for",
  "with",
  "how",
  "what",
  "can",
  "you",
  "are",
  "does",
  "this",
  "that",
  "into",
  "from",
  "your",
  "about",
  "should",
]);
const words = (s: string) =>
  (s.toLowerCase().match(WORD) ?? []).filter((w) => w.length >= 3 && !STOP.has(w));

export interface LessonHit {
  lesson: CoachLesson;
  score: number;
}

/** Simple word search over lessons: title words count most, then summary and equipment, then instructions. */
export function searchLessons(
  lessons: CoachLesson[],
  query: string,
  limit = 8,
): LessonHit[] {
  const q = [...new Set(words(query))];
  if (!q.length) return [];
  const hits: LessonHit[] = [];
  for (const l of lessons) {
    const title = words(l.title);
    const mid = words(`${l.summary ?? ""} ${l.equipment ?? ""} ${l.safety_notes ?? ""}`);
    const body = words(l.instructions ?? "");
    let score = 0;
    for (const w of q) {
      const stem = (x: string) => x === w || x.startsWith(w) || w.startsWith(x);
      if (title.some(stem)) score += 5;
      if (mid.some(stem)) score += 2;
      if (body.some(stem)) score += 1;
    }
    if (score > 0) hits.push({ lesson: l, score });
  }
  return hits
    .sort((a, b) => b.score - a.score || a.lesson.title.localeCompare(b.lesson.title))
    .slice(0, limit);
}

/* ------------------------------------------------------------- chat helpers */
export function conversationTitle(firstQuestion: string): string {
  const t = firstQuestion.replace(/\s+/g, " ").trim();
  if (!t) return "New chat";
  return t.length > 60 ? `${t.slice(0, 57).trimEnd()}…` : t;
}

export function cleanQuestion(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.replace(/\u0000/g, "").trim();
  if (!t) return null;
  return t.slice(0, COACH_MESSAGE_MAX);
}

export function cleanFact(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.replace(/\s+/g, " ").trim();
  return t ? t.slice(0, 300) : null;
}

/** First few questions shown in an empty chat, picked from what she told us at sign-up. */
export function starterQuestions(p: {
  goal?: string | null;
  location?: string | null;
  pregnancy?: string | null;
  hasTraining?: boolean;
}): string[] {
  const out: string[] = [];
  if (p.hasTraining) out.push("What should I do today?");
  else out.push("Which training should I start with?");
  const goal = (p.goal ?? "").toLowerCase();
  if (goal.includes("weight") || goal.includes("fat") || goal.includes("lose"))
    out.push("How much protein should I eat to lose fat?");
  else if (goal.includes("strength") || goal.includes("muscle") || goal.includes("tone"))
    out.push("How do I build muscle as a woman?");
  else out.push("What does my BMI mean for me?");
  if (p.pregnancy === "yes") out.push("Which exercises are safe after having a baby?");
  else out.push("How does my period affect my workouts?");
  out.push(
    p.location === "home"
      ? "Can I get results training only at home?"
      : "I missed a few days. How do I get back on track?",
  );
  return out.slice(0, 4);
}

/* ------------------------------------------- reading the coach's answers */
export type CoachInline =
  | { t: "text"; v: string }
  | { t: "b"; v: string }
  | { t: "link"; v: string; href: string };
export type CoachBlock =
  | { type: "p"; inline: CoachInline[] }
  | { type: "h"; inline: CoachInline[] }
  | { type: "ul" | "ol"; items: CoachInline[][] };

/** Only links to pages inside the app are clickable. Billing pages never are (App Store rules). */
export function safeCoachHref(href: string, admin = false): string | null {
  const h = href.trim();
  if (!h.startsWith("/") || h.startsWith("//") || /[\s<>"']/.test(h)) return null;
  // The admin assistant may link to admin pages; member answers never.
  if (admin && /^\/admin(\/|\?|$)/.test(h)) return h;
  if (/^\/(membership|admin|api|dev)(\/|\?|$)/.test(h)) return null;
  return h;
}

export const parseInline = (s: string, admin = false) => parseInlineWith(s, admin);
function parseInlineWith(s: string, admin: boolean): CoachInline[] {
  const out: CoachInline[] = [];
  const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push({ t: "text", v: s.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ t: "b", v: m[1] });
    else {
      const href = safeCoachHref(m[3], admin);
      out.push(href ? { t: "link", v: m[2], href } : { t: "text", v: m[2] });
    }
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ t: "text", v: s.slice(last) });
  return out;
}

/** A small, safe subset of Markdown: paragraphs, headings, bullet and numbered lists, bold, in-app links. */
export function coachBlocks(text: string, admin = false): CoachBlock[] {
  const parseInline = (x: string) => parseInlineWith(x, admin);
  const blocks: CoachBlock[] = [];
  let para: string[] = [];
  let list: { type: "ul" | "ol"; items: CoachInline[][] } | null = null;
  const flushPara = () => {
    if (para.length) blocks.push({ type: "p", inline: parseInline(para.join(" ")) });
    para = [];
  };
  const flushList = () => {
    if (list) blocks.push(list);
    list = null;
  };
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    const bullet = /^[-*•]\s+(.*)$/.exec(line);
    const num = /^\d+[.)]\s+(.*)$/.exec(line);
    const head = /^#{1,4}\s+(.*)$/.exec(line);
    if (!line) {
      flushPara();
      flushList();
    } else if (bullet || num) {
      flushPara();
      const type = bullet ? "ul" : "ol";
      if (!list || list.type !== type) {
        flushList();
        list = { type, items: [] };
      }
      list.items.push(parseInline((bullet ?? num)![1]));
    } else if (head) {
      flushPara();
      flushList();
      blocks.push({ type: "h", inline: parseInline(head[1].replace(/\*\*/g, "")) });
    } else {
      flushList();
      para.push(line);
    }
  }
  flushPara();
  flushList();
  return blocks;
}

/** What one answer cost in US dollars, including cached prompt reads and writes. */
export function coachCostUsd(
  prices: [number, number] | undefined,
  u: {
    input_tokens: number;
    output_tokens: number;
    cache_read_input_tokens?: number | null;
    cache_creation_input_tokens?: number | null;
  },
): number | null {
  if (!prices) return null;
  const [inp, out] = prices;
  const cost =
    u.input_tokens * inp +
    (u.cache_creation_input_tokens ?? 0) * inp * 1.25 +
    (u.cache_read_input_tokens ?? 0) * inp * 0.05 +
    u.output_tokens * out;
  return Math.round(cost) / 1e6;
}

/* ------------------------------------------------------------ quick replies */
export const COACH_PHOTO_MAX = 3;

/**
 * The coach ends an answer with up to three replies she can tap, each on its own line starting
 * with ">>". They are shown as buttons, not as text. A half-written ">" line at the end of a
 * streaming answer is hidden too.
 */
export function splitFollowUps(text: string): { body: string; replies: string[] } {
  const lines = text.replace(/\r/g, "").split("\n");
  const replies: string[] = [];
  const keep: string[] = [];
  for (const line of lines) {
    const m = /^\s*>>\s*(.+?)\s*$/.exec(line);
    if (m) {
      if (replies.length < 3) replies.push(m[1].replace(/^["“]|["”]$/g, "").slice(0, 80));
    } else keep.push(line);
  }
  while (keep.length && /^\s*>?\s*$/.test(keep[keep.length - 1])) keep.pop();
  return { body: keep.join("\n").trim(), replies };
}

/* ------------------------------------------------------- coach check-ins */
export type CheckInRepeat = "once" | "daily" | "weekdays" | "weekly";
export const CHECKIN_REPEATS: CheckInRepeat[] = ["once", "daily", "weekdays", "weekly"];
export const CHECKIN_MAX_ACTIVE = 5;

/**
 * The next moment a check-in should go out, strictly after `after`, at her local time in her zone.
 * weekday: 0 = Monday ... 6 = Sunday (weekly only). startDay: first day it may go (her local date).
 * Returns null for a one-off whose time has passed.
 */
export function nextCheckIn(input: {
  repeat: CheckInRepeat;
  time: string;
  tz: string;
  after: Date;
  weekday?: number | null;
  startDay?: string | null;
}): Date | null {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time)) return null;
  const today = dayKey(input.after, input.tz);
  let day = input.startDay && input.startDay > today ? input.startDay : today;
  for (let i = 0; i < 15; i++, day = addDays(day, 1)) {
    const dow = dayOfWeek(day);
    if (input.repeat === "weekdays" && dow > 4) continue;
    if (input.repeat === "weekly" && dow !== (input.weekday ?? dayOfWeek(today)))
      continue;
    const at = zonedTime(day, input.time, input.tz);
    if (at.getTime() > input.after.getTime()) return at;
    if (input.repeat === "once" && input.startDay) return null;
  }
  return null;
}

/* ------------------------------------------------------------ BMI guidance */
export type BmiBand = "under" | "healthy" | "over" | "obese1" | "obese2" | "obese3";
export const BMI_BANDS: { key: BmiBand; label: string; from: number; to: number }[] = [
  { key: "under", label: "Underweight", from: 0, to: 18.5 },
  { key: "healthy", label: "Healthy", from: 18.5, to: 25 },
  { key: "over", label: "Overweight", from: 25, to: 30 },
  { key: "obese1", label: "Obesity class 1", from: 30, to: 35 },
  { key: "obese2", label: "Obesity class 2", from: 35, to: 40 },
  { key: "obese3", label: "Obesity class 3", from: 40, to: 99 },
];

export interface BmiInsight {
  bmi: number;
  band: BmiBand;
  label: string;
  /** One plain sentence about where she is. */
  summary: string;
  /** Weight range for a healthy BMI (18.5 to 24.9) at her height, kg. */
  healthyKg: { low: number; high: number };
  /** Kg to lose (positive) or gain (negative) to reach the healthy range; 0 inside it. */
  toHealthyKg: number;
  /** A realistic first goal in kg (5% of her weight), or null when she is in the healthy range. */
  firstGoalKg: number | null;
  /** Weeks for the first goal at a steady 0.5 kg a week. */
  firstGoalWeeks: number | null;
  /** What to do next, 3 short steps. */
  steps: string[];
  /** South Asian women carry more health risk at a lower BMI (about 23 and up). */
  southAsianNote: boolean;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const half = (n: number) => Math.round(n * 2) / 2;

/** What her BMI means and what to do about it. Weight in kg, height in cm. Coaching guidance, not a diagnosis. */
export function bmiInsight(weightKg: number, heightCm: number): BmiInsight | null {
  if (!(weightKg >= 35 && weightKg <= 300 && heightCm >= 120 && heightCm <= 230))
    return null;
  const bmi = calcBmi(weightKg, heightCm);
  const band = BMI_BANDS.find((b) => bmi >= b.from && bmi < b.to)!.key;
  const label = BMI_BANDS.find((b) => b.key === band)!.label;
  const m2 = (heightCm / 100) ** 2;
  const healthyKg = { low: r1(18.5 * m2), high: r1(24.9 * m2) };
  const toHealthyKg =
    weightKg > healthyKg.high
      ? r1(weightKg - healthyKg.high)
      : weightKg < healthyKg.low
        ? -r1(healthyKg.low - weightKg)
        : 0;
  const firstGoalKg = band === "healthy" ? null : Math.max(1, half(weightKg * 0.05));
  const firstGoalWeeks = firstGoalKg ? Math.ceil(firstGoalKg / 0.5) : null;
  const STEPS: Record<BmiBand, string[]> = {
    under: [
      "Eat 3 meals and 2 snacks a day, with protein at each (paneer, dal, eggs, dahi).",
      "Strength train 3 times a week to build muscle, not just weight.",
      "If you are losing weight without trying, or your periods stopped, see your doctor.",
    ],
    healthy: [
      "Keep strength training 3 times a week to protect muscle and bones.",
      "Watch your waist more than the scale: under 80 cm (31.5 in) is a good sign for women.",
      "Keep protein at every meal and 7,000+ steps a day to stay here.",
    ],
    over: [
      "Aim to lose about 0.5 kg a week: a small daily calorie gap, not a crash diet.",
      "Strength train 3 times a week and walk 7,000 to 8,000 steps a day.",
      "Add protein to every meal and cut back on sweet chai, fried snacks and mithai.",
    ],
    obese1: [
      "Your first goal is 5% of your weight: that alone lowers blood pressure and blood sugar.",
      "Strength train 3 times a week; walk daily, building up to 8,000 steps.",
      "Fill half your plate with sabzi or salad, a quarter with protein, a quarter with roti or rice.",
    ],
    obese2: [
      "Start with 5% of your weight, at about 0.5 kg a week. Slow and steady lasts.",
      "Low-impact training (strength, walking, cycling) protects your knees while you get stronger.",
      "A check-up with your doctor (blood pressure, blood sugar, thyroid) is a smart first step.",
    ],
    obese3: [
      "Start with 5% of your weight; every kilo you lose makes a real difference to your health.",
      "Begin with gentle strength work and short daily walks, and build up week by week.",
      "Please see your doctor for a check-up and support alongside your training.",
    ],
  };
  const summary =
    band === "healthy"
      ? "You are in the healthy range for your height. The goal now is strength, energy and keeping it."
      : band === "under"
        ? "You are below the healthy range for your height. Building strength and eating enough will help."
        : band === "over"
          ? "You are a little above the healthy range for your height. Small steady changes will bring it down."
          : "You are above the healthy range for your height. Losing even 5% will make a real difference to your health.";
  return {
    bmi,
    band,
    label,
    summary,
    healthyKg,
    toHealthyKg,
    firstGoalKg,
    firstGoalWeeks,
    steps: STEPS[band],
    southAsianNote: bmi >= 23 && bmi < 27.5,
  };
}

/** Where a BMI sits on a 15-to-45 scale, as a fraction for the gauge marker. */
export const bmiGaugePosition = (bmi: number) =>
  Math.min(1, Math.max(0, (bmi - 15) / 30));
