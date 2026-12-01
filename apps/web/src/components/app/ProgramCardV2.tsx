import Link from "next/link";
import type { CardProgram } from "./ProgramCard";

const LOCK = (
  <svg
    viewBox="0 0 24 24"
    className="size-3 fill-none stroke-current"
    strokeWidth="2.4"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <rect x="5" y="11" width="14" height="9.5" rx="2.5" />
    <path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3" />
  </svg>
);

/** White "Members" label, top right so it never covers the CHARDIKALA logo on the thumbnails. */
export function MembersChip() {
  return (
    <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11.5px] font-medium text-brand">
      {LOCK}
      Members
    </span>
  );
}

/** One standard size: 16:9 (1600 x 900), like lesson thumbnails. Older covers of another shape are shown whole on navy. */
function Cover({ src, locked }: { src: string | null; locked: boolean }) {
  return (
    <span className="relative block overflow-hidden">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          loading="lazy"
          className="aspect-video w-full bg-brand object-contain"
        />
      ) : (
        <span
          aria-hidden="true"
          className="block aspect-video w-full bg-gradient-to-br from-brand-soft to-brand"
        />
      )}
      {locked ? <MembersChip /> : null}
    </span>
  );
}

const meta = (p: CardProgram) =>
  [
    p.duration_label,
    p.locked
      ? "For members"
      : p.access_level === "free"
        ? "Free"
        : p.access_level === "coach_only"
          ? "Coaching"
          : "Member",
  ]
    .filter(Boolean)
    .join(" · ");

/** New design: a list row with the training's 16:9 thumbnail on the left. */
export function ProgramRow({ p }: { p: CardProgram }) {
  return (
    <Link
      href={`/programs/${p.slug}`}
      className="flex items-center gap-3 rounded-card bg-surface p-2.5"
    >
      <span className="w-[120px] shrink-0 overflow-hidden rounded-xl">
        <Cover src={p.cover} locked={false} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-medium text-brand">
          {p.title}
        </span>
        <span className="flex items-center gap-1 text-[12.5px] text-muted">
          {p.locked ? LOCK : null}
          {meta(p)}
        </span>
        {p.progressPct !== null && !p.locked ? (
          <span className="mt-1.5 flex items-center gap-2">
            <span className="h-[5px] flex-1 overflow-hidden rounded-full bg-page">
              <span
                className="block h-full rounded-full bg-brand"
                style={{ width: `${p.progressPct}%` }}
              />
            </span>
            <span className="text-[12px] text-muted">{p.progressPct}%</span>
          </span>
        ) : null}
      </span>
      <span aria-hidden="true" className="pr-1 text-muted">
        ›
      </span>
    </Link>
  );
}

/**
 * New design: member trainings for a free account, in full colour with a Members label, so she sees
 * what is inside. The first one is shown large. Tapping opens the training page with the
 * "This training is for members" card (no price, no buy button: App Store rules).
 */
export function MemberGrid({ items }: { items: CardProgram[] }) {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {items.map((p, i) => (
        <Link
          key={p.slug}
          href={`/programs/${p.slug}`}
          className={`overflow-hidden rounded-[20px] bg-surface ${i === 0 ? "col-span-2" : ""}`}
        >
          <Cover src={p.cover} locked />
          <span className="block px-3 pb-3 pt-2.5">
            <span
              className={`block font-medium text-brand ${i === 0 ? "text-[15px]" : "text-[13.5px] leading-snug"}`}
            >
              {p.title}
            </span>
            {p.duration_label ? (
              <span className="text-[12.5px] text-muted">{p.duration_label}</span>
            ) : null}
          </span>
        </Link>
      ))}
    </div>
  );
}
