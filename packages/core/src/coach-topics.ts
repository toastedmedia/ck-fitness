/** Topics that Ask Coach questions are sorted into, for Admin -> Ask Coach. */
export const COACH_TOPICS = [
  {
    key: "workouts",
    label: "Workouts & form",
    color: "#5B4BD6",
    hint: "exercises, technique, sets and reps, weights, which training or day to do, swaps",
  },
  {
    key: "food",
    label: "Food & calories",
    color: "#2F8A4E",
    hint: "meals, roti/dal/portions, protein, calories, meal plans, drinks, supplements",
  },
  {
    key: "weight",
    label: "Weight & BMI",
    color: "#2E7FC0",
    hint: "scale weight, BMI, body fat, measurements, plateaus, progress photos",
  },
  {
    key: "pregnancy",
    label: "Pregnancy & postpartum",
    color: "#D9578A",
    hint: "pregnant, after birth, C-section, breastfeeding, pelvic floor, diastasis",
  },
  {
    key: "pain",
    label: "Pain & injuries",
    color: "#C2413B",
    hint: "pain, injury, soreness that worries her, medical conditions, medication",
  },
  {
    key: "motivation",
    label: "Motivation & habits",
    color: "#D9772A",
    hint: "consistency, missed days, time, stress, sleep, mindset, routine",
  },
  {
    key: "access",
    label: "Membership & access",
    color: "#C79A3B",
    hint: "locked trainings, membership, studio, booking a session or consultation, price",
  },
  {
    key: "app",
    label: "App help",
    color: "#7A8199",
    hint: "videos not playing, notifications, account, login, how to use a screen",
  },
  {
    key: "other",
    label: "Something else",
    color: "#9AA0B5",
    hint: "anything that fits none of the above, greetings, small talk",
  },
] as const;
export type CoachTopic = (typeof COACH_TOPICS)[number]["key"];

export function coachTopic(v: unknown): CoachTopic {
  return COACH_TOPICS.some((t) => t.key === v) ? (v as CoachTopic) : "other";
}
export function topicInfo(key: string | null | undefined) {
  return COACH_TOPICS.find((t) => t.key === key) ?? COACH_TOPICS[COACH_TOPICS.length - 1];
}

/** A short, tidy label that groups the same question asked in different words. */
export function cleanTheme(v: unknown): string {
  const s = String(v ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[."'“”]+$/g, "")
    .trim()
    .slice(0, 80);
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
}

export type ThemeRow = {
  theme: string | null;
  topic: string | null;
  feedback?: number | null;
  safety?: boolean | null;
  unsure?: boolean | null;
  user_id?: string;
  created_at?: string;
};
export type ThemeGroup = {
  theme: string;
  topic: CoachTopic;
  asked: number;
  people: number;
  unhelpful: number;
  safety: number;
  unsure: number;
  latest: string;
};

/** Group questions by theme, most asked first. Rows without a theme are skipped. */
export function groupThemes(rows: ThemeRow[]): ThemeGroup[] {
  const map = new Map<string, ThemeGroup & { ids: Set<string> }>();
  for (const r of rows) {
    const theme = cleanTheme(r.theme);
    if (!theme) continue;
    const k = theme.toLowerCase();
    let g = map.get(k);
    if (!g) {
      g = {
        theme,
        topic: coachTopic(r.topic),
        asked: 0,
        people: 0,
        unhelpful: 0,
        safety: 0,
        unsure: 0,
        latest: "",
        ids: new Set(),
      };
      map.set(k, g);
    }
    g.asked++;
    if (r.user_id) g.ids.add(r.user_id);
    if (r.feedback === -1) g.unhelpful++;
    if (r.safety) g.safety++;
    if (r.unsure) g.unsure++;
    if (r.created_at && r.created_at > g.latest) g.latest = r.created_at;
  }
  return [...map.values()]
    .map(({ ids, ...g }) => ({ ...g, people: ids.size || g.asked }))
    .sort((a, b) => b.asked - a.asked || b.latest.localeCompare(a.latest));
}
