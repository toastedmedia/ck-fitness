import "server-only";
import { randomUUID } from "node:crypto";
import { NOTES_LIMIT, readNotes, type AssistantNote } from "@ck/core";
import type { createAdminSupabase } from "@/lib/supabase/admin";

type Db = ReturnType<typeof createAdminSupabase>;
const KEY = "assistant_notes";

/** Business facts the owners told the assistant to remember (studio closures, offers, rules). */
export async function loadNotes(db: Db): Promise<AssistantNote[]> {
  const { data } = await db
    .from("app_settings")
    .select("value")
    .eq("key", KEY)
    .maybeSingle();
  return readNotes((data as { value: unknown } | null)?.value);
}

async function save(db: Db, notes: AssistantNote[]) {
  const { error } = await db
    .from("app_settings")
    .upsert({ key: KEY, value: notes }, { onConflict: "key" });
  if (error) throw new Error(error.message);
}

export async function addNote(db: Db, text: string, by: string): Promise<AssistantNote> {
  const notes = await loadNotes(db);
  if (notes.length >= NOTES_LIMIT)
    throw new Error(`I already remember ${NOTES_LIMIT} notes. Remove some first.`);
  const note = { id: randomUUID().slice(0, 6), text, by, at: new Date().toISOString() };
  await save(db, [...notes, note]);
  return note;
}

export async function removeNote(db: Db, id: string): Promise<AssistantNote | null> {
  const notes = await loadNotes(db);
  const found = notes.find((n) => n.id === id) ?? null;
  if (found)
    await save(
      db,
      notes.filter((n) => n.id !== id),
    );
  return found;
}
