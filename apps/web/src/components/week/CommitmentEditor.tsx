"use client";

import { useState } from "react";
import { setCommitment } from "@/app/(app)/actions";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Her weekly plan: tap the days she trains, + and - for workouts a week, and the reminder time. */
export function CommitmentEditor({
  days,
  target,
  time,
}: {
  days: number[];
  target: number;
  time: string;
}) {
  const [picked, setPicked] = useState<number[]>(days);
  const [n, setN] = useState(target);
  const toggle = (d: number) =>
    setPicked((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d].sort()));
  return (
    <section
      aria-label="My plan"
      className="rounded-card border border-line bg-surface p-4"
    >
      <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-accent-strong">
        My plan
      </p>
      <p className="mt-0.5 text-[15px] font-bold text-brand">
        {n} workout{n === 1 ? "" : "s"} a week
        {picked.length ? ` on ${picked.map((d) => DAYS[d]).join(", ")}` : ""}
      </p>
      <form action={setCommitment} className="mt-3 flex flex-col gap-4">
        <div>
          <p className="text-xs font-bold text-brand">Training days</p>
          <div className="mt-1.5 grid grid-cols-7 gap-1.5">
            {DAYS.map((d, i) => (
              <button
                key={d}
                type="button"
                aria-pressed={picked.includes(i)}
                onClick={() => toggle(i)}
                className={`min-h-11 rounded-2xl text-[11.5px] font-bold transition-colors ${picked.includes(i) ? "bg-brand text-white" : "border-2 border-line bg-surface text-brand"}`}
              >
                {d}
              </button>
            ))}
          </div>
          {picked.map((d) => (
            <input key={d} type="hidden" name="days" value={d} />
          ))}
        </div>
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-bold text-brand">Workouts a week</p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="One fewer workout"
              onClick={() => setN((v) => Math.max(1, v - 1))}
              className="grid size-10 place-items-center rounded-full border-2 border-line text-lg font-bold text-brand"
            >
              −
            </button>
            <span
              className="w-6 text-center text-lg font-extrabold tabular-nums text-brand"
              aria-live="polite"
            >
              {n}
            </span>
            <button
              type="button"
              aria-label="One more workout"
              onClick={() => setN((v) => Math.min(7, v + 1))}
              className="grid size-10 place-items-center rounded-full border-2 border-line text-lg font-bold text-brand"
            >
              +
            </button>
          </div>
          <input type="hidden" name="target" value={n} />
        </div>
        <label className="flex items-center justify-between gap-3 text-xs font-bold text-brand">
          Workout reminder
          <input
            name="time"
            type="time"
            defaultValue={time}
            className="min-h-11 rounded-2xl border-2 border-line bg-surface px-3 text-sm font-normal"
          />
        </label>
        {picked.length === 0 ? (
          <p className="text-xs text-danger">Pick at least one training day.</p>
        ) : null}
        <button
          type="submit"
          disabled={picked.length === 0}
          className="min-h-12 rounded-full bg-brand text-sm font-bold text-white disabled:opacity-40"
        >
          Save my plan
        </button>
      </form>
    </section>
  );
}
