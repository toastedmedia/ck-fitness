import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MEMBERSHIP_PRICE_LINE, canAccess, type AccessLevel } from "@ck/core";
import { Paywall } from "@/components/app/Paywall";
import { Button, Card, Cap, Flash, Pill } from "@/components/app/ui";
import { getContext } from "@/lib/app";
import { coverUrl, fetchProgramBySlug, getProgramOutline } from "@/lib/programs";
import { track } from "@/lib/events";
import { getViewer } from "@/lib/viewer";
import { getDesign } from "@/lib/design";
import { lessonThumbs } from "@/lib/training-thumbs";
import { MembersChip } from "@/components/app/ProgramCardV2";
import { memberAccessHref } from "@/components/app/MemberAccessBar";
import { startProgram } from "../actions";

export const metadata: Metadata = { title: "Training" };

/** The picture and description of a phase, week or module, when the team added them. */
function SectionIntro({
  section,
}: {
  section: { description?: string; image_path?: string | null };
}) {
  const image = coverUrl(section.image_path ?? null);
  const text = section.description?.trim();
  if (!image && !text) return null;
  return (
    <div className="mt-2 flex flex-col gap-2">
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={image}
          alt=""
          loading="lazy"
          className="aspect-video w-full rounded-[10px] bg-brand object-contain"
        />
      ) : null}
      {text ? (
        <p className="whitespace-pre-line text-[13px] leading-relaxed text-muted">
          {text}
        </p>
      ) : null}
    </div>
  );
}

