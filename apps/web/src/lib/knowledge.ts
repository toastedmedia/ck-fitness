import "server-only";
import { cache } from "react";
import { BASE_GUIDES, guideVisible, mergeGuides, type Guide } from "@ck/core";
import { createAdminSupabase } from "@/lib/supabase/admin";

type Row = {
  slug: string;
  place: string;
  title: string;
  who: string[] | null;
  minutes: number;
  href: string;
  keywords: string;
  steps: string[];
  note: string;
  hidden: boolean;
  updated_at: string;
};

/**
 * Every guide: the ones shipped with the app, with the owners' own versions and additions on top.
 * Read once per request. Before SQL 0055 (or if the database is slow) the shipped guides are used.
 */
export const loadGuides = cache(async (): Promise<Guide[]> => {
  try {
    const { data, error } = await createAdminSupabase()
      .from("kb_guides")
      .select("slug,place,title,who,minutes,href,keywords,steps,note,hidden,updated_at")
      .order("title");
    if (error) return BASE_GUIDES;
    return mergeGuides(
      ((data ?? []) as Row[]).map((r) => ({
        ...r,
        who: r.who ?? [],
        at: [],
        updatedAt: r.updated_at,
      })),
    );
  } catch {
    return BASE_GUIDES;
  }
});

export const guidesFor = async (roles: readonly string[]): Promise<Guide[]> =>
  (await loadGuides()).filter((g) => guideVisible(g, roles));
