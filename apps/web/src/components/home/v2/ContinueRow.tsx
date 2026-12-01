import Link from "next/link";
import type { ContinueItem } from "@/lib/training-thumbs";

/**
 * New design: "Continue training". Trainings she has started, as cards you swipe sideways, each
 * showing her next lesson's own thumbnail (16:9, shown whole) and her progress.
 */
export function ContinueRow({
  items,
  title = "Continue training",
}: {
  items: ContinueItem[];
  title?: string;
}) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="continue-h" className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between px-0.5 pt-2">
        <h2 id="continue-h" className="text-[17px] text-brand">
          {title}
        </h2>
        <Link href="/programs" className="text-[13px] text-muted">
          See all
        </Link>
      </div>
      <div className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {items.map((t) => (
          <Link
            key={t.programId}
            href={t.nextHref ?? `/programs/${t.slug}`}
            className="w-[232px] shrink-0 snap-start overflow-hidden rounded-card bg-surface"
          >
            <span className="relative block">
              {t.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={t.image}
                  alt=""
                  className={`aspect-video w-full ${t.imageIsCover ? "bg-brand object-contain" : "object-cover"}`}
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="block aspect-video w-full bg-gradient-to-br from-brand-soft to-brand"
                />
              )}
              {t.done ? (
                <span className="absolute right-2.5 top-2.5 rounded-full bg-brand/80 px-2.5 py-0.5 text-[11.5px] font-medium text-white">
                  Completed
                </span>
              ) : (
                <span
                  aria-hidden="true"
                  className="absolute bottom-2.5 right-2.5 grid size-10 place-items-center rounded-full bg-white/90 text-brand"
                >
                  <svg viewBox="0 0 24 24" className="ml-0.5 size-3.5 fill-current">
                    <path d="M7 4.5l13 7.5-13 7.5z" />
                  </svg>
                </span>
              )}
            </span>
            <span className="block px-3.5 pb-3.5 pt-3">
              <span className="block truncate text-[14px] font-medium text-brand">
                {t.title}
              </span>
              <span className="mb-2 mt-0.5 block truncate text-[12.5px] text-muted">
                {t.done
                  ? "Do it again any time"
                  : `Next: ${t.nextTitle ?? "Open training"}`}
              </span>
              <span className="flex items-center gap-2">
                <span className="h-[5px] flex-1 overflow-hidden rounded-full bg-page">
                  <span
                    className="block h-full rounded-full bg-brand"
                    style={{ width: `${t.pct}%` }}
                  />
                </span>
                <span className="text-[12px] text-muted">{t.pct}%</span>
              </span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