export default async function ProgramPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ error?: string; done?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await getContext();
  const { supabase, user } = ctx;
  const { viewer } = await getViewer();

  const program = await fetchProgramBySlug<{
    id: string;
    slug: string;
    title: string;
    short_description: string;
    long_description: string;
    cover_path: string | null;
    access_level: string;
    level: string | null;
    duration_label: string | null;
    instructor_name?: string | null;
    instructor_title?: string | null;
    instructor_bio?: string | null;
    instructor_photo_path?: string | null;
    members_included?: boolean;
  }>(
    supabase,
    slug,
    "id,slug,title,short_description,long_description,cover_path,access_level,level,duration_label",
    "instructor_name,instructor_title,instructor_bio,instructor_photo_path,members_included",
  );
  if (!program) notFound();
  const level = program.access_level as AccessLevel;
  const forMembers = program.members_included !== false;
  const allowed = canAccess(viewer, level, program.id, forMembers);

  const [{ outline, flat }, { data: enr }, { data: done }, { data: more }] =
    await Promise.all([
      getProgramOutline(ctx, program.id),
      supabase
        .from("program_enrollments")
        .select("status,current_lesson_id")
        .eq("user_id", user.id)
        .eq("program_id", program.id)
        .maybeSingle(),
      supabase
        .from("lesson_progress")
        .select("lesson_id")
        .eq("user_id", user.id)
        .not("completed_at", "is", null),
      supabase
        .from("programs")
        .select("slug,title")
        .neq("id", program.id)
        .order("sort_order")
        .limit(2),
    ]);
  const doneSet = new Set(
    ((done ?? []) as { lesson_id: string }[]).map((d) => d.lesson_id),
  );
  const doneCount = flat.filter((l) => doneSet.has(l.id)).length;
  const pct = flat.length ? Math.round((doneCount / flat.length) * 100) : 0;
  const cover = coverUrl(program.cover_path);
  await track(user.id, "program_viewed", { program: slug });
  if (!allowed && level !== "coach_only")
    await track(user.id, "paywall_viewed", { source: "program" });

  const { v2 } = await getDesign();
  const thumbs = v2
    ? await lessonThumbs(flat.map((l) => l.id))
    : new Map<string, string>();

  const hero = cover ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={cover}
      alt=""
      className={`${v2 ? "aspect-video bg-brand object-contain" : "aspect-[16/8] object-cover"} w-full rounded-card`}
    />
  ) : (
    <div
      className={`${v2 ? "aspect-video" : "aspect-[16/8]"} w-full rounded-card bg-gradient-to-br from-brand-soft to-brand`}
      aria-hidden="true"
    />
  );
  const titleBlock = v2 ? (
    <div className="px-0.5">
      <h1 className="text-[24px] leading-tight text-brand">{program.title}</h1>
      <p className="mt-1 text-[12.5px] text-muted">
        {[
          program.duration_label,
          program.level,
          level === "free" ? "Free" : level === "coach_only" ? "Coaching" : "Member",
          program.instructor_name ? `with ${program.instructor_name}` : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {program.short_description ? (
        <p className="mt-1.5 text-[13px] text-muted">{program.short_description}</p>
      ) : null}
    </div>
  ) : (
    <div>
      <div className="flex flex-wrap gap-1.5">
        <Pill tone={level === "free" ? "success" : "gold"}>
          {level === "free" ? "Free" : level === "coach_only" ? "Coaching" : "Member"}
        </Pill>
        {program.duration_label ? (
          <Pill tone="navy">{program.duration_label}</Pill>
        ) : null}
        {program.level ? <Pill tone="navy">{program.level}</Pill> : null}
      </div>
      <h1 className="mt-2 font-display text-[19px] text-brand">{program.title}</h1>
      <p className="mt-1 text-xs text-muted">{program.short_description}</p>
    </div>
  );
  const flashes = (
    <>
      {sp.error === "locked" ? (
        <Flash tone="error">That content is for members.</Flash>
      ) : null}
      {sp.done ? <Flash>Training complete. Well done.</Flash> : null}
    </>
  );
  const whatYouDo = program.long_description ? (
    <Card>
      <Cap>What you will do</Cap>
      <p className="mt-1 whitespace-pre-line text-xs">{program.long_description}</p>
    </Card>
  ) : null;
  const instructor = program.instructor_name ? (
    <Card>
      <Cap>Your instructor</Cap>
      <div className="mt-2 flex items-start gap-3">
        {program.instructor_photo_path ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={coverUrl(program.instructor_photo_path) ?? ""}
            alt=""
            className={`${v2 ? "size-12" : "size-16"} shrink-0 rounded-full object-cover`}
          />
        ) : null}
        <div className="min-w-0">
          <b className="block text-[13px] text-brand">{program.instructor_name}</b>
          {program.instructor_title ? (
            <span className="block text-[11px] font-bold text-accent-strong">
              {program.instructor_title}
            </span>
          ) : null}
          {program.instructor_bio ? (
            <p className="mt-1 whitespace-pre-line text-xs text-muted">
              {program.instructor_bio}
            </p>
          ) : null}
        </div>
      </div>
    </Card>
  ) : null;
  const progress = enr ? (
    <div>
      <div className="flex justify-between text-xs">
        <b className="text-brand">Your progress</b>
        <span className="text-muted">{pct}%</span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-line">
        <div
          className={`h-full rounded-full ${v2 ? "bg-brand" : "bg-success"}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  ) : null;
  const action = allowed ? (
    <form action={startProgram.bind(null, program.id, program.slug)}>
      <Button variant="primary" className={`min-h-12 w-full ${v2 ? "!rounded-2xl" : ""}`}>
        {enr
          ? enr.status === "completed"
            ? "Do it again"
            : "Continue training"
          : "Start training"}
      </Button>
    </form>
  ) : level === "coach_only" ? (
    <Card className="bg-page">
      <Cap>Coaching</Cap>
      <p className="mt-1 text-xs">
        This training is part of one-to-one coaching with CK.
      </p>
      <Link
        href={`/accountability/help?topic=coaching&program=${program.slug}`}
        className="mt-2 inline-flex min-h-11 items-center rounded-button bg-accent px-5 text-xs font-bold text-on-accent"
      >
        Ask about coaching
      </Link>
    </Card>
  ) : (
    <Paywall program={program.slug} price={`${MEMBERSHIP_PRICE_LINE}.`} />
  );
  const whatsNext =
    pct >= 80 && more && more.length ? (
      <Card>
        <Cap>What is next</Cap>
        <p className="mt-1 text-xs text-muted">
          You are almost there. Take a look at your next step.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {(more as { slug: string; title: string }[]).map((m) => (
            <Link
              key={m.slug}
              href={`/programs/${m.slug}`}
              className="inline-flex min-h-11 items-center rounded-button border-2 border-line px-4 text-xs font-bold text-brand"
            >
              {m.title}
            </Link>
          ))}
        </div>
      </Card>
    ) : null;
  const lockedHref =
    level === "coach_only"
      ? `/accountability/help?topic=coaching&program=${program.slug}`
      : memberAccessHref(program.slug);
  const lessons = (
    <div className="flex flex-col gap-3">
      {v2 && outline.length ? (
        <h2 className="px-0.5 pt-1 text-[17px] text-brand">
          {allowed ? "Lessons" : "Inside this training"}
        </h2>
      ) : null}
      {outline.map((s) =>
        s.section_type === "phase" && s.lessons.length === 0 ? (
          <div key={s.id} className="mt-2">
            <h2 className="rounded-xl bg-brand px-3 py-2 text-[13px] font-bold text-on-brand">
              {s.title}
            </h2>
            <SectionIntro section={s} />
          </div>
        ) : (
          <Card key={s.id}>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-[13px] font-bold text-brand">{s.title}</h2>
              {v2 ? (
                <span className="text-[12px] text-muted">
                  {s.lessons.length} lesson{s.lessons.length === 1 ? "" : "s"}
                </span>
              ) : null}
            </div>
            <SectionIntro section={s} />
            <ol className="mt-2 flex flex-col divide-y divide-line">
              {s.lessons.map((l) => {
                const open = canAccess(
                  viewer,
                  l.effective_access,
                  program.id,
                  forMembers,
                );
                const isDone = doneSet.has(l.id);
                if (v2) {
                  const isNext = !isDone && enr?.current_lesson_id === l.id;
                  const own = thumbs.get(l.id);
                  // No lesson thumbnail yet: show the 2:1 training cover whole (navy around it), never cropped.
                  const thumb = own ?? cover;
                  const row = (
                    <>
                      <span className="relative w-28 shrink-0 overflow-hidden rounded-[10px]">
                        {thumb ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={thumb}
                            alt=""
                            loading="lazy"
                            className={`aspect-video w-full ${own ? "object-cover" : "bg-brand object-contain"}`}
                          />
                        ) : (
                          <span className="block aspect-video w-full bg-gradient-to-br from-brand-soft to-brand" />
                        )}
                        {isDone ? (
                          <span
                            aria-hidden="true"
                            className="absolute bottom-1 right-1 grid size-[22px] place-items-center rounded-full bg-brand text-[11px] text-white"
                          >
                            ✓
                          </span>
                        ) : !open ? (
                          <span
                            aria-hidden="true"
                            className="absolute bottom-1 right-1 grid size-[22px] place-items-center rounded-full bg-white text-brand"
                          >
                            <svg
                              viewBox="0 0 24 24"
                              className="size-3 fill-none stroke-current"
                              strokeWidth="2.4"
                            >
                              <rect x="5" y="11" width="14" height="9.5" rx="2.5" />
                              <path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3" />
                            </svg>
                          </span>
                        ) : null}
                        {isNext ? (
                          <span
                            aria-hidden="true"
                            className="absolute inset-0 rounded-[10px] border-[2.5px] border-brand"
                          />
                        ) : null}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          className={`block text-[13.5px] leading-snug text-brand ${isNext ? "font-medium" : ""}`}
                        >
                          {l.title}
                        </span>
                        <span className="block text-[12px] text-muted">
                          {[
                            isNext ? "Up next" : null,
                            isDone ? "Done" : null,
                            l.duration_minutes ? `${l.duration_minutes} min` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                        {!open ? (
                          <span className="sr-only">Locked, members only</span>
                        ) : null}
                      </span>
                    </>
                  );
                  return (
                    <li key={l.id}>
                      {open && enr ? (
                        <Link
                          href={`/programs/${program.slug}/${l.id}`}
                          className="flex items-center gap-3 py-2.5"
                        >
                          {row}
                        </Link>
                      ) : !open ? (
                        <Link
                          href={lockedHref}
                          className="flex items-center gap-3 py-2.5"
                        >
                          {row}
                        </Link>
                      ) : (
                        <div className="flex items-center gap-3 py-2.5">{row}</div>
                      )}
                    </li>
                  );
                }
                const inner = (
                  <>
                    <span
                      aria-hidden="true"
                      className={`grid size-5 shrink-0 place-items-center rounded-full border-2 text-[10px] ${isDone ? "border-success bg-success text-white" : "border-line text-muted"}`}
                    >
                      {isDone ? "✓" : open ? "" : "🔒"}
                    </span>
                    <span className="min-w-0 flex-1 text-xs font-semibold">
                      {l.title}
                    </span>
                    {l.duration_minutes ? (
                      <span className="text-[10.5px] text-muted">
                        {l.duration_minutes} min
                      </span>
                    ) : null}
                    {!open ? <span className="sr-only">Locked, members only</span> : null}
                  </>
                );
                return (
                  <li key={l.id}>
                    {open && enr ? (
                      <Link
                        href={`/programs/${program.slug}/${l.id}`}
                        className="flex min-h-11 items-center gap-2"
                      >
                        {inner}
                      </Link>
                    ) : (
                      <div
                        className={`flex min-h-11 items-center gap-2 ${open ? "" : "opacity-60"}`}
                      >
                        {inner}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </Card>
        ),
      )}
      {outline.length === 0 ? (
        <p className="text-xs text-muted">Content is being added. Check back soon.</p>
      ) : null}
    </div>
  );

  if (v2) {
    // New design: picture, title, then what to do next (start, or the members card), then the rest.
    return (
      <>
        <div className="relative">
          {hero}
          {!allowed && level !== "coach_only" ? <MembersChip /> : null}
        </div>
        {titleBlock}
        {flashes}
        {progress ? (
          <Card>
            {progress}
            <div className="mt-3">{action}</div>
          </Card>
        ) : (
          action
        )}
        {whatsNext}
        {instructor}
        {whatYouDo}
        {lessons}
      </>
    );
  }

  return (
    <>
      {hero}
      {titleBlock}
      {flashes}
      {whatYouDo}
      {instructor}
      {progress}
      {action}
      {whatsNext}
      {lessons}
    </>
  );
}
