import { BASE_GUIDES } from "./knowledge-guides";

/** Staff knowledge base (Admin -> Knowledge base) and what the Assistant learns from staff. */
export interface Guide {
  slug: string;
  /** One of KB_GROUPS. */
  place: string;
  title: string;
  /** Staff roles it is for; empty = everyone. */
  who: string[];
  minutes: number;
  /** Where "Take me to the page" goes. */
  href: string;
  /** Admin addresses whose "How this works" opens it; "*" stands for one part of the address. */
  at: string[];
  keywords: string;
  steps: string[];
  note: string;
  /** True when an owner wrote or changed it in Admin. */
  edited?: boolean;
  updatedAt?: string | null;
}

export { BASE_GUIDES };

export const KB_GROUPS = [
  { key: "start", label: "Start here" },
  { key: "people", label: "People" },
  { key: "coach", label: "Ask Coach" },
  { key: "content", label: "Content" },
  { key: "messages", label: "Messages" },
  { key: "money", label: "Money" },
  { key: "settings", label: "Settings" },
  { key: "assistant", label: "The Assistant" },
] as const;

/** Reading order for a new person in each job. */
export const KB_PATHS = [
  {
    key: "owner",
    label: "Owner or admin",
    roles: ["owner", "admin"],
    slugs: [
      "first-day",
      "daily-routine",
      "became-client",
      "give-access",
      "use-assistant",
      "teach-assistant",
    ],
  },
  {
    key: "coach",
    label: "Coach",
    roles: ["coach"],
    slugs: ["first-day", "call-list", "new-lead", "consults", "teach-coach", "rules"],
  },
  {
    key: "support",
    label: "Support",
    roles: ["support"],
    slugs: ["first-day", "support", "find-member", "sign-in", "community", "rules"],
  },
  {
    key: "content",
    label: "Content",
    roles: ["content_manager"],
    slugs: ["first-day", "new-training", "video", "meal-plan", "banner"],
  },
] as const;

const ROLE_NAMES: Record<string, string> = {
  owner: "owner",
  admin: "admin",
  coach: "coach",
  support: "support",
  content_manager: "content",
};
export const GUIDE_ROLES = Object.keys(ROLE_NAMES);

/** "Owner, admin, coach" or "Everyone". */
export function guideWho(who: string[]): string {
  const t = GUIDE_ROLES.filter((r) => who.includes(r)).map((r) => ROLE_NAMES[r]);
  if (!t.length || t.length === GUIDE_ROLES.length) return "Everyone";
  const s = t.join(", ");
  return s[0].toUpperCase() + s.slice(1);
}

/** A guide shows to the roles it is for; owners and admins see every guide. */
export const guideVisible = (g: Pick<Guide, "who">, roles: readonly string[]): boolean =>
  !g.who.length || roles.some((r) => r === "owner" || r === "admin" || g.who.includes(r));

/** Guides saved in Admin win over the shipped ones with the same address; hidden ones drop out. */
export function mergeGuides(
  saved: (Guide & { hidden?: boolean })[],
  base: Guide[] = BASE_GUIDES,
): Guide[] {
  const by = new Map(saved.map((g) => [g.slug, g]));
  const known = new Set(base.map((g) => g.slug));
  return [
    ...base.map((g) => {
      const s = by.get(g.slug);
      return s ? { ...s, at: s.at.length ? s.at : g.at, edited: true } : g;
    }),
    ...saved.filter((g) => !known.has(g.slug)).map((g) => ({ ...g, edited: true })),
  ].filter((g) => !(g as { hidden?: boolean }).hidden);
}

/**
 * The guide for the page someone is on. The most exact match wins: the same view (?tab=, ?view=)
 * before the plain page, and a fixed address before one with "*".
 */
export function guideForPage(
  path: string,
  params: Record<string, string>,
  guides: Guide[],
): Guide | null {
  const parts = path.replace(/\/$/, "").split("/");
  let best: Guide | null = null;
  let score = -1;
  for (const g of guides)
    for (const at of g.at) {
      const [p, q] = at.split("?");
      const want = p.split("/");
      if (want.length !== parts.length) continue;
      if (!want.every((w, i) => w === "*" || w === parts[i])) continue;
      const query = [...new URLSearchParams(q ?? "")];
      if (!query.every(([k, v]) => params[k] === v)) continue;
      const s = query.length * 10 + want.filter((w) => w !== "*").length;
      if (s > score) {
        score = s;
        best = g;
      }
    }
  return best;
}

