/* eslint-disable @next/next/no-img-element */
import type { Metadata } from "next";
import Link from "next/link";
import { STAT_ICONS, StatCard } from "@/components/admin/StatCard";
import { ABtn, Flash, H1, Panel, Status, aInput } from "@/components/admin/ui";
import { CONTENT, requireStaff } from "@/lib/admin";
import { createProgram, updateProgramAccess } from "../actions";

export const metadata: Metadata = { title: "Trainings" };

const ICON = {
  live: "M12 3a9 9 0 100 18 9 9 0 000-18zM8 12l3 3 5-6",
  draft: "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4",
  play: "M4 5h16v14H4zM10 9v6l5-3z",
};
const ACCESS: Record<string, string> = {
  free: "Free",
  member: "Member",
  premium_preview: "Premium preview",
  coach_only: "Coach only",
  hidden: "Hidden",
};
const FILTERS = [
  ["all", "All trainings", "#141B36"],
  ["live", "Published", "#2F8A4E"],
  ["draft", "Drafts", "#C79A3B"],
  ["free", "Free", "#2E7FC0"],
  ["member", "Member", "#5B4BD6"],
  ["selected", "Selected members only", "#D9578A"],
] as const;
type FilterKey = (typeof FILTERS)[number][0];

export default async function AdminPrograms({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; show?: string }>;
}) {
  const sp = await searchParams;
  const { supabase, db } = await requireStaff([...CONTENT, "coach"]);
  const { data } = await supabase
    .from("programs")
    .select("*")
    .order("sort_order")
    .order("created_at", { ascending: false });
  const rows = (data ?? []) as {
    id: string;
    title: string;
    slug: string;
    access_level: string;
    published: boolean;
    featured: boolean;
    duration_label: string | null;
    cover_path: string | null;
    members_included?: boolean;
  }[];
  // One cheap count per training (there are only a handful): lessons and people enrolled.
  const perProgram = await Promise.all(
    rows.map(async (p) => {
      const [lessons, enrolled] = await Promise.all([
        db
          .from("lessons")
          .select("id,program_sections!inner(program_id)", { count: "exact", head: true })
          .eq("program_sections.program_id", p.id),
        db
          .from("program_enrollments")
          .select("id", { count: "exact", head: true })
          .eq("program_id", p.id),
      ]);
      return [
        p.id,
        { lessons: lessons.count ?? 0, enrolled: enrolled.count ?? 0 },
      ] as const;
    }),
  );
  const facts = new Map(perProgram);
  const sum = (k: "lessons" | "enrolled") => perProgram.reduce((n, [, f]) => n + f[k], 0);

  const match = (k: FilterKey, p: (typeof rows)[number]) =>
    k === "live"
      ? p.published
      : k === "draft"
        ? !p.published
        : k === "free"
          ? p.access_level === "free"
          : k === "member"
            ? p.access_level === "member"
            : k === "selected"
              ? p.members_included === false
              : true;
  const show: FilterKey = FILTERS.some(([k]) => k === sp.show)
    ? (sp.show as FilterKey)
    : "all";
  const shown = rows.filter((p) => match(show, p));
  const published = rows.filter((p) => p.published).length;

  return (
    <>
      <H1
        sub="Every training members can follow. Open one to build its weeks and lessons, or create a new draft."
        right={
          <Link
            href="/admin/programs/import"
            className="inline-flex min-h-10 items-center rounded-xl border border-[#dfe3ec] bg-white px-4 text-xs font-bold text-brand shadow-sm hover:border-brand/40"
          >
            Import from spreadsheet
          </Link>
        }
      >
        Trainings and content
      </H1>
      {sp.error ? <Flash bad>Please enter a training title.</Flash> : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard
          icon={ICON.live}
          color="#2F8A4E"
          label="Published"
          value={published}
          note={<span className="text-muted">members can see these</span>}
        />
        <StatCard
          icon={ICON.draft}
          color="#C79A3B"
          label="Drafts"
          value={rows.length - published}
          note={<span className="text-muted">only staff see these</span>}
        />
        <StatCard
          icon={ICON.play}
          color="#5B4BD6"
          label="Lessons"
          value={sum("lessons").toLocaleString("en-CA")}
          note={<span className="text-muted">across all trainings</span>}
        />
        <StatCard
          icon={STAT_ICONS.users}
          color="#2E7FC0"
          label="Members enrolled"
          value={sum("enrolled").toLocaleString("en-CA")}
          note={<span className="text-muted">started a training</span>}
        />
      </div>

      <Panel title="New training">
        <form action={createProgram} className="flex flex-wrap items-end gap-2">
          <label className="min-w-60 flex-1 text-xs font-bold text-brand">
            Title
            <input
              name="title"
              required
              maxLength={120}
              className={aInput}
              placeholder="For example, 8-Week Strength Builder"
            />
          </label>
          <ABtn variant="primary">Create draft</ABtn>
        </form>
      </Panel>

      <nav
        aria-label="Filter trainings"
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"
      >
        {FILTERS.map(([k, l, color]) => {
          const on = show === k;
          return (
            <Link
              key={k}
              href={k === "all" ? "/admin/programs" : `/admin/programs?show=${k}`}
              aria-current={on ? "page" : undefined}
              className={`rounded-2xl p-3 ring-1 transition ${on ? "text-white shadow-[0_6px_18px_rgba(20,27,54,0.18)] ring-transparent" : "bg-white ring-[#eef0f5] hover:ring-line"}`}
              style={on ? { background: color } : undefined}
            >
              <span
                className="block font-display text-2xl leading-none"
                style={on ? undefined : { color }}
              >
                {rows.filter((p) => match(k, p)).length}
              </span>
              <span className={`mt-1 block text-xs font-bold ${on ? "" : "text-muted"}`}>
                {l}
              </span>
            </Link>
          );
        })}
      </nav>

      {shown.length === 0 ? (
        <Panel>
          <p className="text-sm text-muted">
            {rows.length === 0
              ? "No trainings yet. Create the first one above."
              : "No trainings in this group."}
          </p>
        </Panel>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((p) => {
            const f = facts.get(p.id) ?? { lessons: 0, enrolled: 0 };
            return (
              <li
                key={p.id}
                className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-[0_2px_14px_rgba(20,27,54,0.08)] ring-1 ring-[#eef0f5]"
              >
                <Link
                  href={`/admin/programs/${p.id}`}
                  className="relative block aspect-video bg-brand"
                  tabIndex={-1}
                  aria-hidden="true"
                >
                  {p.cover_path ? (
                    <img
                      src={`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/program-thumbnails/${p.cover_path}`}
                      alt=""
                      className="size-full object-cover"
                    />
                  ) : (
                    <span className="grid size-full place-items-center text-xs font-bold text-on-brand/70">
                      No cover image yet
                    </span>
                  )}
                  <span className="absolute left-3 top-3 flex flex-wrap gap-1">
                    <Status tone={p.published ? "ok" : "warn"}>
                      {p.published ? "Published" : "Draft"}
                    </Status>
                    {p.featured ? <Status tone="mute">Featured</Status> : null}
                  </span>
                </Link>
                <div className="flex flex-1 flex-col gap-3 p-4">
                  <div>
                    <Link
                      href={`/admin/programs/${p.id}`}
                      className="font-display text-lg leading-tight text-brand hover:underline focus-visible:underline"
                    >
                      {p.title}
                    </Link>
                    <span className="block text-xs text-muted">/{p.slug}</span>
                  </div>
                  <dl className="grid grid-cols-3 gap-2 rounded-xl bg-page p-2 text-center">
                    <div>
                      <dt className="text-[11px] font-semibold text-muted">Lessons</dt>
                      <dd className="font-display text-lg tabular-nums text-brand">
                        {f.lessons}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold text-muted">Enrolled</dt>
                      <dd className="font-display text-lg tabular-nums text-brand">
                        {f.enrolled}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold text-muted">Length</dt>
                      <dd className="truncate pt-1 text-xs font-bold text-brand">
                        {p.duration_label ?? "-"}
                      </dd>
                    </div>
                  </dl>
                  <p className="text-xs text-muted">
                    Access: {ACCESS[p.access_level] ?? p.access_level}
                    {p.members_included === false ? " · selected members only" : ""}
                  </p>
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
                    <form
                      action={updateProgramAccess.bind(null, p.id)}
                      className="flex items-center gap-1"
                    >
                      <select
                        name="access_level"
                        defaultValue={p.access_level}
                        aria-label={`Access for ${p.title}`}
                        className="min-h-9 rounded-lg border border-[#dfe3ec] bg-surface px-2 text-xs"
                      >
                        <option value="free">Free</option>
                        <option value="member">Member</option>
                        <option value="premium_preview">Premium preview</option>
                        <option value="coach_only">Coach only</option>
                        <option value="hidden">Hidden</option>
                      </select>
                      <ABtn variant="ghost" className="min-h-9 px-3">
                        Set
                      </ABtn>
                    </form>
                    <Link
                      href={`/admin/programs/${p.id}`}
                      className="inline-flex min-h-9 items-center rounded-xl bg-brand px-4 text-xs font-bold text-on-brand shadow-sm"
                    >
                      Edit
                    </Link>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
