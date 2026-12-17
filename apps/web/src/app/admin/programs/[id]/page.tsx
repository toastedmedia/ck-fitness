import { HowButton } from "@/components/admin/Guides";
import type { Metadata } from "next";
import Link from "next/link";
import { TRAINING_ANNOUNCE_DEFAULT, personName } from "@ck/core";
import { loadProgramEmail, welcomeLog } from "@/lib/email/training";
import { notFound } from "next/navigation";
import {
  ABtn,
  Flash,
  Panel,
  Status,
  aInput,
  tabBar,
  tabCls,
  Back,
} from "@/components/admin/ui";
import { STAT_ICONS, StatCard } from "@/components/admin/StatCard";
import { Ring } from "@/components/admin/TrendChart";
import { ActionMenu as Menu } from "@/components/admin/ActionMenu";
import { AjaxForm } from "@/components/admin/AjaxForm";
import { FilePick } from "@/components/admin/FilePick";
import { ImageInput } from "@/components/admin/ImageInput";
import { OutlineDnd } from "@/components/admin/OutlineDnd";
import { ImagePreview } from "@/components/admin/ImagePreview";
import { LessonPreview } from "@/components/admin/LessonPreview";
import { VideoUploader } from "@/components/admin/VideoUploader";
import { CONTENT, requireStaff } from "@/lib/admin";
import { loadProgramProgress } from "@/lib/program-progress";
import { coverUrl } from "@/lib/programs";
import {
  addSection,
  applyLearningToAll,
  createLesson,
  deleteLesson,
  deleteSection,
  duplicateLesson,
  duplicateSection,
  giveProgramAccess,
  removeProgramMember,
  saveTrainingWelcome,
  sendTrainingWelcome,
  announceTraining,
  moveLesson,
  moveSection,
  publishProgram,
  saveLesson,
  unpublishProgram,
  updateProgram,
  updateProgramSettings,
  updateSection,
  setSectionPublished,
} from "../../actions";

export const metadata: Metadata = { title: "Edit training" };

const ACCESS = [
  ["free", "Free"],
  ["member", "Member"],
  ["premium_preview", "Premium preview"],
  ["coach_only", "Coach only"],
  ["hidden", "Hidden"],
];
const lab = "text-xs font-bold text-brand";

