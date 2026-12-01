"use client";

import Link from "next/link";
import { useState } from "react";
import { useDay } from "../DayProvider";
import { CheckinSheet } from "../CheckinSheet";

const tile =
  "flex flex-col gap-0.5 rounded-2xl bg-white/[0.07] px-3 py-2 text-left text-white transition-transform active:scale-[0.97]";
const label = "text-[11.5px] leading-tight text-[#a3a5c4]";
const big = "font-display text-[18px] leading-tight";
const small = "text-[11.5px] text-[#7f81a6]";
const ok = "text-[11.5px] text-[#9fe0b4]";

/**
 * New design: the dark CK Score card at the top of Home. Same logic as the classic card (DayProvider
 * saves every change on the server and puts the number back if a save fails), shown as tiles you tap.
 */
export function ScoreCardV2({
  name,
  streak,
  calories,
  workoutHref,
  weighOverdueDays,
}: {
  name: string;
  streak: number;
  /** Today's calories, only when the calorie tracker is switched on for her. */
  calories: { eaten: number; target: number | null } | null;
  workoutHref: string | null;
  /** Days since the last weigh-in when it is due or overdue, else null. */
  weighOverdueDays: number | null;
}) {
  const day = useDay();
  const [sheet, setSheet] = useState(false);
  const [editSteps, setEditSteps] = useState(false);
  const [stepsDraft, setStepsDraft] = useState("");
  const [fixTotal, setFixTotal] = useState(false);

  const item = (key: string) => day.items.find((i) => i.key === key);
  const isDone = (key: string) => (item(key)?.fraction ?? 0) >= 1;
  const left = day.items.filter((i) => i.fraction < 1).length;
  const litres = (ml: number) => `${+(ml / 1000).toFixed(2)}`;

  const tiles: React.ReactNode[] = [];
  if (calories)
    tiles.push(
      <Link key="kcal" href="/nutrition" className={tile}>
        <span className={label}>Calories</span>
        <span>
          <span className={big}>{calories.eaten.toLocaleString("en-CA")}</span>{" "}
          {calories.target ? (
            <span className={small}>/ {calories.target.toLocaleString("en-CA")}</span>
          ) : null}
        </span>
      </Link>,
    );
  if (item("workout"))
    tiles.push(
      isDone("workout") ? (
        <div key="workout" className={tile}>
          <span className={label}>Workout</span>
          <span className={`${ok} leading-[1.6]`}>✓ Done today</span>
        </div>
      ) : (
        <Link key="workout" href={workoutHref ?? "#today"} className={tile}>
          <span className={label}>Workout</span>
          <span className="text-[13.5px] font-medium leading-[1.6]">Start →</span>
        </Link>
      ),
    );
  if (item("water"))
    tiles.push(
      // The whole tile adds 250 mL; Undo appears once something has been added.
      <div key="water" className={`${tile} relative`}>
        <button
          type="button"
          onClick={() => void day.addWater(250)}
          className="flex flex-col gap-0.5 text-left"
          aria-label={`Water, ${litres(day.waterMl)} of ${litres(day.goals.waterTargetMl)} litres. Tap to add 250 mL`}
        >
          <span className={label}>Water · tap to add</span>
          <span>
            <span className={big}>{litres(day.waterMl)} L</span>{" "}
            <span className={isDone("water") ? ok : small}>
              {isDone("water") ? "✓" : `/ ${litres(day.goals.waterTargetMl)}`}
            </span>
          </span>
        </button>
        {day.waterMl > 0 ? (
          <button
            type="button"
            onClick={() => void day.undoWater()}
            className="absolute bottom-2 right-3 text-[11.5px] text-white/70 underline underline-offset-4"
            aria-label="Undo last water entry"
          >
            Undo
          </button>
        ) : null}
      </div>,
    );
  if (item("steps"))
    tiles.push(
      <button
        key="steps"
        id="steps"
        type="button"
        aria-expanded={editSteps}
        aria-label={`Steps, ${day.steps} of ${day.goals.stepGoal}. Tap to add steps`}
        onClick={() => {
          setStepsDraft("");
          setFixTotal(false);
          setEditSteps((v) => !v);
        }}
        className={tile}
      >
        <span className={label}>Steps · tap to add</span>
        <span>
          <span className={big}>{day.steps.toLocaleString("en-CA")}</span>{" "}
          <span className={isDone("steps") ? ok : small}>
            {isDone("steps") ? "✓" : `/ ${day.goals.stepGoal.toLocaleString("en-CA")}`}
          </span>
        </span>
      </button>,
    );
  if (item("checkin"))
    tiles.push(
      isDone("checkin") ? (
        <div key="checkin" className={tile}>
          <span className={label}>Check-in</span>
          <span className={`${ok} leading-[1.6]`}>✓ Done</span>
        </div>
      ) : (
        <button
          key="checkin"
          type="button"
          onClick={() => setSheet(true)}
          className={tile}
        >
          <span className={label}>Check-in</span>
          <span className="text-[13.5px] font-medium leading-[1.6]">Do it now →</span>
        </button>
      ),
    );
  // Weigh-in: a slim full-width row under the tiles (red when overdue) instead of a lone half tile.
  const weighRow = !item("weigh") ? null : isDone("weigh") ? (
    <div className="mt-2 flex items-center justify-between rounded-2xl bg-white/[0.07] px-3 py-2 text-[12.5px]">
      <span className="text-[#a3a5c4]">Weigh-in</span>
      <span className={ok}>✓ Today</span>
    </div>
  ) : (
    <Link
      href="/home?log=weight#weight"
      className="mt-2 flex items-center justify-between rounded-2xl bg-white px-3 py-2.5 text-[13px] text-brand transition-transform active:scale-[0.98]"
    >
      <span className="text-danger">
        {weighOverdueDays && weighOverdueDays > 0
          ? `Weigh-in · ${weighOverdueDays} days ago`
          : "Weigh-in due today"}
      </span>
      <span className="font-medium">Log now →</span>
    </Link>
  );

  return (
    <section
      aria-labelledby="ck-score"
      className="rounded-[26px] bg-brand p-4 text-white"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="ck-score" className="font-sans text-[13px] font-normal text-[#a3a5c4]">
          Today&apos;s CK Score
        </h2>
        {streak > 1 ? (
          <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11.5px] font-medium text-[#9fe0b4]">
            {streak}-day streak
          </span>
        ) : null}
      </div>
      <div className="flex items-end justify-between gap-2">
        <p className="font-display text-[40px] leading-[1.1]">
          {day.score}
          <span className="text-[15px] text-[#7f81a6]"> /100</span>
        </p>
        <p className="pb-1.5 text-[13px] text-[#a3a5c4]">
          {day.score >= 100 ? `Perfect day, ${name}` : `${left} left today`}
        </p>
      </div>
      <div
        role="progressbar"
        aria-label="Today's CK Score"
        aria-valuenow={day.score}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-2 h-[5px] overflow-hidden rounded-full bg-white/15"
      >
        <div
          className="h-full rounded-full bg-white transition-[width] duration-700"
          style={{ width: `${day.score}%` }}
        />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 [&>*:last-child:nth-child(odd)]:col-span-2">
        {tiles}
      </div>
      {weighRow}

      {editSteps ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const n = Math.round(Number(stepsDraft));
            if (!Number.isFinite(n) || n < 0 || n > 100000) return;
            if (fixTotal) void day.saveSteps(n);
            else if (n > 0) void day.addSteps(n);
            setEditSteps(false);
          }}
          className="mt-3 rounded-2xl bg-white p-3 text-brand"
        >
          <div className="flex items-end gap-2">
            <label className="flex-1 text-xs font-medium">
              {fixTotal
                ? "Correct my total steps for today"
                : `Steps to add (you have ${day.steps.toLocaleString("en-CA")} today)`}
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={100000}
                value={stepsDraft}
                onChange={(e) => setStepsDraft(e.target.value)}
                placeholder={fixTotal ? String(day.steps) : "For example 500"}
                className="mt-1 min-h-11 w-full rounded-2xl border-2 border-line bg-surface px-3 text-sm"
              />
            </label>
            <button className="min-h-11 rounded-button bg-brand px-4 text-xs font-medium text-on-brand">
              {fixTotal ? "Save" : "Add"}
            </button>
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-[11px]">
            <span className="text-muted" aria-live="polite">
              {!fixTotal && Number(stepsDraft) > 0
                ? `New total: ${(day.steps + Math.round(Number(stepsDraft))).toLocaleString("en-CA")}`
                : ""}
            </span>
            <button
              type="button"
              onClick={() => {
                setFixTotal((v) => !v);
                setStepsDraft("");
              }}
              className="min-h-9 font-medium text-brand underline underline-offset-4"
            >
              {fixTotal ? "Add to my total instead" : "Fix my total"}
            </button>
          </div>
        </form>
      ) : null}
      {day.error ? (
        <p
          role="alert"
          className="mt-2 rounded-xl bg-white px-3 py-2 text-xs text-danger"
        >
          {day.error}
        </p>
      ) : null}
      <CheckinSheet
        open={sheet}
        onClose={() => setSheet(false)}
        onSaved={day.markCheckinDone}
      />
    </section>
  );
}
