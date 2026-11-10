"use client";
import { useState } from "react";
import {
  MEAL_LABELS,
  MEAL_TYPES,
  grams,
  portionMacros,
  portionOptions,
  portionUnit,
  type FoodProduct,
  type FoodScoreLabel,
  type Portion,
} from "@ck/core";
import { Button, Cap, Card } from "@/components/app/ui";
import { logFood } from "@/app/(app)/nutrition/scan/actions";

const TONE: Record<FoodScoreLabel, string> = {
  Great: "text-success",
  Good: "text-success",
  OK: "text-accent",
  Poor: "text-danger",
};

/** The CK Score ring. The number and the word are always written out, so it never relies on colour. */
export function ScoreDial({
  score,
  label,
  size = "lg",
}: {
  score: number;
  label: FoodScoreLabel;
  size?: "lg" | "sm";
}) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const big = size === "lg";
  return (
    <div
      role="img"
      aria-label={`CK Score ${score} out of 100: ${label}`}
      className={`relative shrink-0 ${big ? "size-28" : "size-12"}`}
    >
      <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden>
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="10"
          className="text-page"
        />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.max(0, Math.min(100, score)) / 100)}
          className={TONE[label]}
        />
      </svg>
      <div
        aria-hidden
        className="absolute inset-0 flex flex-col items-center justify-center leading-none"
      >
        <span className={`font-extrabold text-brand ${big ? "text-3xl" : "text-sm"}`}>
          {score}
        </span>
        {big ? <span className="mt-1 text-xs font-bold text-brand">{label}</span> : null}
      </div>
    </div>
  );
}

const SERVING_CHOICES = [0.5, 1, 1.5, 2];
const field =
  "mt-1 min-h-11 w-full rounded-2xl border-2 border-line bg-surface px-3 text-sm font-normal";

/** Portion picker and "Log this". Shows the numbers live; the server works them out again on save. */
export function LogFood({
  product,
  mealType,
}: {
  product: FoodProduct;
  mealType: string;
}) {
  const can = portionOptions(product);
  const [mode, setMode] = useState<"servings" | "grams">(
    can.servings ? "servings" : "grams",
  );
  const [servings, setServings] = useState(1);
  const [g, setG] = useState(String(product.servingG ?? 100));
  const portion: Portion = mode === "grams" ? { grams: Number(g) } : { servings };
  const result = portionMacros(product, portion);

  if (!can.servings && !can.grams) return null;
  return (
    <Card>
      <Cap>Log this</Cap>
      <form action={logFood} className="mt-2 flex flex-col gap-3">
        <input type="hidden" name="barcode" value={product.barcode} />
        <input type="hidden" name="mode" value={mode} />
        <input
          type="hidden"
          name="amount"
          value={mode === "grams" ? g : String(servings)}
        />
        {can.servings && can.grams ? (
          <div role="radiogroup" aria-label="Log by" className="grid grid-cols-2 gap-2">
            {(["servings", "grams"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                onClick={() => setMode(m)}
                className={`min-h-11 rounded-button border-2 text-xs font-bold ${mode === m ? "border-brand bg-brand text-on-brand" : "border-line text-brand"}`}
              >
                {m === "servings"
                  ? "Servings"
                  : portionUnit(product) === "mL"
                    ? "mL"
                    : "Grams"}
              </button>
            ))}
          </div>
        ) : null}
        {mode === "servings" ? (
          <div>
            <p className="text-xs font-bold text-brand">
              How many servings?
              {product.servingSize ? (
                <span className="font-normal text-muted">
                  {" "}
                  (1 serving = {product.servingSize})
                </span>
              ) : null}
            </p>
            <div
              role="radiogroup"
              aria-label="Servings"
              className="mt-1 grid grid-cols-4 gap-2"
            >
              {SERVING_CHOICES.map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={servings === n}
                  onClick={() => setServings(n)}
                  className={`min-h-11 rounded-button border-2 text-sm font-bold ${servings === n ? "border-brand bg-brand text-on-brand" : "border-line text-brand"}`}
                >
                  {n === 0.5 ? "½" : n === 1.5 ? "1½" : n}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <label className="block text-xs font-bold text-brand">
            How many {portionUnit(product) === "mL" ? "mL" : "grams"}?
            <input
              value={g}
              onChange={(e) => setG(e.target.value.replace(/[^\d.]/g, "").slice(0, 6))}
              inputMode="decimal"
              className={field}
            />
          </label>
        )}
        <label className="block text-xs font-bold text-brand">
          Meal
          <select name="meal_type" defaultValue={mealType} className={field}>
            {MEAL_TYPES.map((t) => (
              <option key={t} value={t}>
                {MEAL_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
        <p aria-live="polite" className="text-sm font-bold text-brand">
          {result
            ? `${result.calories} kcal · ${grams(result.protein)} protein`
            : `Choose an amount between 1 and 2000 ${portionUnit(product)}.`}
          {result ? (
            <span className="block text-xs font-normal text-muted">
              {result.serving} · Carbs {grams(result.carbs)} · Fat {grams(result.fat)}
            </span>
          ) : null}
        </p>
        <Button disabled={!result}>Log this to today</Button>
      </form>
    </Card>
  );
}
