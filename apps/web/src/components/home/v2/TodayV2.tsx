import Link from "next/link";
import type { TodayWorkout } from "@/lib/programs";
import { ActionButton } from "@/components/app/ActionButton";
import { completeWorkout } from "@/app/(app)/actions";

const pill =
  "flex min-h-10 flex-1 items-center justify-center rounded-xl bg-page text-[13px] font-medium text-brand";

function Thumb({
  src,
  className = "",
  whole = false,
}: {
  src: string | null;
  className?: string;
  /** A 2:1 training cover standing in for a lesson thumbnail: shown whole on navy. */
  whole?: boolean;
}) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      className={`aspect-video w-full ${whole ? "bg-brand object-contain" : "object-cover"} ${className}`}
    />
  ) : (
    <div
      aria-hidden="true"
      className={`aspect-video w-full bg-gradient-to-br from-brand-soft to-brand ${className}`}
    />
  );
}

/**
 * New design: "Today". A workout day shows the lesson's own 16:9 thumbnail (shown whole, so its
 * words are never cut off) and the start button; a rest day offers gentle options plus "train anyway".
 */
export function TodayV2({
  workout,
  thumb,
  done,
  restDay,
}: {
  workout: TodayWorkout;
  thumb: string | null;
  done: boolean;
  restDay: boolean;
}) {
  const image = thumb ?? workout.cover;
  if (restDay && !done) {
    return (
      <section id="today" className="flex scroll-mt-4 flex-col gap-2.5">
        <div className="flex items-baseline justify-between px-0.5 pt-2">
          <h2 className="text-[17px] text-brand">Today</h2>
          <span className="text-[13px] text-muted">Rest day</span>
        </div>
        <div className="rounded-card bg-surface p-3.5">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="grid size-9 shrink-0 place-items-center rounded-xl bg-page text-brand"
            >
              <svg
                viewBox="0 0 24 24"
                className="size-5 fill-none stroke-current"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M19.5 14.5A7.5 7.5 0 1 1 9.5 4.5a6 6 0 0 0 10 10z" />
              </svg>
            </span>
            <div className="min-w-0">
              <p className="text-[14px] font-medium text-brand">Recovery day</p>
              <p className="text-[12.5px] text-muted">
                Recovery is part of the plan. Choose something gentle.
              </p>
            </div>
          </div>
          <div className="mt-3 flex gap-1.5">
            <Link href="/programs?view=categories&category=mobility" className={pill}>
              Mobility
            </Link>
            <Link href="#steps" className={pill}>
              Walk
            </Link>
            <Link href="/programs?view=categories&category=mobility" className={pill}>
              Stretch
            </Link>
          </div>
          <Link
            href="/accountability"
            className="mt-2 inline-flex min-h-9 items-center text-[12.5px] font-medium text-brand underline underline-offset-4"
          >
            View tomorrow&apos;s workout
          </Link>
        </div>
        {workout.href ? (
          <Link
            href={workout.href}
            className="flex items-center gap-3 rounded-card bg-surface p-2.5"
          >
            <span className="w-32 shrink-0 overflow-hidden rounded-xl">
              <Thumb src={image} whole={!thumb} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[12.5px] text-muted">
                Feeling good? Train anyway
              </span>
              <span className="block truncate text-[14px] font-medium text-brand">
                {workout.title}
              </span>
              <span className="block truncate text-[12.5px] text-muted">
                {workout.subtitle}
              </span>
            </span>
            <span aria-hidden="true" className="pr-1 text-muted">
              ›
            </span>
          </Link>
        ) : null}
      </section>
    );
  }
  return (
    <section id="today" className="flex scroll-mt-4 flex-col gap-2.5">
      <div className="flex items-baseline justify-between px-0.5 pt-2">
        <h2 className="text-[17px] text-brand">Today</h2>
        <span className="truncate pl-3 text-[13px] text-muted">
          {workout.label.replace(/^Today( · )?/, "") || "Your session"}
        </span>
      </div>
      <div className="overflow-hidden rounded-card bg-brand text-white">
        {workout.href ? (
          <Link href={workout.href} className="relative block" aria-label={workout.title}>
            <Thumb src={image} whole={!thumb} />
            {!done ? (
              <span
                aria-hidden="true"
                className="absolute bottom-3 right-3 grid size-12 place-items-center rounded-full bg-white/90 text-brand"
              >
                <svg viewBox="0 0 24 24" className="ml-0.5 size-4 fill-current">
                  <path d="M7 4.5l13 7.5-13 7.5z" />
                </svg>
              </span>
            ) : null}
          </Link>
        ) : null}
        <div className="p-4">
          <p className="font-display text-[19px] leading-snug">{workout.title}</p>
          <p className="mt-0.5 text-[12.5px] text-[#a3a5c4]">{workout.subtitle}</p>
          <div className="mt-3">
            {done ? (
              <span className="inline-flex rounded-full bg-white/10 px-3 py-1 text-[12.5px] font-medium text-[#9fe0b4]">
                ✓ Workout complete
              </span>
            ) : workout.href ? (
              <Link
                href={workout.href}
                className="inline-flex min-h-12 w-full items-center justify-center rounded-2xl bg-white text-[14px] font-medium text-brand"
              >
                Start workout
              </Link>
            ) : workout.scheduled ? (
              <ActionButton
                variant="ghost"
                run={completeWorkout}
                className="min-h-12 w-full !rounded-2xl border-white bg-white px-6 text-sm"
              >
                Mark workout done
              </ActionButton>
            ) : (
              <Link
                href="/programs"
                className="inline-flex min-h-12 w-full items-center justify-center rounded-2xl bg-white text-[14px] font-medium text-brand"
              >
                Choose a training
              </Link>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
