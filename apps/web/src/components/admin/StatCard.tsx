import type { ReactNode } from "react";

/** Line icons (24 x 24 strokes) for stat cards. */
export const STAT_ICONS = {
  send: "M4 12l16-8-6 16-3-7z",
  inbox: "M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5",
  open: "M3 9l9-6 9 6v11H3zM3 9l9 6 9-6",
  click: "M9 3v6M4.5 5.5l3 3M3 12h6M13 13l8 3-3 1.5-1.5 3z",
  user: "M12 4a4 4 0 100 8 4 4 0 000-8zM4 21c1-4 4-6 8-6s7 2 8 6",
  out: "M15 5h4v14h-4M10 8l-4 4 4 4M6 12h11",
  bolt: "M13 3L5 14h6l-1 7 8-11h-6z",
  clock: "M12 4a8 8 0 100 16 8 8 0 000-16zM12 8v4l3 2",
  mail: "M3 6h18v12H3zM3 7l9 6 9-6",
  stop: "M6 6h12v12H6z",
  users:
    "M9 4a3 3 0 100 6 3 3 0 000-6zM3 20c.5-3.5 3-5 6-5s5.5 1.5 6 5M17 6a2.4 2.4 0 110 4.8M16 14.2c2.6 0 4.5 1.3 5 4.3",
} as const;

export function LineIcon({ d, className = "size-5" }: { d: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

/**
 * One number: the label, the number, and a short note (trend or what it means). Plain on purpose, so
 * the work on the page stands out. `icon` and `color` are kept for the pages that still pass them.
 */
export function StatCard({
  label,
  value,
  note,
  href,
}: {
  icon?: string;
  color?: string;
  label: string;
  value: ReactNode;
  note?: ReactNode;
  href?: string;
}) {
  const inner = (
    <>
      <span className="text-sm font-semibold text-brand">{label}</span>
      <b className="mt-1 block text-[28px] font-bold leading-tight tabular-nums text-brand">
        {value}
      </b>
      {note ? (
        <span className="mt-0.5 block text-[13px] font-medium first-letter:uppercase">
          {note}
        </span>
      ) : null}
    </>
  );
  const cls =
    "block min-w-0 rounded-[14px] border border-[#e3e5ee] bg-white p-4 [overflow-wrap:anywhere]";
  return href ? (
    <a href={href} className={`${cls} hover:border-[#c9ccda] hover:bg-[#fafbfd]`}>
      {inner}
    </a>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

/** "▲ +4 pts vs before" in green, red or grey. */
export function Trend({
  diff,
  unit = "",
  vs,
}: {
  diff: number | null;
  unit?: string;
  vs: string;
}) {
  if (diff == null)
    return <span className="text-muted">Nothing to compare with yet</span>;
  return (
    <span className={diff > 0 ? "text-success" : diff < 0 ? "text-danger" : "text-muted"}>
      {diff > 0 ? "▲ +" : diff < 0 ? "▼ " : "• "}
      {diff}
      {unit} vs {vs}
    </span>
  );
}
