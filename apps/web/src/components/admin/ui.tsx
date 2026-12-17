import type { ReactNode } from "react";
import Link from "next/link";
import { HowButton } from "./Guides";

export const aInput =
  "min-h-10 w-full rounded-[10px] border border-[#c9ccda] bg-white px-3 text-sm font-medium focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30";

/** Page title, what the page is for, its buttons, and "How this works" (the guide for this page). */
export function H1({
  children,
  right,
  sub,
  how = true,
}: {
  children: ReactNode;
  right?: ReactNode;
  sub?: ReactNode;
  how?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 max-w-[68ch] flex-1 basis-[20rem]">
        <h1 className="font-display text-[28px] leading-tight text-brand md:text-[32px]">
          {children}
        </h1>
        {sub ? <div className="mt-1 text-[15px] text-muted">{sub}</div> : null}
      </div>
      {right || how ? (
        <div className="flex flex-wrap items-center gap-2">
          {right}
          {how ? <HowButton /> : null}
        </div>
      ) : null}
    </div>
  );
}

/** The way back to a list, above the title. */
export function Back({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="-mb-2 inline-flex min-h-9 items-center gap-2 self-start text-sm font-semibold text-brand hover:underline"
    >
      <svg
        viewBox="0 0 24 24"
        className="size-4 fill-none stroke-current"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M15 5l-7 7 7 7" />
      </svg>
      {children}
    </Link>
  );
}

/** A link or button in the admin's button shape. */
export const btnCls = (
  variant: "primary" | "ghost" | "danger" = "ghost",
  more = "",
): string =>
  `inline-flex min-h-10 items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-semibold disabled:opacity-60 ${
    {
      primary: "bg-brand text-on-brand hover:bg-brand-soft",
      ghost: "border border-[#c9ccda] bg-white text-brand hover:bg-[#f5f6fa]",
      danger: "border border-danger bg-white text-danger hover:bg-[#fdf3f1]",
    }[variant]
  } ${more}`;

/** The card every block sits on: white, one thin line, no shadow. */
export const cardCls = "rounded-[14px] border border-[#e3e5ee] bg-white";

/** Section tabs: a row with a gold underline under the open one. Wrap the links in <nav className={tabBar}>. */
export const tabBar = "flex gap-1 overflow-x-auto border-b border-[#e3e5ee]";
export const tabCls = (on: boolean) =>
  `inline-flex min-h-11 shrink-0 items-center gap-2 border-b-[3px] px-4 text-[15px] font-semibold ${on ? "border-accent text-brand" : "border-transparent text-muted hover:text-brand"}`;
/** Filter chips: navy when chosen, white with a thin ring otherwise. */
export const chipCls = (on: boolean) =>
  `inline-flex min-h-9 items-center gap-1.5 rounded-[10px] px-3 text-[13px] font-semibold ${on ? "bg-brand text-on-brand" : "border border-[#e3e5ee] bg-white text-brand hover:border-[#c9ccda]"}`;

/** Groups of a list with their counts ("31 CK Members"); the open one is navy. */
export function Groups({
  items,
  label = "Show",
}: {
  label?: string;
  items: { href: string; n: ReactNode; label: string; on: boolean }[];
}) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2">
      {items.map((g) => (
        <Link
          key={g.href + g.label}
          href={g.href}
          aria-current={g.on ? "page" : undefined}
          className={`inline-flex min-h-11 items-center gap-2 rounded-[10px] px-3.5 text-[15px] font-semibold ${g.on ? "bg-brand text-on-brand" : "border border-[#e3e5ee] bg-white text-brand hover:border-[#c9ccda]"}`}
        >
          <b className="text-lg font-bold tabular-nums">{g.n}</b> {g.label}
        </Link>
      ))}
    </nav>
  );
}

export function Panel({
  title,
  children,
  className = "",
  right,
  hot,
}: {
  title?: ReactNode;
  children: ReactNode;
  className?: string;
  right?: ReactNode;
  /** The one block to look at first: a gold outline. */
  hot?: boolean;
}) {
  return (
    <section
      className={`min-w-0 rounded-[14px] bg-white p-5 ${hot ? "border-2 border-accent" : "border border-[#e3e5ee]"} ${className}`}
    >
      {title || right ? (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title ? <h2 className="text-base font-bold text-brand">{title}</h2> : <span />}
          {right}
        </div>
      ) : null}
      {children}
    </section>
  );
}
/** Bold colour fills for headline numbers (design C). */
export const TONES = {
  violet: "bg-[#5B4BD6] text-white",
  pink: "bg-[#D9578A] text-white",
  green: "bg-[#2F8A4E] text-white",
  blue: "bg-[#2E7FC0] text-white",
  gold: "bg-[#C79A3B] text-white",
  orange: "bg-[#D9772A] text-white",
  navy: "bg-brand text-white",
} as const;
export type Tone = keyof typeof TONES;

export function Tile({
  value,
  label,
  tone,
  note,
}: {
  value: ReactNode;
  label: string;
  tone?: Tone;
  note?: ReactNode;
}) {
  return (
    <div className={`p-4 ${cardCls}`}>
      <span className="flex items-center gap-2 text-sm font-semibold text-brand">
        {tone ? (
          <i aria-hidden="true" className={`size-2.5 rounded-full ${TONES[tone]}`} />
        ) : null}
        {label}
      </span>
      <b className="mt-1 block text-[28px] font-bold leading-tight tabular-nums text-brand">
        {value}
      </b>
      {note ? (
        <span className="mt-0.5 block text-[13px] text-muted first-letter:uppercase">
          {note}
        </span>
      ) : null}
    </div>
  );
}
export function Status({
  tone,
  children,
}: {
  tone: "ok" | "warn" | "bad" | "mute";
  children: ReactNode;
}) {
  const t = {
    ok: "bg-success-soft text-success",
    warn: "bg-[#f6efd6] text-[#6f5712]",
    bad: "bg-[#f6dcd7] text-danger",
    mute: "bg-[#eceef5] text-[#4d536c]",
  }[tone];
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold first-letter:uppercase ${t}`}
    >
      {children}
    </span>
  );
}
export function ABtn({
  children,
  variant = "ghost",
  ...rest
}: {
  variant?: "primary" | "ghost" | "danger";
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...rest} className={btnCls(variant, rest.className ?? "")}>
      {children}
    </button>
  );
}
export function Table({ head, children }: { head: ReactNode[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] border-collapse text-sm">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th
                key={i}
                className="border-b border-[#e3e5ee] px-2 py-2.5 text-left text-[13px] font-semibold text-muted"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr:hover]:bg-[#f9fafc] [&>tr:last-child>td]:border-b-0">
          {children}
        </tbody>
      </table>
    </div>
  );
}
export const td = "border-b border-[#e9ebf2] px-2 py-3 align-top";
export function Flash({ children, bad }: { children: ReactNode; bad?: boolean }) {
  return (
    <p
      role={bad ? "alert" : "status"}
      className={`rounded-[10px] px-4 py-3 text-[15px] font-semibold ${bad ? "bg-[#fbeceb] text-[#93321f]" : "bg-success-soft text-[#14613a]"}`}
    >
      {children}
    </p>
  );
}
