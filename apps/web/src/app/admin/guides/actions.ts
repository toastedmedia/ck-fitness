"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { GUIDE_ROLES, KB_GROUPS, guideSlug, parseSteps } from "@ck/core";
import { ALL_STAFF, OPS, audit, requireStaff } from "@/lib/admin";
import { saveFeedback } from "@/lib/assistant/learning";
import { loadGuides } from "@/lib/knowledge";

/** "This helped" under a guide. */
export async function rateGuide(slug: string): Promise<void> {
  const { user, db } = await requireStaff(ALL_STAFF);
  if ((await loadGuides()).some((g) => g.slug === slug))
    await saveFeedback(db, user.id, { kind: "guide_helpful", guide: slug });
}

/** "Suggest a change" under a guide: waits for an owner in Assistant learning. */
export async function suggestGuideChange(slug: string, text: string): Promise<boolean> {
  const { user, db } = await requireStaff(ALL_STAFF);
  const g = (await loadGuides()).find((x) => x.slug === slug);
  const note = String(text ?? "").trim();
  if (!g || !note) return false;
  return saveFeedback(db, user.id, {
    kind: "guide_change",
    guide: slug,
    question: g.title,
    note,
  });
}

/** Writes a new guide, or the owners' own version of a shipped one. Owners and admins. */
export async function saveGuide(slug: string | null, form: FormData): Promise<void> {
  const { supabase, user, db } = await requireStaff(OPS);
  const str = (k: string, max: number) =>
    String(form.get(k) ?? "")
      .trim()
      .slice(0, max);
  const title = str("title", 140);
  const steps = parseSteps(String(form.get("steps") ?? ""));
  const back = slug ? `/admin/guides/${slug}/edit` : "/admin/guides/new";
  if (title.length < 3 || !steps.length) redirect(`${back}?error=missing`);
  const guides = await loadGuides();
  let address = slug;
  if (!address) {
    const base = guideSlug(title);
    const taken = new Set([...guides.map((g) => g.slug), "new"]);
    address = base;
    for (let i = 2; taken.has(address); i++) address = `${base}-${i}`;
  }
  const href = str("href", 200);
  const row = {
    slug: address,
    place: KB_GROUPS.some((g) => g.key === form.get("place"))
      ? String(form.get("place"))
      : "start",
    title,
    who: form
      .getAll("who")
      .map(String)
      .filter((r) => GUIDE_ROLES.includes(r)),
    minutes: Math.min(60, Math.max(1, Math.round(Number(form.get("minutes")) || 3))),
    href: /^\/admin(?:[/?#]|$)/.test(href) ? href : "/admin",
    keywords: str("keywords", 400),
    steps,
    note: str("note", 800),
    hidden: false,
    updated_at: new Date().toISOString(),
    updated_by: user.id,
  };
  const { error } = await db.from("kb_guides").upsert(row, { onConflict: "slug" });
  if (error) {
    console.error("guide save", error.message);
    redirect(`${back}?error=save`);
  }
  await audit(supabase, user.id, "guide.save", address, { title });
  // Written from a question or a suggestion: that one is answered now.
  const from = String(form.get("from") ?? "");
  if (/^[0-9a-f-]{36}$/i.test(from))
    await db
      .from("assistant_feedback")
      .update({
        status: "approved",
        guide: address,
        decided_by: user.id,
        decided_at: new Date().toISOString(),
      })
      .eq("id", from)
      .eq("status", "open");
  revalidatePath("/admin", "layout");
  redirect(`/admin/guides/${address}?saved=1`);
}

/** Puts a shipped guide back to its original words, or removes one written in Admin. */
export async function removeGuide(slug: string): Promise<void> {
  const { supabase, user, db } = await requireStaff(OPS);
  await db.from("kb_guides").delete().eq("slug", slug);
  await audit(supabase, user.id, "guide.remove", slug, {});
  revalidatePath("/admin", "layout");
  redirect("/admin/guides?removed=1");
}
