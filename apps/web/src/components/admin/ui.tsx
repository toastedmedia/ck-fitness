import type { ReactNode } from "react";

export const aInput =
  "min-h-10 w-full rounded-xl border-2 border-line bg-surface px-3 text-sm";

export function H1({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="font-display text-[26px] leading-tight text-brand">{children}</h1>
      {right}
    </div>
  );
}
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
    ghost: "border-2 border-line text-brand",
    danger: "border-2 border-danger text-danger",
  }[variant];
  return (
    <button
      {...rest}
      className={`inline-flex min-h-10 items-center justify-center rounded-button px-4 text-xs font-bold disabled:opacity-60 ${v} ${rest.className ?? ""}`}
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
                className="border-b border-line px-2 py-2 text-left text-[11px] font-bold uppercase tracking-wider text-muted"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export const td = "border-b border-line px-2 py-2.5 align-top";
export function Flash({ children, bad }: { children: ReactNode; bad?: boolean }) {
  return (
    <p
      role={bad ? "alert" : "status"}
      className={`rounded-card p-3 text-sm font-semibold ${bad ? "bg-[#f6dcd7] text-danger" : "bg-success-soft text-success"}`}
    >
      {children}
    </p>
  );
}
