import type { Metadata } from "next";
import { StatCard } from "@/components/admin/StatCard";
import { ABtn, Flash, H1, Panel, aInput } from "@/components/admin/ui";
import { CONTENT, requireStaff } from "@/lib/admin";
import { addTag, deleteTag } from "../actions";

export const metadata: Metadata = { title: "Tags" };

const GROUPS = [
  ["category", "Category", "#5B4BD6"],
  ["goal", "Goal", "#2F8A4E"],
  ["delivery", "Where (home, gym...)", "#2E7FC0"],
  ["equipment", "Equipment", "#D9772A"],
  ["duration", "Duration", "#D9578A"],
];
const TAG_ICON = "M3 12V4h8l10 10-8 8zM7.5 7.5h.01";

export default async function AdminTags({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const { supabase } = await requireStaff(CONTENT);
  const [{ data }, { data: mapped }] = await Promise.all([
    supabase
      .from("content_tags")
      .select("id,tag_group,label")
      .order("tag_group")
      .order("sort_order"),
    supabase.from("program_tag_map").select("program_id,tag_id"),
  ]);
  const tags = (data ?? []) as { id: string; tag_group: string; label: string }[];
  const links = (mapped ?? []) as { program_id: string; tag_id: string }[];
  const used = new Map<string, number>();
  for (const m of links) used.set(m.tag_id, (used.get(m.tag_id) ?? 0) + 1);
  const tagged = new Set(links.map((m) => m.program_id)).size;
  const unused = tags.filter((t) => !used.get(t.id)).length;
  return (
    <>
      <H1 sub="Labels that group trainings for members, so they can find the right one by goal, place or equipment.">
        Training tags
      </H1>
      {sp.saved ? <Flash>Saved.</Flash> : null}
      {sp.error ? (
        <Flash bad>That tag could not be added. It may already exist.</Flash>
      ) : null}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <StatCard
          icon={TAG_ICON}
          color="#141B36"
          label="Tags"
          value={tags.length}
          note={<span className="text-muted">in {GROUPS.length} types</span>}
        />
        <StatCard
          icon="M4 5h16v14H4zM10 9v6l5-3z"
          color="#2F8A4E"
          label="Trainings tagged"
          value={tagged}
          note={
            <span className="text-muted">tick tags on a training&apos;s Details</span>
          }
        />
        <StatCard
          icon="M12 3a9 9 0 100 18 9 9 0 000-18zM8 12h8"
          color="#C79A3B"
          label="Not used yet"
          value={unused}
          note={<span className="text-muted">tags on no training</span>}
        />
      </div>
      <Panel title="Add a tag">
        <form action={addTag} className="flex flex-wrap items-end gap-2">
          <label className="text-xs font-bold text-brand">
            Type
            <select name="group" className={aInput}>
              {GROUPS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-48 flex-1 text-xs font-bold text-brand">
            Name
            <input name="label" required maxLength={60} className={aInput} />
          </label>
          <ABtn variant="primary">Add</ABtn>
        </form>
      </Panel>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {GROUPS.map(([g, label, color]) => {
          const list = tags.filter((t) => t.tag_group === g);
          return (
            <Panel key={g}>
              <h2 className="mb-3 flex items-center gap-2 font-display text-base text-brand">
                <span className="size-3 rounded-full" style={{ background: color }} />
                {label}
                <span className="ml-auto text-xs font-bold text-muted">
                  {list.length}
                </span>
              </h2>
              {list.length === 0 ? (
                <p className="text-sm text-muted">No tags of this type yet.</p>
              ) : (
                <ul className="flex flex-wrap gap-2">
                  {list.map((t) => (
                    <li
                      key={t.id}
                      className="flex items-center gap-1 rounded-full bg-page px-3 py-1 text-sm ring-1 ring-[#eef0f5]"
                    >
                      <span className="font-semibold text-brand">{t.label}</span>
                      <span
                        className="text-[11px] text-muted"
                        title="Trainings with this tag"
                      >
                        · {used.get(t.id) ?? 0}
                      </span>
                      <form action={deleteTag.bind(null, t.id)}>
                        <button
                          aria-label={`Delete ${t.label}`}
                          className="ml-1 text-muted hover:text-danger"
                        >
                          ×
                        </button>
                      </form>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          );
        })}
      </div>
    </>
  );
}
