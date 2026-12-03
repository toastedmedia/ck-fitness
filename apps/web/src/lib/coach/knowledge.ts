import "server-only";
import {
  formatCatalog,
  helpGuideText,
  type CoachLesson,
  type CoachProgram,
  type CoachSection,
} from "@ck/core";
import { createAdminSupabase } from "@/lib/supabase/admin";

export interface TrainingData {
  programs: CoachProgram[];
  sections: CoachSection[];
  lessons: CoachLesson[];
}
export interface CoachKnowledge {
  data: TrainingData;
  notes: { id: string; title: string; body: string; category: string }[];
  /** The text the coach reads before every chat. Identical between requests until something changes. */
  prompt: string;
  loadedAt: number;
}

const PROGRAM_COLUMNS =
  "id,slug,title,short_description,long_description,access_level,level,duration_label,published,members_included";
const LESSON_COLUMNS =
  "id,section_id,title,content_type,summary,instructions,equipment,safety_notes,duration_minutes,order_index,published";

/** Supabase returns at most 1,000 rows per request: read in pages. */
async function readAll<T>(
  run: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await run(from, from + 999);
    if (error) throw new Error(String((error as { message?: string }).message ?? error));
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

async function loadTrainingData(): Promise<TrainingData> {
  const db = createAdminSupabase();
  let programs: CoachProgram[];
  const first = await db.from("programs").select(PROGRAM_COLUMNS).order("sort_order");
  if (first.error) {
    // Before 0034 (members_included) the column does not exist.
    const { data } = await db
      .from("programs")
      .select(PROGRAM_COLUMNS.replace(",members_included", ""))
      .order("sort_order");
    programs = (data ?? []) as unknown as CoachProgram[];
  } else programs = (first.data ?? []) as CoachProgram[];
  const [sections, lessons] = await Promise.all([
    readAll<CoachSection>((a, b) =>
      db
        .from("program_sections")
        .select("id,program_id,title,section_type,order_index,published")
        .order("id")
        .range(a, b),
    ),
    readAll<CoachLesson>((a, b) =>
      db.from("lessons").select(LESSON_COLUMNS).order("id").range(a, b),
    ),
  ]);
  return { programs, sections, lessons };
}

async function loadNotes() {
  const db = createAdminSupabase();
  const { data, error } = await db
    .from("coach_knowledge")
    .select("id,title,body,category")
    .eq("active", true)
    .order("category")
    .order("title");
  if (error) return [];
  return (data ?? []) as CoachKnowledge["notes"];
}

export function knowledgePrompt(data: TrainingData, notes: CoachKnowledge["notes"]) {
  const notesText = notes.length
    ? notes.map((n) => `### ${n.title} (${n.category})\n${n.body.trim()}`).join("\n\n")
    : "(No coaching notes yet.)";
  return `# CK COACHING NOTES (from the owners and coaches; follow these)\n${notesText}\n\n# HOW THE APP WORKS (use for "how do I..." questions about the app)\n${helpGuideText()}\n\n# CK TRAININGS (every training, published or draft; use the tools for full lesson text and for what this member can open)\n${formatCatalog(data.programs, data.sections, data.lessons)}`;
}

let cached: CoachKnowledge | null = null;
let loading: Promise<CoachKnowledge> | null = null;
const FRESH_MS = 5 * 60 * 1000;

/** What the coach knows about CK. Read again every 5 minutes, or at once after a coaching note changes. */
export async function getCoachKnowledge(): Promise<CoachKnowledge> {
  if (cached && Date.now() - cached.loadedAt < FRESH_MS) return cached;
  if (!loading)
    loading = (async () => {
      const [data, notes] = await Promise.all([loadTrainingData(), loadNotes()]);
      const next = {
        data,
        notes,
        prompt: knowledgePrompt(data, notes),
        loadedAt: Date.now(),
      };
      cached = next;
      return next;
    })().finally(() => {
      loading = null;
    });
  return loading;
}

export function forgetCoachKnowledge() {
  cached = null;
}