export default async function EditProgram({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, roles, db } = await requireStaff([...CONTENT, "coach"]);
  const canEdit = roles.some((r) => (CONTENT as string[]).includes(r));
  const canGive = roles.some((r) => r === "owner" || r === "admin");
  const { data: p } = await supabase
    .from("programs")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!p) notFound();
  const [{ data: sections }, { data: tags }, { data: mapped }] = await Promise.all([
    supabase
      .from("program_sections")
      .select("*")
      .eq("program_id", id)
      .order("order_index"),
    supabase
      .from("content_tags")
      .select("id,tag_group,label")
      .order("tag_group")
      .order("sort_order"),
    supabase.from("program_tag_map").select("tag_id").eq("program_id", id),
  ]);
  const secs = (sections ?? []) as {
    id: string;
    title: string;
    section_type: string;
    order_index: number;
    published: boolean;
    /** From 0056. */
    description?: string;
    image_path?: string | null;
  }[];
  const { data: lessons } = secs.length
    ? await supabase
        .from("lessons")
        .select("*")
        .in(
          "section_id",
          secs.map((s) => s.id),
        )
        .order("order_index")
    : { data: [] };
  const byTag = new Set(((mapped ?? []) as { tag_id: string }[]).map((m) => m.tag_id));
  const tagGroups = new Map<string, { id: string; label: string }[]>();
  for (const t of (tags ?? []) as { id: string; tag_group: string; label: string }[])
    tagGroups.set(t.tag_group, [...(tagGroups.get(t.tag_group) ?? []), t]);
  const cover = coverUrl(p.cover_path);
  const problems = sp.problems?.split("|").filter(Boolean) ?? [];
  const errorText: Record<string, string> = {
    cover: "Cover must be a JPG, PNG or WebP under 2 MB.",
    resource: "Resource must be a PDF or image under 4 MB.",
    save: "That did not save. Please try again.",
    section: "Please enter a section title.",
    lesson: "Please enter a lesson title.",
    email: "Please enter a valid email address.",
    nouser:
      "No member has that email yet. Add them first under Users, then give access here.",
    welcome: "Please write a subject and a message for the welcome email.",
    announce: "Please write a subject and a message for the announcement.",
    nodb: "Training emails need database change 0035. Run it in Supabase first.",
    noemail: "Email is not set up (or your account has no email address).",
    send: "The email could not be sent. Please try again.",
    confirm: "Tick the box to confirm before sending to everyone.",
    draft: "Publish the training first, then announce it.",
  };

  type LessonRow = Record<string, string | number | boolean | null>;
  const all = (lessons ?? []) as LessonRow[];
  const selLesson = all.find((l) => String(l.id) === sp.lesson) ?? null;
  const selWeek = selLesson
    ? (secs.find((x) => x.id === selLesson.section_id) ?? null)
    : (secs.find((x) => x.id === sp.week) ?? null);
  const view = selLesson
    ? "lesson"
    : selWeek
      ? "week"
      : sp.view === "settings"
        ? "settings"
        : sp.view === "progress"
          ? "progress"
          : sp.view === "access"
            ? "access"
            : sp.view === "emails"
              ? "emails"
              : "details";
  const progress = view === "progress" ? await loadProgramProgress(db, id) : null;
  // Selected members page: who has this training given to them, and everyone who signed up (picker).
  type Person = {
    user_id: string;
    email: string | null;
    first_name: string | null;
    last_name: string | null;
  };
  const [grantRes, peopleRes] =
    view === "access"
      ? await Promise.all([
          db
            .from("program_grants")
            .select("user_id,created_at")
            .eq("program_id", id)
            .order("created_at", { ascending: false }),
          db
            .from("profiles")
            .select("user_id,email,first_name,last_name")
            .not("email", "is", null)
            .order("first_name")
            .limit(5000),
        ])
      : [{ data: [] }, { data: [] }];
  const people = (peopleRes.data ?? []) as Person[];
  const personOf = new Map(people.map((x) => [x.user_id, x]));
  const nameOf = (x: Person | undefined) => personName(x) || x?.email || "Unknown";
  const selected = (
    (grantRes.data ?? []) as { user_id: string; created_at: string }[]
  ).map((g) => ({ ...g, person: personOf.get(g.user_id) }));
  const selectedIds = new Set(selected.map((g) => g.user_id));
  // Welcome email and announcements (Emails page; welcome status also on Selected members).
  const mailView = view === "access" || view === "emails";
  const [welcome, sentLog, givenCount, pastAnnounce] = mailView
    ? await Promise.all([
        loadProgramEmail(db, id),
        welcomeLog(db, id),
        view === "emails"
          ? db
              .from("program_grants")
              .select("user_id")
              .eq("program_id", id)
              .then((r) =>
                ((r.data ?? []) as { user_id: string }[]).map((g) => g.user_id),
              )
          : Promise.resolve(selected.map((g) => g.user_id)),
        view === "emails"
          ? db
              .from("email_campaigns")
              .select("id,name,status,total,sent,created_at")
              .eq("audience->>training", id)
              .order("created_at", { ascending: false })
              .limit(10)
              .then(
                (r) =>
                  (r.data ?? []) as {
                    id: string;
                    name: string;
                    status: string;
                    total: number;
                    sent: number;
                    created_at: string;
                  }[],
              )
          : Promise.resolve([]),
      ])
    : [null, new Map<string, string>(), [] as string[], []];
  const notWelcomed = givenCount.filter((u) => !sentLog.has(u)).length;
  const q = (sp.q ?? "").trim().toLowerCase();
  const filtered = (progress?.members ?? []).filter(
    (m) => !q || m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q),
  );
  const PAGE = 25;
  const pageNo = Math.max(1, parseInt(sp.page ?? "1", 10) || 1);
  const pageRows = filtered.slice((pageNo - 1) * PAGE, pageNo * PAGE);
  const fmtDay = (iso: string | null) =>
    iso
      ? new Intl.DateTimeFormat("en-CA", {
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "America/Vancouver",
        }).format(new Date(iso))
      : "-";
  const lessonsOf = (sid: string) => all.filter((l) => l.section_id === sid);
  // A "phase" that still holds lessons (older trainings were built that way) is shown as a normal
  // section so its lessons stay visible; only an empty phase is a heading.
  const isHeading = (x: { id: string; section_type: string }) =>
    x.section_type === "phase" && lessonsOf(x.id).length === 0;
  const KIND: Record<string, string> = { phase: "Phase", week: "Week", module: "Module" };
  const kindOf = (t: string) => KIND[t] ?? "Week";
  const weeksIn = (phaseIdx: number) => {
    let n = 0;
    for (let i = phaseIdx + 1; i < secs.length && !isHeading(secs[i]); i++) n++;
    return n;
  };
  const row = (active: boolean) =>
    `relative flex items-center gap-1 rounded-xl hover:bg-page ${active ? "bg-page" : ""}`;

  return (
    <>
      <Back href="/admin/programs">All trainings</Back>
      <section className="overflow-hidden rounded-[14px] border border-[#e3e5ee] bg-white">
        <div className="flex flex-wrap items-center gap-5 p-5">
          <div className="aspect-video w-40 shrink-0 overflow-hidden rounded-xl bg-[#eceef5]">
            {cover ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={cover} alt="" className="size-full object-cover" />
            ) : (
              <span className="grid size-full place-items-center text-[11px] text-muted">
                No cover yet
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-[26px] leading-tight text-brand md:text-[30px]">
              {p.title}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`rounded-full px-2.5 py-0.5 font-bold ${p.published ? "bg-[#2F8A4E] text-white" : "bg-accent text-on-accent"}`}
              >
                {p.published ? "Published" : "Draft"}
              </span>
              <span className="rounded-full bg-[#eceef5] px-2.5 py-0.5 font-bold text-brand">
                {{
                  free: "Free",
                  member: "Member",
                  premium_preview: "Premium preview",
                  coach_only: "Coach only",
                  hidden: "Hidden",
                }[String(p.access_level)] ?? String(p.access_level)}
              </span>
              {p.members_included === false ? (
                <span className="rounded-full bg-[#D9578A] px-2.5 py-0.5 font-bold">
                  Selected members only
                </span>
              ) : null}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/admin/programs/${id}/preview?as=free`}
              className="inline-flex min-h-10 items-center rounded-[10px] border border-[#c9ccda] bg-white px-4 text-sm font-semibold text-brand hover:bg-[#f5f6fa]"
            >
              Preview as Free
            </Link>
            <Link
              href={`/admin/programs/${id}/preview?as=member`}
              className="inline-flex min-h-10 items-center rounded-[10px] bg-brand px-4 text-sm font-semibold text-on-brand hover:bg-brand-soft"
            >
              Preview as Member
            </Link>
            <HowButton />
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-4 border-t border-[#e3e5ee] px-5 py-4 sm:grid-cols-4">
          {(
            [
              ["Phases", String(secs.filter((x) => isHeading(x)).length)],
              ["Weeks or modules", String(secs.filter((x) => !isHeading(x)).length)],
              [
                "Lessons published",
                `${all.filter((l) => l.published).length} of ${all.length}`,
              ],
              ["Drafts", String(all.length - all.filter((l) => l.published).length)],
            ] as const
          ).map(([label, value]) => (
            <div key={label}>
              <dt className="text-[13px] font-semibold text-muted">{label}</dt>
              <dd className="text-[15px] font-semibold text-brand">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <nav className={tabBar} aria-label="Training sections">
        {(
          [
            ["details", "Details and publish", ""],
            ["settings", "Instructor and settings", "?view=settings"],
            ["progress", "Member progress", "?view=progress"],
            ["access", "Selected members", "?view=access"],
            ["emails", "Emails", "?view=emails"],
          ] as const
        ).map(([key, label, qs]) => (
          <Link
            key={key}
            href={`/admin/programs/${id}${qs}`}
            aria-current={view === key ? "page" : undefined}
            className={tabCls(view === key)}
          >
            {label}
          </Link>
        ))}
      </nav>
      {sp.saved ? <Flash>Saved.</Flash> : null}
      {sp.lpub ? (
        <Flash>Saved and published. Members can see this lesson now.</Flash>
      ) : null}
      {sp.lunpub ? (
        <Flash>Moved to draft. Members no longer see this lesson.</Flash>
      ) : null}
      {sp.allpub ? (
        <Flash>
          Published {sp.allpub} lesson{sp.allpub === "1" ? "" : "s"}. The week is now
          shown in the training.
          {sp.skip && sp.skip !== "0"
            ? ` ${sp.skip} lesson${sp.skip === "1" ? " was" : "s were"} left as draft because ${sp.skip === "1" ? "it has" : "they have"} no video, picture or written instructions yet.`
            : ""}
        </Flash>
      ) : null}
      {sp.alldraft ? (
        <Flash>
          Moved {sp.alldraft} lesson{sp.alldraft === "1" ? "" : "s"} to draft. Members no
          longer see them.
        </Flash>
      ) : null}
      {sp.added ? (
        <Flash>
          Added {sp.added} {sp.added === "1" ? "person" : "people"}
          {sp.already && sp.already !== "0" ? ` (${sp.already} already had it)` : ""}.
          They see this training under My Trainings; only this training opens for them.
        </Flash>
      ) : null}
      {sp.missing ? (
        <Flash bad>
          No account yet for: {sp.missing}. They need to sign up first (or add them under
          Users), then add them here.
        </Flash>
      ) : null}
      {sp.removed ? <Flash>Removed. They no longer have this training.</Flash> : null}
      {sp.wsaved ? <Flash>Welcome email saved.</Flash> : null}
      {sp.wtest ? <Flash>Test welcome email sent to {sp.wtest}.</Flash> : null}
      {sp.wsent ? (
        <Flash bad={sp.wfail !== undefined && sp.wfail !== "0"}>
          Welcome email sent to {sp.wsent} {sp.wsent === "1" ? "person" : "people"}.
          {sp.wfail && sp.wfail !== "0" ? ` ${sp.wfail} could not be sent.` : ""}
        </Flash>
      ) : null}
      {sp.atest ? <Flash>Test announcement sent to {sp.atest}.</Flash> : null}
      {sp.announced ? (
        <Flash>
          Announcement is going out to {sp.announced}{" "}
          {sp.announced === "1" ? "person" : "people"}. Big lists finish in the background
          within a few minutes.
        </Flash>
      ) : null}
      {sp.cloned ? (
        <Flash>Cloned. This copy is a draft right under the original.</Flash>
      ) : null}
      {sp.published ? <Flash>Published. Members can see it now.</Flash> : null}
      {sp.unpublished ? (
        <Flash>Unpublished. It is hidden from members immediately.</Flash>
      ) : null}
      {sp.error ? (
        <Flash bad>{errorText[sp.error] ?? "Something went wrong."}</Flash>
      ) : null}
      {problems.length ? (
        <Flash bad>Fix these before publishing: {problems.join(" ")}</Flash>
      ) : null}

      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start">
        <aside
          className={`rounded-[14px] border border-[#e3e5ee] bg-white p-3  ${view === "details" || view === "settings" || view === "progress" || view === "access" ? "" : "order-2 lg:order-none"}`}
          aria-label="Training outline"
        >
          <OutlineDnd programId={id} enabled={canEdit}>
            <div className="flex items-center justify-between px-2 pb-2 pt-1">
              <span className="font-display text-base text-brand">Outline</span>
              <span className="text-[11px] font-bold text-muted">
                {all.length} lessons · drag to reorder
              </span>
            </div>
            {secs.map((s, si) => {
              const isPhase = isHeading(s);
              const kind = kindOf(s.section_type);
              const inside = !isPhase && secs.slice(0, si).some((x) => isHeading(x));
              const phaseIdxs = secs
                .map((x, i) => (isHeading(x) ? i : -1))
                .filter((i) => i >= 0);
              if (isPhase)
                return (
                  <div
                    key={s.id}
                    className="relative mt-3"
                    data-section={s.id}
                    data-type="phase"
                  >
                    <div
                      className={`flex min-h-11 items-center gap-2 rounded-[10px] bg-brand px-2 pr-12 text-sm font-semibold text-on-brand ${view === "week" && selWeek?.id === s.id ? "ring-2 ring-accent" : ""}`}
                    >
                      <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] uppercase tracking-wider text-on-accent">
                        Phase
                      </span>
                      <Link
                        href={`/admin/programs/${id}?week=${s.id}`}
                        className="min-w-0 flex-1 truncate"
                        draggable={false}
                      >
                        {s.title}
                      </Link>
                      {s.published ? null : <Status tone="warn">Hidden</Status>}
                      <span className="rounded-full bg-white/15 px-2 text-[11px]">
                        {weeksIn(si)} {weeksIn(si) === 1 ? "week" : "weeks"}
                      </span>
                    </div>
                    {canEdit ? (
                      <div className="absolute right-1 top-1">
                        <Menu label={`Actions for ${s.title}`}>
                          <Link
                            href={`/admin/programs/${id}?week=${s.id}`}
                            className={mi}
                          >
                            Edit phase
                          </Link>
                          {s.published ? null : (
                            <form action={setSectionPublished.bind(null, id, s.id, true)}>
                              <button className={mi}>Show this phase</button>
                            </form>
                          )}
                          {phaseIdxs.some((i) => i < si) ? (
                            <form action={moveSection.bind(null, id, s.id, "up")}>
                              <button className={mi}>Move phase up</button>
                            </form>
                          ) : null}
                          {phaseIdxs.some((i) => i > si) ? (
                            <form action={moveSection.bind(null, id, s.id, "down")}>
                              <button className={mi}>Move phase down</button>
                            </form>
                          ) : null}
                          <Link
                            href={`/admin/programs/${id}?week=${s.id}&confirm=delete`}
                            className={`${mi} text-danger`}
                          >
                            Delete phase
                          </Link>
                        </Menu>
                      </div>
                    ) : null}
                    {canEdit ? (
                      <details className="ml-3 mt-1 rounded-xl border border-dashed border-line p-2">
                        <summary className="min-h-10 cursor-pointer list-none text-sm font-bold text-accent-strong [&::-webkit-details-marker]:hidden">
                          + Add a week to this phase
                        </summary>
                        <form
                          action={addSection.bind(null, id)}
                          className="mt-2 flex gap-2"
                        >
                          <input type="hidden" name="section_type" value="week" />
                          <input type="hidden" name="phase" value={s.id} />
                          <input
                            name="title"
                            required
                            className={aInput}
                            placeholder="Week 1"
                            aria-label="Week title"
                          />
                          <ABtn variant="primary">Add</ABtn>
                        </form>
                      </details>
                    ) : null}
                  </div>
                );
              return (
                <details
                  key={s.id}
                  open={selWeek?.id === s.id}
                  className={`relative mt-1 ${inside ? "ml-3" : ""}`}
                  data-type={s.section_type}
                  data-section={s.id}
                  draggable={canEdit}
                >
                  <summary
                    className={`flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-2 pr-12 text-sm font-bold text-brand hover:bg-page [&::-webkit-details-marker]:hidden ${view === "week" && selWeek?.id === s.id ? "bg-page" : ""}`}
                  >
                    {canEdit ? (
                      <span
                        aria-hidden="true"
                        className="cursor-grab select-none text-muted"
                      >
                        ⋮⋮
                      </span>
                    ) : null}
                    <span aria-hidden="true" className="text-muted">
                      ▾
                    </span>
                    <span className="min-w-0 flex-1 truncate">{s.title}</span>
                    <span className="rounded-full border border-line px-1.5 text-[10px] uppercase tracking-wider text-muted">
                      {kind}
                    </span>
                    {s.published ? null : <Status tone="warn">Hidden</Status>}
                    <span className="rounded-full bg-page px-2 text-[11px] text-muted">
                      {lessonsOf(s.id).length}
                    </span>
                  </summary>
                  {canEdit ? (
                    <div className="absolute right-1 top-1">
                      <Menu label={`Actions for ${s.title}`}>
                        <Link href={`/admin/programs/${id}?week=${s.id}`} className={mi}>
                          Edit {kind.toLowerCase()}
                        </Link>
                        <form action={duplicateSection.bind(null, id, s.id)}>
                          <button className={mi}>Clone {kind.toLowerCase()}</button>
                        </form>
                        <form action={setSectionPublished.bind(null, id, s.id, true)}>
                          <button className={mi}>Publish all lessons</button>
                        </form>
                        <form action={setSectionPublished.bind(null, id, s.id, false)}>
                          <button className={mi}>Move all to draft</button>
                        </form>
                        {si > 0 ? (
                          <form action={moveSection.bind(null, id, s.id, "up")}>
                            <button className={mi}>Move up</button>
                          </form>
                        ) : null}
                        {si < secs.length - 1 ? (
                          <form action={moveSection.bind(null, id, s.id, "down")}>
                            <button className={mi}>Move down</button>
                          </form>
                        ) : null}
                        <Link
                          href={`/admin/programs/${id}?week=${s.id}&confirm=delete`}
                          className={`${mi} text-danger`}
                        >
                          Delete
                        </Link>
                      </Menu>
                    </div>
                  ) : null}
                  <div className="ml-3 flex flex-col gap-px border-l-2 border-line pl-2">
                    {lessonsOf(s.id).map((l, li, arr) => (
                      <div
                        key={String(l.id)}
                        className={row(selLesson?.id === l.id)}
                        data-lesson={String(l.id)}
                        draggable={canEdit}
                      >
                        {canEdit ? (
                          <span
                            aria-hidden="true"
                            className="cursor-grab select-none pl-1 text-muted"
                          >
                            ⋮⋮
                          </span>
                        ) : null}
                        <span className="ml-1 aspect-video w-10 shrink-0 overflow-hidden rounded-md bg-page">
                          {l.thumbnail_path ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={coverUrl(String(l.thumbnail_path)) ?? ""}
                              alt=""
                              loading="lazy"
                              draggable={false}
                              className="size-full object-cover"
                            />
                          ) : null}
                        </span>
                        <Link
                          href={`/admin/programs/${id}?lesson=${l.id}`}
                          className={`min-h-10 min-w-0 flex-1 truncate px-1.5 py-2.5 text-sm ${selLesson?.id === l.id ? "font-bold text-accent-strong" : "text-brand"}`}
                          title={String(l.title)}
                          draggable={false}
                        >
                          {String(l.title)}
                        </Link>
                        <span
                          title={l.published ? "Published" : "Draft"}
                          className={`size-2.5 shrink-0 rounded-full ${l.published ? "bg-[#2F8A4E]" : "bg-[#C79A3B]"}`}
                        />
                        <span className="sr-only">
                          {l.published ? "Published" : "Draft"}
                        </span>
                        {canEdit ? (
                          <Menu label={`Actions for ${l.title}`}>
                            <Link
                              href={`/admin/programs/${id}?lesson=${l.id}`}
                              className={mi}
                            >
                              Edit
                            </Link>
                            <form action={duplicateLesson.bind(null, id, String(l.id))}>
                              <button className={mi}>Clone</button>
                            </form>
                            {li > 0 ? (
                              <form
                                action={moveLesson.bind(
                                  null,
                                  id,
                                  s.id,
                                  String(l.id),
                                  "up",
                                )}
                              >
                                <button className={mi}>Move up</button>
                              </form>
                            ) : null}
                            {li < arr.length - 1 ? (
                              <form
                                action={moveLesson.bind(
                                  null,
                                  id,
                                  s.id,
                                  String(l.id),
                                  "down",
                                )}
                              >
                                <button className={mi}>Move down</button>
                              </form>
                            ) : null}
                            <Link
                              href={`/admin/programs/${id}?lesson=${l.id}&confirm=delete`}
                              className={`${mi} text-danger`}
                            >
                              Delete
                            </Link>
                          </Menu>
                        ) : null}
                      </div>
                    ))}
                    {canEdit ? (
                      <form action={createLesson.bind(null, id, s.id)}>
                        <button className="my-1 min-h-10 w-full rounded-[10px] border border-dashed border-line px-3 text-left text-sm font-semibold text-accent-strong hover:bg-page">
                          + Add lesson
                        </button>
                      </form>
                    ) : null}
                  </div>
                </details>
              );
            })}
            {canEdit ? (
              <details className="mt-2 rounded-xl border border-dashed border-line p-2">
                <summary className="min-h-10 cursor-pointer list-none text-sm font-bold text-accent-strong [&::-webkit-details-marker]:hidden">
                  + Add a phase, week or module
                </summary>
                <form
                  action={addSection.bind(null, id)}
                  className="mt-2 flex flex-col gap-2"
                >
                  <input
                    name="title"
                    required
                    className={aInput}
                    placeholder="Week 1"
                    aria-label="Title"
                  />
                  <select name="section_type" className={aInput} aria-label="Type">
                    <option value="week">Week (holds lessons)</option>
                    <option value="phase">Phase (groups weeks)</option>
                    <option value="module">Module (a topic of lessons)</option>
                  </select>
                  {secs.some((x) => isHeading(x)) ? (
                    <select name="phase" className={aInput} aria-label="Put it in phase">
                      <option value="">At the end</option>
                      {secs
                        .filter((x) => isHeading(x))
                        .map((x) => (
                          <option key={x.id} value={x.id}>
                            Inside phase: {x.title}
                          </option>
                        ))}
                    </select>
                  ) : null}
                  <ABtn variant="primary">Add</ABtn>
                </form>
              </details>
            ) : null}
          </OutlineDnd>
        </aside>

        <section className="flex min-w-0 flex-col gap-4">
          {view === "details" ? (
            <>
              <Panel title="Publish">
                <p className="text-sm text-muted">
                  Workflow: edit as draft, preview as Free and Member, then publish.
                  Unpublish hides it at once, with no deployment.
                </p>
                {canEdit ? (
                  p.published ? (
                    <form action={unpublishProgram.bind(null, id)} className="mt-2">
                      <ABtn variant="danger">Unpublish</ABtn>
                    </form>
                  ) : (
                    <form
                      action={publishProgram.bind(null, id)}
                      className="mt-2 flex flex-wrap items-center gap-3"
                    >
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          name="notify"
                          className="size-4 accent-brand"
                        />{" "}
                        Tell members who opted in
                      </label>
                      <ABtn variant="primary">Check and publish</ABtn>
                    </form>
                  )
                ) : null}
              </Panel>

              <Panel title="How a training is organised">
                <div className="grid gap-3 text-sm md:grid-cols-2">
                  <ul className="flex flex-col gap-2">
                    <li>
                      <b className="text-brand">Phase</b> groups several weeks, for
                      example &quot;Phase 1: Foundation&quot;. It has no lessons of its
                      own. The weeks listed under it belong to it.
                    </li>
                    <li>
                      <b className="text-brand">Week</b> is one week of the plan. It holds
                      the daily workouts and lessons.
                    </li>
                    <li>
                      <b className="text-brand">Module</b> is a topic block of lessons
                      that is not tied to a calendar week, for example &quot;Nutrition
                      basics&quot;.
                    </li>
                    <li>
                      <b className="text-brand">Lesson</b> is one workout, video or guide.
                    </li>
                  </ul>
                  <div className="rounded-xl bg-page p-3 text-xs">
                    <p className="font-bold text-brand">Example</p>
                    <p className="mt-1 font-bold">PHASE 1: Foundation</p>
                    <p className="ml-3">Week 1 → Day 1, Day 2, Day 3</p>
                    <p className="ml-3">Week 2 → Day 1, Day 2, Day 3</p>
                    <p className="mt-1 font-bold">PHASE 2: Build</p>
                    <p className="ml-3">Week 3 → Day 1, Day 2, Day 3</p>
                    <p className="mt-2 text-muted">
                      Add the phase first, then use &quot;+ Add a week to this
                      phase&quot;. Drag a week to move it between phases. To hide a whole
                      phase from members, hide each week in it.
                    </p>
                  </div>
                </div>
              </Panel>

              <Panel title="Details">
                <AjaxForm
                  action={updateProgram.bind(null, id)}
                  className="grid gap-3 md:grid-cols-2"
                  encType="multipart/form-data"
                >
                  <label className={`${lab} md:col-span-2`}>
                    Title
                    <input
                      name="title"
                      defaultValue={p.title}
                      required
                      className={aInput}
                    />
                  </label>
                  <label className={lab}>
                    Web address (slug)
                    <input name="slug" defaultValue={p.slug} className={aInput} />
                  </label>
                  <label className={lab}>
                    Access
                    <select
                      name="access_level"
                      defaultValue={p.access_level}
                      className={aInput}
                    >
                      {ACCESS.map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </label>
                  <fieldset className="rounded-xl border border-[#dfe3ec] p-3 md:col-span-2">
                    <legend className="px-1 text-xs font-bold text-brand">
                      Who can see this training
                    </legend>
                    <label className="flex items-start gap-2 py-1 text-sm">
                      <input
                        type="radio"
                        name="audience"
                        value="all"
                        defaultChecked={p.members_included !== false}
                        className="mt-1 size-4 accent-brand"
                      />
                      <span>
                        <b>Visible to all members</b>
                        <span className="block text-xs text-muted">
                          Everyone the Access level allows (Free = everyone, Member =
                          every CK Member).
                        </span>
                      </span>
                    </label>
                    <label className="flex items-start gap-2 py-1 text-sm">
                      <input
                        type="radio"
                        name="audience"
                        value="selected"
                        defaultChecked={p.members_included === false}
                        className="mt-1 size-4 accent-brand"
                      />
                      <span>
                        <b>Visible to selected members only</b>
                        <span className="block text-xs text-muted">
                          For a training you sell on its own. Nobody else sees it, CK
                          Members included. Choose the people under{" "}
                          <Link
                            href={`/admin/programs/${id}?view=access`}
                            className="font-bold text-brand underline"
                          >
                            Selected members
                          </Link>
                          .
                        </span>
                      </span>
                    </label>
                  </fieldset>
                  <label className={`${lab} md:col-span-2`}>
                    One-line benefit
                    <input
                      name="short_description"
                      defaultValue={p.short_description}
                      maxLength={200}
                      className={aInput}
                    />
                  </label>
                  <label className={`${lab} md:col-span-2`}>
                    What you will do
                    <textarea
                      name="long_description"
                      defaultValue={p.long_description}
                      rows={4}
                      maxLength={4000}
                      className={`${aInput} py-2`}
                    />
                  </label>
                  <label className={lab}>
                    Level
                    <select name="level" defaultValue={p.level ?? ""} className={aInput}>
                      <option value="">Choose</option>
                      <option value="beginner">Beginner</option>
                      <option value="intermediate">Intermediate</option>
                      <option value="advanced">Advanced</option>
                    </select>
                  </label>
                  <label className={lab}>
                    Duration
                    <input
                      name="duration_label"
                      defaultValue={p.duration_label ?? ""}
                      placeholder="5 days, 12 weeks"
                      className={aInput}
                    />
                  </label>
                  <label className={lab}>
                    Sort order
                    <input
                      name="sort_order"
                      type="number"
                      defaultValue={p.sort_order}
                      className={aInput}
                    />
                  </label>
                  <label className="flex items-center gap-2 pt-5 text-sm">
                    <input
                      type="checkbox"
                      name="featured"
                      defaultChecked={p.featured}
                      className="size-4 accent-brand"
                    />{" "}
                    Featured (shows under Popular)
                  </label>
                  <div className="md:col-span-2">
                    <span className={lab}>
                      Cover image: 1600 × 900 (16:9), the same size as lesson thumbnails
                      (JPG, PNG or WebP, under 2 MB)
                    </span>
                    <div className="my-2 max-w-sm">
                      <ImagePreview
                        inputId="cover-input"
                        currentUrl={cover}
                        shape="wide"
                        empty="No cover yet"
                      />
                    </div>
                    <ImageInput name="cover" id="cover-input" />
                  </div>
                  <details
                    className="rounded-xl border border-line md:col-span-2"
                    open={byTag.size === 0}
                  >
                    <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 px-3 text-sm font-bold text-brand">
                      <span>Tags</span>
                      <span className="text-xs font-normal text-muted">
                        {byTag.size ? `${byTag.size} selected` : "None selected yet"}
                      </span>
                    </summary>
                    <div className="flex flex-col gap-3 border-t border-line p-3">
                      <p className="text-xs text-muted">
                        Tags help members search and filter. Tap a tag to turn it on or
                        off. Keep it to a few: Category and Goal matter most.
                      </p>
                      {[...tagGroups.entries()].map(([group, list]) => (
                        <div key={group} className="flex flex-col gap-1.5">
                          <span className="text-[13px] font-semibold text-muted">
                            {group}
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {list.map((t) => (
                              <label
                                key={t.id}
                                className="inline-flex min-h-9 cursor-pointer items-center rounded-[10px] border border-[#c9ccda] bg-surface px-3 text-xs font-semibold text-brand has-[:checked]:border-brand has-[:checked]:bg-brand has-[:checked]:text-on-brand has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent"
                              >
                                <input
                                  type="checkbox"
                                  name="tags"
                                  value={t.id}
                                  defaultChecked={byTag.has(t.id)}
                                  className="sr-only"
                                />
                                {t.label}
                              </label>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </details>
                  {canEdit ? (
                    <div className="md:col-span-2">
                      <ABtn variant="primary">Save details</ABtn>
                    </div>
                  ) : null}
                </AjaxForm>
              </Panel>
            </>
          ) : null}

          {view === "settings" ? (
            <Panel title="Instructor and learning experience">
              <AjaxForm
                action={updateProgramSettings.bind(null, id)}
                className="grid gap-3 md:grid-cols-2"
                encType="multipart/form-data"
              >
                <label className={lab}>
                  Instructor name
                  <input
                    name="instructor_name"
                    defaultValue={p.instructor_name ?? ""}
                    className={aInput}
                    placeholder="Chanveer Kaur"
                  />
                </label>
                <label className={lab}>
                  Instructor title
                  <input
                    name="instructor_title"
                    defaultValue={p.instructor_title ?? ""}
                    className={aInput}
                    placeholder="Women's Fitness Coach"
                  />
                </label>
                <label className={`${lab} md:col-span-2`}>
                  Bio
                  <textarea
                    name="instructor_bio"
                    defaultValue={p.instructor_bio ?? ""}
                    rows={4}
                    maxLength={1000}
                    className={`${aInput} py-2`}
                  />
                </label>
                <div className={`${lab} md:col-span-2`}>
                  Headshot (square works best)
                  <div className="my-2">
                    <ImagePreview
                      inputId="instructor-input"
                      currentUrl={
                        p.instructor_photo_path ? coverUrl(p.instructor_photo_path) : null
                      }
                      shape="round"
                      empty="No photo"
                    />
                  </div>
                  <ImageInput name="instructor_photo" id="instructor-input" />
                  {p.instructor_photo_path ? (
                    <label className="mt-1 flex items-center gap-2 text-xs font-normal">
                      <input
                        type="checkbox"
                        name="remove_instructor_photo"
                        className="size-4 accent-brand"
                      />
                      Remove the headshot
                    </label>
                  ) : null}
                </div>
                <fieldset className="flex flex-col gap-2 md:col-span-2">
                  <legend className={lab}>Learning experience</legend>
                  {(
                    [
                      [
                        "autoplay_next",
                        "Automatically play the next lesson",
                        "When a video ends, the next lesson opens and starts.",
                      ],
                      [
                        "autoplay_first",
                        "Automatically play the first lesson",
                        "The first lesson starts as soon as a member opens it.",
                      ],
                      [
                        "auto_complete",
                        "Auto-complete lessons",
                        "A lesson is marked done when its video finishes. Off means members tap Mark complete.",
                      ],
                    ] as const
                  ).map(([name, label, hint]) => (
                    <label
                      key={name}
                      className="flex min-h-11 items-start gap-3 rounded-[10px] border border-line p-3 text-sm"
                    >
                      <input
                        type="checkbox"
                        name={name}
                        defaultChecked={Boolean(p[name])}
                        className="mt-0.5 size-5 accent-brand"
                      />
                      <span>
                        <b className="block text-brand">{label}</b>
                        <span className="text-xs text-muted">{hint}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
                {canEdit ? (
                  <div className="flex flex-wrap gap-2 md:col-span-2">
                    <ABtn variant="primary">Save settings</ABtn>
                    <button
                      formAction={applyLearningToAll.bind(null, id)}
                      className="min-h-10 rounded-[10px] border border-[#c9ccda] px-4 text-sm font-semibold text-brand"
                    >
                      Apply these switches to all trainings
                    </button>
                  </div>
                ) : null}
              </AjaxForm>
            </Panel>
          ) : null}

          {view === "access" ? (
            <>
              <Panel title={`Selected members (${selected.length})`}>
                <p className="text-sm text-muted">
                  {p.members_included === false ? (
                    <>
                      This training is <b>visible to selected members only</b>: the people
                      below are the only ones who see it (plus staff).
                    </>
                  ) : (
                    <>
                      This training is <b>visible to all members</b>, so everyone the
                      Access level allows already sees it. The people below get it even
                      without a membership. To limit it to these people, choose{" "}
                      <b>Visible to selected members only</b> under{" "}
                      <Link
                        href={`/admin/programs/${id}`}
                        className="font-bold text-brand underline"
                      >
                        Details
                      </Link>
                      .
                    </>
                  )}
                </p>
                {welcome ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-page p-3 text-sm">
                    <span>
                      Welcome email:{" "}
                      <b>
                        {welcome.auto_welcome ? "sent automatically" : "sent by hand"}
                      </b>
                      {" · "}
                      {notWelcomed
                        ? `${notWelcomed} ${notWelcomed === 1 ? "person has" : "people have"} not had it`
                        : "everyone here has had it"}
                    </span>
                    {canGive && notWelcomed ? (
                      <form action={sendTrainingWelcome.bind(null, id)}>
                        <input type="hidden" name="back" value="access" />
                        <ABtn variant="primary">Send welcome email to {notWelcomed}</ABtn>
                      </form>
                    ) : null}
                    <Link
                      href={`/admin/programs/${id}?view=emails`}
                      className="font-bold text-brand underline"
                    >
                      Edit the welcome email
                    </Link>
                  </div>
                ) : null}
                {selected.length ? (
                  <ul className="mt-3 divide-y divide-line">
                    {selected.map((g) => (
                      <li
                        key={g.user_id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                      >
                        <span>
                          <Link
                            href={`/admin/users/${g.user_id}?tab=programs`}
                            className="font-bold text-brand underline"
                          >
                            {nameOf(g.person)}
                          </Link>{" "}
                          <span className="text-xs text-muted">
                            {g.person?.email ?? ""} · added {fmtDay(g.created_at)}
                          </span>{" "}
                          {sentLog.has(g.user_id) ? (
                            <Status tone="ok">
                              Welcome email sent {fmtDay(sentLog.get(g.user_id) ?? null)}
                            </Status>
                          ) : (
                            <Status tone="mute">No welcome email yet</Status>
                          )}
                        </span>
                        {canGive ? (
                          <form action={removeProgramMember.bind(null, id, g.user_id)}>
                            <ABtn>Remove</ABtn>
                          </form>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-sm font-bold">Nobody added yet.</p>
                )}
              </Panel>
              <Panel title="Add people">
                {canGive ? (
                  <form action={giveProgramAccess.bind(null, id)} className="grid gap-3">
                    <label className={lab}>
                      Pick someone who signed up (type a name or email)
                      <input
                        name="pick"
                        list="ck-people"
                        autoComplete="off"
                        className={aInput}
                        placeholder="Start typing a name or email"
                      />
                      <datalist id="ck-people">
                        {people
                          .filter((x) => !selectedIds.has(x.user_id))
                          .map((x) => (
                            <option key={x.user_id} value={x.email ?? ""}>
                              {nameOf(x)}
                            </option>
                          ))}
                      </datalist>
                    </label>
                    <label className={lab}>
                      Or paste email addresses (one per line, or separated by commas)
                      <textarea
                        name="emails"
                        rows={4}
                        className={`${aInput} py-2`}
                        placeholder={"name@example.com\nfriend@example.com"}
                      />
                    </label>
                    <div>
                      <ABtn variant="primary">Give access</ABtn>
                    </div>
                    <p className="text-xs text-muted">
                      Gives this training only (not the other member trainings) and puts
                      it under their My Trainings. People must have signed up first;
                      anyone not found is listed after you press Give access.
                    </p>
                  </form>
                ) : (
                  <p className="text-sm font-bold text-muted">
                    Only owners and admins can give access.
                  </p>
                )}
                <p className="mt-3 text-sm">
                  Not on the app yet?{" "}
                  <Link
                    href="/admin/users?view=add"
                    className="font-bold text-brand underline"
                  >
                    Add a member
                  </Link>{" "}
                  or{" "}
                  <Link
                    href="/admin/users?view=import"
                    className="font-bold text-brand underline"
                  >
                    import a CSV
                  </Link>
                  .
                </p>
              </Panel>
            </>
          ) : null}

          {view === "emails" && welcome ? (
            <>
              <Panel title="Welcome email">
                <p className="text-sm text-muted">
                  Goes to each person you give this training to (Selected members), once.
                  Use <b>{"{{name}}"}</b> for their first name and <b>{"{{training}}"}</b>{" "}
                  for &quot;{p.title}&quot;. A &quot;Start the training&quot; button and
                  the cover picture are added for you.
                </p>
                <form
                  action={saveTrainingWelcome.bind(null, id)}
                  className="mt-3 grid gap-3"
                >
                  <label className={lab}>
                    Subject
                    <input
                      name="subject"
                      defaultValue={welcome.welcome_subject}
                      maxLength={200}
                      className={aInput}
                    />
                  </label>
                  <label className={lab}>
                    Heading
                    <input
                      name="heading"
                      defaultValue={welcome.welcome_heading}
                      maxLength={200}
                      className={aInput}
                    />
                  </label>
                  <label className={lab}>
                    Message (blank line = new paragraph, &quot;- &quot; = bullet)
                    <textarea
                      name="body"
                      rows={9}
                      defaultValue={welcome.welcome_body}
                      className={`${aInput} py-2`}
                    />
                  </label>
                  <label className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      name="auto_welcome"
                      defaultChecked={welcome.auto_welcome}
                      className="mt-0.5 size-4 accent-brand"
                    />
                    <span>
                      <b>Send it automatically</b> to everyone I give this training to
                      from now on (only while the training is published).
                    </span>
                  </label>
                  {canGive ? (
                    <div className="flex flex-wrap gap-2">
                      <ABtn variant="primary">Save welcome email</ABtn>
                    </div>
                  ) : null}
                  {!welcome.saved ? (
                    <p className="text-xs text-muted">
                      This is the starting text. Change it and press Save.
                    </p>
                  ) : null}
                </form>
                {canGive ? (
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
                    <form action={sendTrainingWelcome.bind(null, id)}>
                      <input type="hidden" name="mode" value="test" />
                      <ABtn>Send a test to me</ABtn>
                    </form>
                    {notWelcomed ? (
                      <form action={sendTrainingWelcome.bind(null, id)}>
                        <ABtn variant="primary">
                          Send to the {notWelcomed}{" "}
                          {notWelcomed === 1 ? "person" : "people"} who have not had it
                        </ABtn>
                      </form>
                    ) : (
                      <p className="self-center text-sm text-muted">
                        Everyone given this training has had the welcome email.
                      </p>
                    )}
                  </div>
                ) : null}
                <p className="mt-2 text-xs text-muted">
                  Save first, then test. The welcome email is a service email about a
                  training they were given, so it is sent even if they turned off news
                  emails. Each person gets it once.
                </p>
              </Panel>

              <Panel title="Write your own email">
                <p className="text-sm text-muted">
                  Write any email with a live preview and see exactly who gets it before
                  you send.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link
                    href={`/admin/emails/new?mode=has&training=${id}`}
                    className="inline-flex min-h-10 items-center rounded-[10px] bg-brand px-4 text-sm font-semibold text-white"
                  >
                    Email people who have this training
                  </Link>
                  <Link
                    href={`/admin/emails/new?mode=lacks&training=${id}`}
                    className="inline-flex min-h-10 items-center rounded-[10px] border border-[#c9ccda] px-4 text-sm font-semibold text-brand"
                  >
                    Email people who do NOT have it
                  </Link>
                </div>
              </Panel>

              <Panel title="Announce this training">
                <p className="text-sm text-muted">
                  Tell people this training is here: a short email (and a note in the app
                  if you tick it). It only reaches members who signed up themselves and
                  kept Email and &quot;New trainings and content&quot; on in Profile, and
                  every email has an unsubscribe link. Imported members are not emailed.
                </p>
                <form
                  action={announceTraining.bind(null, id)}
                  className="mt-3 grid gap-3"
                >
                  <label className={lab}>
                    Send to
                    <select
                      name="audience"
                      className={aInput}
                      defaultValue={
                        p.members_included === false
                          ? "given"
                          : p.access_level === "free"
                            ? "all"
                            : "member"
                      }
                    >
                      <option value="given">
                        People given this training (Selected members)
                      </option>
                      <option value="member">All CK Members</option>
                      <option value="free">All free members</option>
                      <option value="all">Everyone</option>
                    </select>
                  </label>
                  <label className={lab}>
                    Subject
                    <input
                      name="subject"
                      defaultValue={TRAINING_ANNOUNCE_DEFAULT.subject}
                      maxLength={200}
                      className={aInput}
                    />
                  </label>
                  <label className={lab}>
                    Heading
                    <input
                      name="heading"
                      defaultValue={TRAINING_ANNOUNCE_DEFAULT.heading}
                      maxLength={200}
                      className={aInput}
                    />
                  </label>
                  <label className={lab}>
                    Message
                    <textarea
                      name="body"
                      rows={6}
                      defaultValue={TRAINING_ANNOUNCE_DEFAULT.body}
                      className={`${aInput} py-2`}
                    />
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      name="inapp"
                      defaultChecked
                      className="size-4 accent-brand"
                    />
                    Also show it in the app (the bell)
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      name="confirm"
                      className="size-4 accent-brand"
                    />
                    I am sure: send it now
                  </label>
                  {canGive ? (
                    <div className="flex flex-wrap gap-2">
                      <button
                        name="mode"
                        value="test"
                        className="min-h-10 rounded-[10px] border border-[#c9ccda] px-4 text-sm font-semibold text-brand"
                      >
                        Send a test to me
                      </button>
                      <button
                        name="mode"
                        value="send"
                        className="min-h-10 rounded-[10px] bg-brand px-4 text-sm font-semibold text-white"
                      >
                        Send announcement
                      </button>
                    </div>
                  ) : (
                    <p className="text-sm font-bold text-muted">
                      Only owners and admins can send emails.
                    </p>
                  )}
                </form>
                {pastAnnounce.length ? (
                  <div className="mt-4 border-t border-line pt-3">
                    <h3 className="text-[13px] font-semibold text-muted">Sent before</h3>
                    <ul className="mt-1 text-sm">
                      {pastAnnounce.map((c) => (
                        <li key={c.id} className="py-1">
                          <Link
                            href={`/admin/emails/${c.id}`}
                            className="font-bold text-brand underline"
                          >
                            {c.name}
                          </Link>{" "}
                          <span className="text-xs text-muted">
                            {fmtDay(c.created_at)} · {c.sent} of {c.total} sent
                            {c.status === "sending" ? " (still sending)" : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </Panel>
            </>
          ) : null}

          {view === "progress" && progress ? (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <StatCard
                  icon={STAT_ICONS.users}
                  color="#2E7FC0"
                  label="Members enrolled"
                  value={progress.enrolled}
                />
                <StatCard
                  icon={STAT_ICONS.bolt}
                  color="#5B4BD6"
                  label="Started learning"
                  value={progress.started}
                />
                <StatCard
                  icon={STAT_ICONS.user}
                  color="#2F8A4E"
                  label="Completed it"
                  value={progress.completed}
                />
                <div className="flex items-center gap-4 rounded-[14px] border border-[#e3e5ee] bg-white p-4 ">
                  <Ring value={progress.averagePercent} color="#C79A3B" size={72} />
                  <span className="text-sm font-semibold text-muted">
                    Average progress
                  </span>
                </div>
              </div>
              <Panel title={`Members (${filtered.length})`}>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <form className="flex flex-1 gap-2">
                    <input type="hidden" name="view" value="progress" />
                    <input
                      name="q"
                      defaultValue={sp.q ?? ""}
                      placeholder="Search name or email"
                      className={aInput}
                      aria-label="Search members"
                    />
                    <ABtn variant="ghost">Search</ABtn>
                  </form>
                  <a
                    href={`/admin/programs/${id}/progress`}
                    className="inline-flex min-h-10 items-center rounded-[10px] border border-[#c9ccda] px-4 text-sm font-semibold text-brand"
                  >
                    Download CSV
                  </a>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-sm">
                    <thead>
                      <tr className="text-xs text-muted">
                        <th className="py-2 pr-2">Member</th>
                        <th className="py-2 pr-2">Progress</th>
                        <th className="py-2 pr-2">Enrolled</th>
                        <th className="py-2 pr-2">Last accessed</th>
                        <th className="py-2">Sessions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.map((m) => (
                        <tr key={m.userId} className="border-t border-line">
                          <td className="py-2 pr-2">
                            <Link
                              href={`/admin/users/${m.userId}`}
                              className="font-bold text-brand hover:underline"
                            >
                              {m.name}
                            </Link>
                            <span className="block text-xs text-muted">{m.email}</span>
                          </td>
                          <td className="py-2 pr-2">
                            <div className="h-2 w-24 overflow-hidden rounded-full bg-line">
                              <div
                                className="h-full bg-success"
                                style={{ width: `${m.percent}%` }}
                              />
                            </div>
                            <span className="text-xs text-muted">
                              {m.completedLessons}/{m.totalLessons} · {m.percent}%
                            </span>
                          </td>
                          <td className="py-2 pr-2">{fmtDay(m.enrolledAt)}</td>
                          <td className="py-2 pr-2">{fmtDay(m.lastAccessed)}</td>
                          <td className="py-2">{m.sessions}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {pageRows.length === 0 ? (
                  <p className="py-3 text-sm text-muted">
                    {progress.enrolled
                      ? "No members match that search."
                      : "No one has started this training yet."}
                  </p>
                ) : null}
                {filtered.length > PAGE ? (
                  <div className="mt-3 flex items-center gap-3 text-sm">
                    {pageNo > 1 ? (
                      <Link
                        href={`/admin/programs/${id}?view=progress&q=${encodeURIComponent(sp.q ?? "")}&page=${pageNo - 1}`}
                        className="font-bold text-brand underline"
                      >
                        Previous
                      </Link>
                    ) : null}
                    <span className="text-muted">
                      Page {pageNo} of {Math.ceil(filtered.length / PAGE)}
                    </span>
                    {pageNo * PAGE < filtered.length ? (
                      <Link
                        href={`/admin/programs/${id}?view=progress&q=${encodeURIComponent(sp.q ?? "")}&page=${pageNo + 1}`}
                        className="font-bold text-brand underline"
                      >
                        Next
                      </Link>
                    ) : null}
                  </div>
                ) : null}
              </Panel>
            </>
          ) : null}

          {view === "week" && selWeek ? (
            <Panel title={`Edit ${kindOf(selWeek.section_type).toLowerCase()}`}>
              {sp.confirm === "delete" && canEdit ? (
                <div
                  role="alert"
                  className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-[#f6dcd7] p-3 text-sm font-bold text-danger"
                >
                  {isHeading(selWeek)
                    ? "Delete this phase heading? The weeks under it are kept."
                    : `Delete this ${kindOf(selWeek.section_type).toLowerCase()} and all ${lessonsOf(selWeek.id).length} of its lessons?`}
                  <form action={deleteSection.bind(null, id, selWeek.id)}>
                    <ABtn variant="danger">Yes, delete</ABtn>
                  </form>
                  <Link
                    href={`/admin/programs/${id}?week=${selWeek.id}`}
                    className="underline"
                  >
                    Keep it
                  </Link>
                </div>
              ) : null}
              <AjaxForm
                key={selWeek.id}
                action={updateSection.bind(null, id, selWeek.id)}
                className="flex flex-wrap items-end gap-2"
                encType="multipart/form-data"
              >
                <label className={`${lab} min-w-48 flex-1`}>
                  Title
                  <input name="title" defaultValue={selWeek.title} className={aInput} />
                </label>
                <label className={`${lab} w-40`}>
                  Type
                  <select
                    name="section_type"
                    defaultValue={selWeek.section_type}
                    className={aInput}
                  >
                    <option value="week">Week</option>
                    <option value="phase">Phase</option>
                    <option value="module">Module</option>
                  </select>
                </label>
                <label className={`${lab} w-24`}>
                  Order
                  <input
                    name="order_index"
                    type="number"
                    defaultValue={selWeek.order_index}
                    className={aInput}
                  />
                </label>
                {selWeek.description !== undefined ? (
                  <>
                    <label className={`${lab} w-full`}>
                      Description (optional)
                      <textarea
                        name="description"
                        rows={3}
                        maxLength={600}
                        defaultValue={selWeek.description}
                        placeholder="What this week is about. Members see it above the lessons."
                        className={aInput}
                      />
                    </label>
                    <div className={`${lab} w-full`}>
                      Picture (optional): 1600 × 900 (16:9)
                      <div className="mt-1 flex max-w-sm flex-col gap-2">
                        <ImagePreview
                          inputId={`week-image-${selWeek.id}`}
                          currentUrl={coverUrl(selWeek.image_path ?? null)}
                        />
                        <ImageInput name="image" id={`week-image-${selWeek.id}`} />
                        {selWeek.image_path ? (
                          <label className="flex items-center gap-2 text-xs font-normal">
                            <input
                              type="checkbox"
                              name="remove_image"
                              className="size-4 accent-brand"
                            />
                            Remove the current picture
                          </label>
                        ) : null}
                      </div>
                    </div>
                  </>
                ) : null}
                {canEdit ? <ABtn variant="primary">Save</ABtn> : null}
              </AjaxForm>
              {selWeek.section_type === "phase" && lessonsOf(selWeek.id).length > 0 ? (
                <p className="mt-2 rounded-xl bg-page p-3 text-xs">
                  This section is typed <b>Phase</b> but still holds{" "}
                  {lessonsOf(selWeek.id).length} lessons, so they are shown here and
                  members can see them. Change Type to <b>Week</b> to keep it as a normal
                  week, or move its lessons into a week and then change it to a Phase.
                </p>
              ) : null}
              {canEdit ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {isHeading(selWeek) ? (
                    <form
                      action={addSection.bind(null, id)}
                      className="flex flex-wrap gap-2"
                    >
                      <input type="hidden" name="section_type" value="week" />
                      <input type="hidden" name="phase" value={selWeek.id} />
                      <input
                        name="title"
                        required
                        className={`${aInput} !w-48`}
                        placeholder="Week title"
                        aria-label="Week title"
                      />
                      <ABtn variant="ghost">Add a week to this phase</ABtn>
                    </form>
                  ) : (
                    <>
                      <form action={duplicateSection.bind(null, id, selWeek.id)}>
                        <ABtn variant="ghost">
                          Clone {kindOf(selWeek.section_type).toLowerCase()}
                        </ABtn>
                      </form>
                      <form action={createLesson.bind(null, id, selWeek.id)}>
                        <ABtn variant="ghost">Add lesson</ABtn>
                      </form>
                      <form action={setSectionPublished.bind(null, id, selWeek.id, true)}>
                        <ABtn variant="ghost">Publish all lessons</ABtn>
                      </form>
                      <form
                        action={setSectionPublished.bind(null, id, selWeek.id, false)}
                      >
                        <ABtn variant="ghost">Move all to draft</ABtn>
                      </form>
                    </>
                  )}
                  <Link
                    href={`/admin/programs/${id}?week=${selWeek.id}&confirm=delete`}
                    className="inline-flex min-h-10 items-center rounded-[10px] border-2 border-danger px-4 text-sm font-semibold text-danger"
                  >
                    Delete {kindOf(selWeek.section_type).toLowerCase()}
                  </Link>
                </div>
              ) : null}
            </Panel>
          ) : null}

          {view === "lesson" && selLesson && selWeek ? (
            <Panel>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <p className="min-w-0 flex-1 text-xs text-muted">
                  {selWeek.title} &gt;{" "}
                  <b className="text-brand">{String(selLesson.title)}</b>
                </p>
                <Status tone={selLesson.published ? "ok" : "warn"}>
                  {selLesson.published ? "Published" : "Draft"}
                </Status>
                <Link
                  href={`/admin/programs/${id}/preview?as=member`}
                  className="text-xs font-bold text-brand underline"
                >
                  Preview as member
                </Link>
              </div>
              {sp.confirm === "delete" && canEdit ? (
                <div
                  role="alert"
                  className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-[#f6dcd7] p-3 text-sm font-bold text-danger"
                >
                  Delete this lesson and its video?
                  <form action={deleteLesson.bind(null, id, String(selLesson.id))}>
                    <ABtn variant="danger">Yes, delete</ABtn>
                  </form>
                  <Link
                    href={`/admin/programs/${id}?lesson=${selLesson.id}`}
                    className="underline"
                  >
                    Keep it
                  </Link>
                </div>
              ) : null}
              <LessonForm
                key={String(selLesson.id)}
                programId={id}
                sectionId={selWeek.id}
                lesson={selLesson}
                canEdit={canEdit}
              />
              {canEdit ? (
                <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
                  <form action={duplicateLesson.bind(null, id, String(selLesson.id))}>
                    <ABtn variant="ghost">Clone lesson</ABtn>
                  </form>
                  <Link
                    href={`/admin/programs/${id}?lesson=${selLesson.id}&confirm=delete`}
                    className="inline-flex min-h-10 items-center rounded-[10px] border-2 border-danger px-4 text-sm font-semibold text-danger"
                  >
                    Delete lesson
                  </Link>
                </div>
              ) : null}
            </Panel>
          ) : null}
        </section>
      </div>
    </>
  );
}

const mi =
  "flex min-h-10 w-full items-center rounded-lg px-3 text-left text-sm font-bold text-brand hover:bg-page";

function LessonForm({
  programId,
  sectionId,
  lesson,
  canEdit,
}: {
  programId: string;
  sectionId: string;
  lesson: Record<string, string | number | boolean | null>;
  canEdit: boolean;
}) {
  const v = (k: string) => (lesson[k] ?? "") as string | number;
  const lid = String(lesson.id);
  const thumbId = `thumb-${lid}`;
  const thumb = lesson.thumbnail_path ? coverUrl(String(lesson.thumbnail_path)) : null;
  return (
    <AjaxForm
      action={saveLesson.bind(null, programId, sectionId, lid)}
      className="grid gap-3 md:grid-cols-2"
      encType="multipart/form-data"
    >
      <input type="hidden" name="order_index" value={String(v("order_index") || 0)} />
      <label className={`${lab} md:col-span-2`}>
        Lesson name
        <input name="title" defaultValue={v("title")} required className={aInput} />
      </label>
      <div className="md:col-span-2">
        <VideoUploader
          lessonId={lid}
          hasVideo={Boolean(lesson.video_key)}
          canEdit={canEdit}
        />
      </div>
      <div className={`${lab} md:col-span-2`}>
        Thumbnail: 1600 × 900 (16:9)
        <div className="mt-1 grid gap-3 md:grid-cols-2">
          <LessonPreview
            lessonId={lid}
            hasVideo={Boolean(lesson.video_key)}
            inputId={thumbId}
          />
          <div className="flex flex-col gap-2">
            <ImagePreview inputId={thumbId} currentUrl={thumb} />
            <ImageInput name="thumbnail" id={thumbId} />
            {thumb ? (
              <label className="flex items-center gap-2 text-xs font-normal">
                <input
                  type="checkbox"
                  name="remove_thumbnail"
                  className="size-4 accent-brand"
                />
                Remove the current thumbnail
              </label>
            ) : null}
            <span className="text-xs font-normal text-muted">
              Upload an image, or use a frame from the video. Shown before the video
              plays.
            </span>
          </div>
        </div>
      </div>
      <label className={lab}>
        Type
        <select
          name="content_type"
          defaultValue={String(v("content_type") || "workout")}
          className={aInput}
        >
          {["workout", "lesson", "guide", "replay", "challenge"].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <label className={lab}>
        Duration (minutes)
        <input
          name="duration_minutes"
          type="number"
          defaultValue={v("duration_minutes")}
          className={aInput}
        />
      </label>
      <label className={`${lab} md:col-span-2`}>
        Short objective
        <input name="summary" defaultValue={v("summary")} className={aInput} />
      </label>
      <label className={`${lab} md:col-span-2`}>
        Written instructions and coaching points
        <textarea
          name="instructions"
          defaultValue={v("instructions")}
          rows={5}
          className={`${aInput} py-2`}
        />
      </label>
      <label className={lab}>
        Equipment
        <input name="equipment" defaultValue={v("equipment")} className={aInput} />
      </label>
      <label className={lab}>
        Access for this lesson
        <select
          name="access_override"
          defaultValue={String(v("access_override"))}
          className={aInput}
        >
          <option value="">Same as the training</option>
          {ACCESS.map(([val, l]) => (
            <option key={val} value={val}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <label className={`${lab} md:col-span-2`}>
        Safety note
        <input name="safety_notes" defaultValue={v("safety_notes")} className={aInput} />
      </label>
      <div className={`${lab} flex flex-col gap-1 md:col-span-2`}>
        Downloadable guide (PDF, under 4 MB)
        <FilePick name="resource" accept="application/pdf,image/*" label="Choose PDF" />
        {lesson.resource_path ? (
          <span className="text-xs font-normal text-muted">
            A file is attached. Uploading replaces it.
          </span>
        ) : null}
      </div>
      {canEdit ? (
        <div className="flex flex-wrap gap-2 border-t border-line pt-3 md:col-span-2">
          <button
            name="intent"
            value="save"
            className="min-h-11 rounded-[10px] border border-[#c9ccda] px-5 text-sm font-semibold text-brand"
          >
            Save
          </button>
          {lesson.published ? (
            <button
              name="intent"
              value="unpublish"
              className="min-h-11 rounded-[10px] border border-[#c9ccda] px-5 text-sm font-semibold text-brand"
            >
              Save and unpublish
            </button>
          ) : (
            <button
              name="intent"
              value="publish"
              className="min-h-11 rounded-[10px] bg-brand px-5 text-sm font-semibold text-on-brand hover:bg-brand-soft"
            >
              Save and publish
            </button>
          )}
        </div>
      ) : null}
    </AjaxForm>
  );
}
