import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Paywall } from "@/components/app/Paywall";
import { VideoPlayer } from "@/components/app/VideoPlayer";
import { Button, Cap, Card, Pill } from "@/components/app/ui";
import { getContext } from "@/lib/app";
import { track } from "@/lib/events";
import { coverUrl, fetchProgramBySlug, getProgramOutline } from "@/lib/programs";
import { completeLesson } from "../../actions";
import { getDesign } from "@/lib/design";
import { lessonThumbs } from "@/lib/training-thumbs";

export const metadata: Metadata = { title: "Lesson" };

export default async function LessonPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; lessonId: string }>;
  searchParams: Promise<{ autoplay?: string }>;
}) {
  const { slug, lessonId } = await params;
  const sp = await searchParams;
  const ctx = await getContext();
  const { supabase, user } = ctx;

  const program = await fetchProgramBySlug<{
    id: string;
    title: string;
    slug: string;
    autoplay_next?: boolean;
    autoplay_first?: boolean;
  }>(supabase, slug, "id,title,slug", "autoplay_next,autoplay_first");
  if (!program) notFound();
  const { flat, outline } = await getProgramOutline(ctx, program.id);
  const idx = flat.findIndex((l) => l.id === lessonId);
  if (idx < 0) notFound();

  // The database only returns the lesson text and video ID when she has access.
  const { data: lesson } = await supabase
    .from("lessons")
    .select(
      "id,title,summary,instructions,equipment,safety_notes,duration_minutes,video_key,thumbnail_path,resource_path",
    )
    .eq("id", lessonId)
    .maybeSingle();
  const prev = flat[idx - 1],
    next = flat[idx + 1];

  if (!lesson) {
    await track(user.id, "paywall_viewed", { source: "lesson" });
    const { data: price } = await supabase
      .from("app_settings")
      .select("value")
      .eq("key", "membership_price_display")
      .maybeSingle();
    return (
      <>
        <h1 className="font-display text-[19px] text-brand">{flat[idx].title}</h1>
        <Paywall
          program={slug}
          price={String(price?.value ?? "$31.49 CAD / month (includes GST)").replace(
            /^"|"$/g,
            "",
          )}
        />
      </>
    );
  }

  const { data: prog } = await supabase
    .from("lesson_progress")
    .select("playback_seconds,completed_at")
    .eq("user_id", user.id)
    .eq("lesson_id", lessonId)
    .maybeSingle();

  if (!prog) await track(user.id, "lesson_started", { lesson: lessonId });

  // New design: "Training · Week" above the title and the next two lessons with their thumbnails.
  const { v2 } = await getDesign();
  const upNext = v2 ? flat.slice(idx + 1, idx + 3) : [];
  const upThumbs = upNext.length
    ? await lessonThumbs(upNext.map((l) => l.id))
    : new Map<string, string>();
  const sectionTitle = outline.find((s) => s.id === flat[idx].section_id)?.title ?? "";

  return (
    <>
      <VideoPlayer
        lessonId={lesson.id}
        startSeconds={prog?.playback_seconds ?? 0}
        hasVideo={Boolean(lesson.video_key)}
        autoStart={sp.autoplay === "1" || (Boolean(program.autoplay_first) && idx === 0)}
        nextHref={
          Boolean(program.autoplay_next) && next
            ? `/programs/${slug}/${next.id}?autoplay=1`
            : undefined
        }
        poster={coverUrl(lesson.thumbnail_path)}
      />
      <div>
        {v2 ? (
          <p className="mb-1.5 text-[12.5px] text-muted">
            {[program.title, sectionTitle].filter(Boolean).join(" · ")}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-1.5">
          {lesson.duration_minutes ? (
            <Pill tone="navy">{lesson.duration_minutes} min</Pill>
          ) : null}
          {lesson.equipment ? <Pill tone="navy">{lesson.equipment}</Pill> : null}
          {prog?.completed_at ? <Pill>Completed</Pill> : null}
        </div>
        <h1 className="mt-2 font-display text-[19px] text-brand">{lesson.title}</h1>
        {lesson.summary ? (
          <p className="mt-1 text-xs text-muted">{lesson.summary}</p>
        ) : null}
      </div>
      {lesson.instructions ? (
        <Card>
          <Cap>Coaching points</Cap>
          <p className="mt-1 whitespace-pre-line text-xs">{lesson.instructions}</p>
        </Card>
      ) : null}
      {lesson.safety_notes ? (
        <Card className="border-[#ecdca4] bg-[#fbf5e1]">
          <Cap>Safety note</Cap>
          <p className="mt-1 text-xs">{lesson.safety_notes}</p>
        </Card>
      ) : null}
      {lesson.resource_path &&
      /\.(jpe?g|png|webp)$/i.test(String(lesson.resource_path)) ? (
        // An attached picture (for example instructions as an image) is shown on the page.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/api/resource?lessonId=${lesson.id}`}
          alt={`${lesson.title}: instructions`}
          className="w-full rounded-card border border-line"
        />
      ) : lesson.resource_path ? (
        <a
          href={`/api/resource?lessonId=${lesson.id}`}
          className="inline-flex min-h-11 items-center text-xs font-bold text-brand underline underline-offset-4"
        >
          Download the guide (PDF)
        </a>
      ) : null}

      <form action={completeLesson.bind(null, lesson.id, program.id, slug)}>
        <Button
          variant="primary"
          className={`min-h-12 w-full ${v2 ? "!rounded-2xl" : ""}`}
        >
          {prog?.completed_at ? "Completed. Continue" : "Mark complete"}
        </Button>
      </form>
      <div className="grid grid-cols-2 gap-2">
        {prev ? (
          <Link
            href={`/programs/${slug}/${prev.id}`}
            className="inline-flex min-h-11 items-center justify-center rounded-button border-2 border-line text-xs font-bold text-brand"
          >
            Previous
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link
            href={`/programs/${slug}/${next.id}`}
            className="inline-flex min-h-11 items-center justify-center rounded-button border-2 border-line text-xs font-bold text-brand"
          >
            Next
          </Link>
        ) : (
          <span />
        )}
      </div>
      {upNext.length ? (
        <section aria-labelledby="up-next" className="flex flex-col gap-1">
          <h2 id="up-next" className="px-0.5 pt-2 text-[17px] text-brand">
            Up next
          </h2>
          {upNext.map((l) => {
            const t = upThumbs.get(l.id);
            return (
              <Link
                key={l.id}
                href={`/programs/${slug}/${l.id}`}
                className="flex items-center gap-3 rounded-card bg-surface p-2.5"
              >
                <span className="w-28 shrink-0 overflow-hidden rounded-[10px]">
                  {t ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={t}
                      alt=""
                      loading="lazy"
                      className="aspect-video w-full object-cover"
                    />
                  ) : (
                    <span className="block aspect-video w-full bg-gradient-to-br from-brand-soft to-brand" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] leading-snug text-brand">
                    {l.title}
                  </span>
                  {l.duration_minutes ? (
                    <span className="text-[12px] text-muted">
                      {l.duration_minutes} min
                    </span>
                  ) : null}
                </span>
              </Link>
            );
          })}
        </section>
      ) : null}
    </>
  );
}
