"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { DayCell } from "@ck/core";
import { setTimesBlocked } from "./actions";

const hourOf = (c: DayCell) => {
  const m = c.label.match(/^(\d+):\d+ (AM|PM)$/);
  if (!m) return 0;
  const h = Number(m[1]) % 12;
  return m[2] === "PM" ? h + 12 : h;
};
const PARTS = [
  { label: "morning", test: (h: number) => h < 12 },
  { label: "afternoon", test: (h: number) => h >= 12 && h < 17 },
  { label: "evening", test: (h: number) => h >= 17 },
];

/** Tap a time to block it (or open it again), like busy time in Google Calendar. */
export function BlockGrid({ cells: initial }: { cells: DayCell[] }) {
  const router = useRouter();
  const [cells, setCells] = useState(initial);
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);

  const apply = (targets: DayCell[], block: boolean) => {
    const pick = targets.filter((c) =>
      block ? c.state === "free" : c.state === "blocked",
    );
    if (!pick.length) return;
    const keys = new Set(pick.map((c) => c.start));
    const before = cells;
    setCells((cs) =>
      cs.map((c) =>
        keys.has(c.start) ? { ...c, state: block ? "blocked" : "free" } : c,
      ),
    );
    setError(false);
    start(async () => {
      const r = await setTimesBlocked(
        pick.map((c) => ({ start: c.start, end: c.end })),
        block,
      );
      if (!r.ok) {
        setCells(before);
        setError(true);
      }
      router.refresh();
    });
  };

  if (!cells.length)
    return (
      <p className="text-sm text-muted">
        No opening hours on this day. Add hours under Hours and settings.
      </p>
    );

  const quick =
    "rounded-full border border-[#dfe3ec] bg-white px-3 py-1.5 text-xs font-bold text-brand hover:border-brand/40";
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={quick} onClick={() => apply(cells, true)}>
          Block whole day
        </button>
        <button type="button" className={quick} onClick={() => apply(cells, false)}>
          Open whole day
        </button>
        {PARTS.map((p) => (
          <button
            key={p.label}
            type="button"
            className={quick}
            onClick={() =>
              apply(
                cells.filter((c) => p.test(hourOf(c))),
                true,
              )
            }
          >
            Block {p.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-3 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <i className="size-3 rounded border border-[#dfe3ec] bg-white" /> Open (tap to
          block)
        </span>
        <span className="flex items-center gap-1.5">
          <i className="size-3 rounded bg-[#eceef3] [background-image:repeating-linear-gradient(45deg,#d5d9e3_0_3px,transparent_3px_7px)]" />{" "}
          Blocked (tap to open)
        </span>
        <span className="flex items-center gap-1.5">
          <i className="size-3 rounded bg-brand" /> Booked
        </span>
        <span className="flex items-center gap-1.5">
          <i className="size-3 rounded bg-[#e3effb]" /> Busy in Google
        </span>
      </div>
      {PARTS.map((p) => {
        const row = cells.filter((c) => p.test(hourOf(c)));
        if (!row.length) return null;
        return (
          <section key={p.label} className="grid gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-muted">
              {p.label[0]!.toUpperCase() + p.label.slice(1)}
            </h3>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
              {row.map((c) => {
                const toggle = c.state === "free" || c.state === "blocked";
                const cls =
                  c.state === "booked"
                    ? "bg-brand text-on-brand"
                    : c.state === "blocked"
                      ? "bg-[#eceef3] text-muted line-through [background-image:repeating-linear-gradient(45deg,#dde1ea_0_3px,transparent_3px_8px)]"
                      : c.state === "google"
                        ? "bg-[#e3effb] text-[#2E5F8F]"
                        : c.state === "past"
                          ? "bg-white text-muted/50"
                          : "border border-[#dfe3ec] bg-white text-brand hover:border-brand/50";
                return (
                  <button
                    key={c.start}
                    type="button"
                    disabled={!toggle}
                    aria-pressed={c.state === "blocked"}
                    title={
                      c.state === "booked"
                        ? `Booked${c.who ? ` by ${c.who}` : ""}`
                        : c.state === "google"
                          ? "Busy in Google Calendar"
                          : c.state === "past"
                            ? "Too soon to book"
                            : c.state === "blocked"
                              ? "Blocked: tap to open"
                              : "Open: tap to block"
                    }
                    onClick={() => apply([c], c.state === "free")}
                    className={`min-h-12 rounded-xl px-2 py-1.5 text-sm font-bold leading-tight ${cls} ${toggle ? "cursor-pointer" : "cursor-default"}`}
                  >
                    {c.label}
                    {c.state === "booked" && c.who ? (
                      <span className="block truncate text-[11px] font-normal opacity-80">
                        {c.who}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
      <p className="text-xs text-muted" aria-live="polite">
        {error
          ? "That did not save. Try again."
          : pending
            ? "Saving…"
            : "Changes save as you tap. People booking online see them straight away."}
      </p>
    </div>
  );
}
