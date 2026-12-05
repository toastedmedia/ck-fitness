import type { ReactNode } from "react";
import { PlaceEyebrow } from "./PlaceEyebrow";

export const aInput =
  "min-h-10 w-full rounded-xl border border-[#dfe3ec] bg-white px-3 text-sm shadow-[inset_0_1px_2px_rgba(20,27,54,0.04)] focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30";

/** Page title with the place it belongs to above it (design C). */
export function H1({
  children,
  right,
  sub,
}: {
  children: ReactNode;
  right?: ReactNode;
  sub?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <PlaceEyebrow />
        <h1 className="font-display text-[26px] leading-tight text-brand">{children}</h1>
        {sub ? <p className="text-sm text-muted">{sub}</p> : null}
      </div>
      {right}
    </div>
  );
}

/** Section tabs: a row with a gold underline under the open one. Wrap the links in <nav className={tabBar}>. */
export const tabBar = "flex gap-1 overflow-x-auto border-b border-[#e6e9f0]";
export const tabCls = (on: boolean) =>
  `inline-flex min-h-10 shrink-0 items-center border-b-2 px-4 text-sm font-semibold ${on ? "border-accent text-brand" : "border-transparent text-muted hover:text-brand"}`;
/** Filter chips: navy when chosen, white with a thin ring otherwise. */
export const chipCls = (on: boolean) =>
  `inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-xs font-bold ${on ? "bg-brand text-on-brand shadow-sm" : "bg-white text-brand ring-1 ring-[#dfe3ec] hover:ring-brand/40"}`;
export function Panel({
  title,
  children,
  className = "",
}: {
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-2xl bg-white p-5 shadow-[0_2px_14px_rgba(20,27,54,0.08)] ring-1 ring-[#eef0f5] ${className}`}
    >
      {title ? <h2 className="mb-3 font-display text-base text-brand">{title}</h2> : null}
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
  if (tone)
    return (
      <div className={`rounded-2xl p-4 ${TONES[tone]}`}>
        <span className="block text-xs font-semibold opacity-90">{label}</span>
        <b className="mt-1 block font-display text-3xl tabular-nums">{value}</b>
        {note ? <span className="mt-1 block text-xs opacity-85">{note}</span> : null}
      </div>
    );
  return (
    <div className="rounded-2xl bg-white p-4 shadow-[0_2px_14px_rgba(20,27,54,0.08)] ring-1 ring-[#eef0f5]">
      <b className="block font-display text-3xl tabular-nums text-brand">{value}</b>
      <span className="text-xs text-muted">{label}</span>
      {note ? <span className="mt-1 block text-xs text-muted">{note}</span> : null}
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
    mute: "bg-page text-muted",
  }[tone];
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${t}`}>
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
  const v = {
    primary: "bg-brand text-on-brand",
    ghost: "border border-[#dfe3ec] bg-white text-brand hover:border-brand/40",
    danger: "border border-danger bg-white text-danger",
  }[variant];
  return (
    <button
      {...rest}
      className={`inline-flex min-h-10 items-center justify-center rounded-xl px-4 text-xs font-bold shadow-sm disabled:opacity-60 ${v} ${rest.className ?? ""}`}
    >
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
                className="border-b border-[#e6e9f0] bg-[#f7f8fb] px-2 py-2.5 text-left text-[11px] font-bold uppercase tracking-wider text-muted first:rounded-l-lg last:rounded-r-lg"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr:hover]:bg-[#f9fafc]">{children}</tbody>
      </table>
    </div>
  );
}
export const td = "border-b border-[#eef0f5] px-2 py-3 align-top";
export function Flash({ children, bad }: { children: ReactNode; bad?: boolean }) {
  return (
    <p
      role={bad ? "alert" : "status"}
      className={`rounded-xl border-l-4 p-3 text-sm font-semibold ${bad ? "border-danger bg-[#fbeceb] text-danger" : "border-success bg-success-soft text-success"}`}
    >
      {children}
    </p>
  );
}
