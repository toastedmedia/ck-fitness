import "server-only";
import type { AppContext } from "@/lib/app";
import { coverUrl } from "@/lib/programs";
import { createAdminSupabase } from "@/lib/supabase/admin";

/**
 * Lesson thumbnails for the given lessons (path in the public "program-thumbnails" bucket).
 * The member-facing lesson list does not include thumbnails, and locked lessons are not readable
 * by free accounts, so the server reads only these two columns. The pictures are public anyway;
 * no lesson text or video is exposed. Returns an empty map if anything fails (pages still work).
 */
export async function lessonThumbs(ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter(Boolean))].slice(0, 500);
  const out = new Map<string, string>();
  if (!unique.length) return out;
  try {
    const { data } = await createAdminSupabase()
      .from("lessons")
      .select("id,thumbnail_path")
      .in("id", unique);
    for (const row of (data ?? []) as { id: string; thumbnail_path: string | null }[]) {
      const url = coverUrl(row.thumbnail_path);
      if (url) out.set(row.id, url);
    }
  } catch {
    // No thumbnails: cards fall back to the training cover.
  }
  return out;
}

export interface ContinueItem {
  programId: string;
  slug: string;
  title: string;
  pct: number;
  /** Next lesson (her current step), if any. */
  nextTitle: string | null;
  nextHref: string | null;
  /** Next lesson's thumbnail, else the training cover. */
  image: string | null;
  /** True when the image is the 2:1 training cover (no lesson thumbnail): shown whole, not cropped. */
  imageIsCover: boolean;
  done: boolean;
}

/**
 * Trainings she has started, newest first, with progress and her next lesson (for the
 * "Continue training" cards on Home and Trainings). Finished trainings come last.
 */
export async function continueTraining(ctx: AppContext): Promise<ContinueItem[]> {
  const { supabase, user } = ctx;
  const { data: enr } = await supabase
    .from("program_enrollments")
    .select(
      "program_id,status,current_lesson_id,started_at,programs(slug,title,cover_path)",
    )
    .eq("user_id", user.id)
    .order("started_at", { ascending: false })
    .limit(8);
  type Enr = {
    program_id: string;
    status: string;
    current_lesson_id: string | null;
    programs: { slug: string; title: string; cover_path: string | null } | null;
  };
  const rows = ((enr ?? []) as unknown as Enr[]).filter((e) => e.programs);
  if (!rows.length) return [];
  const programIds = rows.map((r) => r.program_id);
  const { data: sections } = await supabase
    .from("program_sections")
    .select("id,program_id")
    .in("program_id", programIds);
  const sectionProgram = new Map(
    ((sections ?? []) as { id: string; program_id: string }[]).map((s) => [
      s.id,
      s.program_id,
    ]),
  );
  const [{ data: lessons }, { data: done }] = await Promise.all([
    sectionProgram.size
      ? supabase
          .from("lesson_outline")
          .select("id,title,section_id")
          .in("section_id", [...sectionProgram.keys()])
      : Promise.resolve({ data: [] }),
    supabase
      .from("lesson_progress")
      .select("lesson_id")
      .eq("user_id", user.id)
      .not("completed_at", "is", null),
  ]);
  const doneSet = new Set(
    ((done ?? []) as { lesson_id: string }[]).map((d) => d.lesson_id),
  );
  const total = new Map<string, number>(),
    completed = new Map<string, number>(),
    titles = new Map<string, string>();
  for (const l of (lessons ?? []) as {
    id: string;
    title: string;
    section_id: string;
  }[]) {
    const pid = sectionProgram.get(l.section_id);
    if (!pid) continue;
    titles.set(l.id, l.title);
    total.set(pid, (total.get(pid) ?? 0) + 1);
    if (doneSet.has(l.id)) completed.set(pid, (completed.get(pid) ?? 0) + 1);
  }
  const thumbs = await lessonThumbs(
    rows.map((r) => r.current_lesson_id ?? "").filter(Boolean),
  );
  const items = rows.map((r): ContinueItem => {
    const p = r.programs!;
    const t = total.get(r.program_id) ?? 0;
    const isDone = r.status === "completed";
    const next = !isDone && r.current_lesson_id ? r.current_lesson_id : null;
    return {
      programId: r.program_id,
      slug: p.slug,
      title: p.title,
      pct: isDone
        ? 100
        : t
          ? Math.round(((completed.get(r.program_id) ?? 0) / t) * 100)
          : 0,
      nextTitle: next ? (titles.get(next) ?? null) : null,
      nextHref: next && titles.has(next) ? `/programs/${p.slug}/${next}` : null,
      image: (next && thumbs.get(next)) || coverUrl(p.cover_path),
      imageIsCover: !(next && thumbs.get(next)),
      done: isDone,
    };
  });
  return [...items.filter((i) => !i.done), ...items.filter((i) => i.done)];
}