const STOP = new Set(
  "a an the how do i we you to of in on for is are can and or my our me it its this that with what when where who does did".split(
    " ",
  ),
);
/** Words that carry meaning, lower case, with a light plural/verb trim so "members" finds "member". */
export function guideWords(s: string): string[] {
  return [
    ...new Set(
      s
        .toLowerCase()
        .replace(/[^a-z0-9 ]+/g, " ")
        .split(" ")
        .filter((w) => w.length > 1 && !STOP.has(w))
        .map((w) => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, "") : w)),
    ),
  ];
}

/** Search: every word must appear somewhere; titles count most, then the words people use. */
export function searchGuides(q: string, guides: Guide[]): Guide[] {
  const words = guideWords(q);
  if (!words.length) return [];
  return guides
    .map((g) => {
      const t = g.title.toLowerCase();
      const k = g.keywords.toLowerCase();
      const b = `${g.steps.join(" ")} ${g.note}`.toLowerCase();
      let s = 0;
      for (const w of words) {
        const hit = t.includes(w) ? 3 : k.includes(w) ? 2 : b.includes(w) ? 1 : 0;
        if (!hit) return { g, s: 0 };
        s += hit;
      }
      return { g, s };
    })
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.g);
}

export const guideSlug = (title: string): string =>
  title
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "guide";

/** One step per line; leading numbers and bullets are dropped. */
export const parseSteps = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((l) =>
      l
        .replace(/^\s*(?:\d+[.)]|[-*•])\s*/, "")
        .trim()
        .slice(0, 400),
    )
    .filter(Boolean)
    .slice(0, 12);

/** The guides as text for the Assistant, each with the address to link. */
export function guidesBlock(guides: Guide[]): string {
  if (!guides.length) return "";
  return `STAFF GUIDES (the knowledge base; how the team does each job)\n\n${guides
    .map(
      (g) =>
        `## ${g.title}\nGuide: /admin/guides/${g.slug} · Page: ${g.href} · For: ${guideWho(g.who)}\n${g.steps
          .map((s, i) => `${i + 1}. ${s}`)
          .join("\n")}${g.note ? `\nGood to know: ${g.note}` : ""}`,
    )
    .join("\n\n")}`;
}

// ---------------------------------------------------------------- what the Assistant learns

/** The same question in other words should count as one: sorted key words. */
export const questionKey = (q: string): string =>
  guideWords(q).sort().join(" ").slice(0, 200);

export interface Correction {
  question: string;
  note: string;
}

/** Approved corrections, as rules for the Assistant (newest last wins). */
export function correctionsBlock(list: Correction[]): string {
  const rows = list.filter((c) => c.note.trim());
  if (!rows.length) return "";
  return `CORRECTIONS APPROVED BY THE OWNERS (these win over anything else you were told)\n${rows
    .map((c) => `- Asked "${c.question.slice(0, 200)}": ${c.note.slice(0, 600)}`)
    .join("\n")}`;
}

/** Share of rated answers marked helpful, or null when nothing was rated. */
export const helpfulScore = (helpful: number, wrong: number): number | null =>
  helpful + wrong ? Math.round((helpful / (helpful + wrong)) * 100) : null;

export interface WeeklyReview {
  week: string;
  made_at: string;
  helpful: number;
  wrong: number;
  /** New questions it could not answer. */
  unanswered: number;
  /** Corrections and guides approved that week. */
  learned: number;
  /** Drafts an owner changed before sending. */
  edits: number;
  summary: string;
  /** How many unanswered questions got a suggested guide. */
  suggested: number;
}

const n = (v: unknown) => Math.max(0, Math.round(Number(v) || 0));
export function readReview(v: unknown): WeeklyReview | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.week !== "string") return null;
  return {
    week: o.week,
    made_at: String(o.made_at ?? ""),
    helpful: n(o.helpful),
    wrong: n(o.wrong),
    unanswered: n(o.unanswered),
    learned: n(o.learned),
    edits: n(o.edits),
    summary: String(o.summary ?? "").slice(0, 1200),
    suggested: n(o.suggested),
  };
}

/** The plain version of the weekly summary, used when the AI is not available. */
export function reviewSummary(
  r: Omit<WeeklyReview, "summary" | "week" | "made_at">,
): string {
  const s = helpfulScore(r.helpful, r.wrong);
  const parts = [
    s == null
      ? "Nobody rated an answer last week."
      : `${s}% of the ${r.helpful + r.wrong} rated answers were helpful.`,
  ];
  if (r.unanswered)
    parts.push(
      `${r.unanswered} question${r.unanswered === 1 ? "" : "s"} had no guide to answer from.`,
    );
  if (r.learned)
    parts.push(`It learned ${r.learned} new thing${r.learned === 1 ? "" : "s"}.`);
  return parts.join(" ");
}
