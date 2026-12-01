import type { Metadata } from "next";
import Link from "next/link";
import {
  MEAL_LABELS,
  MEAL_TYPES,
  loggingStreak,
  addDays,
  approxKcal,
  dayProgress,
  grams,
  localTime,
  macroTargets,
  type MealType,
} from "@ck/core";
import { Button, Cap, Card } from "@/components/app/ui";
import { Bar, LockedNutrition } from "@/components/nutrition/Bits";
import { LogMealButton } from "@/components/nutrition/LogMealButton";
import { track } from "@/lib/events";
import { aiConfigured } from "@/lib/nutrition-ai";
import { scansLeftToday } from "@/lib/nutrition-limits";
import {
  PROFILE_COLUMNS,
  nutritionGate,
  type NutritionProfileRow,
} from "@/lib/nutrition";
import { redirect } from "next/navigation";
import { copyYesterday } from "./actions";

export const metadata: Metadata = { title: "Nutrition" };

interface Meal {
  id: string;
  meal_type: MealType;
  eaten_at: string;
  description: string | null;
  ai_estimated: boolean;
  photo_path: string | null;
  final_calories: number;
  final_protein_g: number;
  final_carbs_g: number;
  final_fat_g: number;
}

export default async function NutritionPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const sp = await searchParams;
  const { supabase, user, tz, today, allowed, native } = await nutritionGate();
  if (!allowed) return <LockedNutrition native={native} />;
  const date =
    /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") && sp.date! <= today ? sp.date! : today;

  const [{ data: np }, { data: mealRows }] = await Promise.all([
    supabase
      .from("nutrition_profiles")
      .select(PROFILE_COLUMNS)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("meal_logs")
      .select(
        "id,meal_type,eaten_at,description,ai_estimated,photo_path,final_calories,final_protein_g,final_carbs_g,final_fat_g",
      )
      .eq("user_id", user.id)
      .eq("meal_date", date)
      .order("eaten_at"),
  ]);
  const profile = np as NutritionProfileRow | null;
  if (!profile) redirect("/nutrition/setup");
  const meals = (mealRows ?? []) as Meal[];
  const target = {
    calories: profile.daily_calorie_target,
    protein: profile.daily_protein_target,
  };
  const targets = macroTargets({
    ...target,
    carbs: profile.daily_carbs_target,
    fat: profile.daily_fat_target,
  });
  const day = dayProgress(
    target,
    meals.map((m) => ({
      calories: m.final_calories,
      protein: Number(m.final_protein_g),
      carbs: Number(m.final_carbs_g),
      fat: Number(m.final_fat_g),
    })),
  );
  // Thumbnails: short-lived links to private photos.
  // Streak and "copy yesterday" helpers (cheap: dates only).
  const { data: recentDays } = await supabase
    .from("meal_logs")
    .select("meal_date")
    .eq("user_id", user.id)
    .gte("meal_date", addDays(today, -60));
  const loggedDates = [...new Set((recentDays ?? []).map((r) => r.meal_date as string))];
  const streak = loggingStreak(loggedDates, today);
  const canCopy =
    date === today && meals.length === 0 && loggedDates.includes(addDays(today, -1));
  const paths = meals.map((m) => m.photo_path).filter((p): p is string => Boolean(p));
  const { data: signed } = paths.length
    ? await supabase.storage.from("meal-photos").createSignedUrls(paths, 120)
    : { data: [] };
  const thumb = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
  if (date === today) await track(user.id, "nutrition_page_viewed");

  const quick =
    aiConfigured() && (await scansLeftToday(supabase, user.id, tz, today)).left !== 0;
  const isToday = date === today;
  const label = isToday
    ? "Today"
    : new Date(`${date}T12:00:00Z`).toLocaleDateString("en-CA", {
        weekday: "short",
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      });

  return (
    <>
      <h1 className="sr-only">Nutrition</h1>
      <div className="flex items-center justify-between gap-2">
        <Link
          href={`/nutrition?date=${addDays(date, -1)}`}
          aria-label="Previous day"
          className="flex min-h-11 min-w-11 items-center justify-center rounded-button border-2 border-line text-brand"
        >
          ←
        </Link>
        <p className="font-bold text-brand">{label}</p>
        {isToday ? (
          <span className="min-w-11" />
        ) : (
          <Link
            href={`/nutrition?date=${addDays(date, 1)}`}
            aria-label="Next day"
            className="flex min-h-11 min-w-11 items-center justify-center rounded-button border-2 border-line text-brand"
          >
            →
          </Link>
        )}
      </div>

      <Card>
        <Cap>{isToday ? "Today" : label}</Cap>
        <p className="mt-1 text-2xl font-extrabold text-brand">
          {day.consumed.calories.toLocaleString("en-CA")}
          <span className="text-sm font-bold text-muted">
            {" "}
            / {target.calories.toLocaleString("en-CA")} kcal
          </span>
        </p>
        <Bar pct={day.caloriesPct} label="Calories toward today's target" />
        <p className="mt-1 text-xs">
          {day.overCalories
            ? "Today's estimated intake is above your current target."
            : `${day.remainingCalories.toLocaleString("en-CA")} kcal remaining`}
        </p>
        <div className="mt-3">
          <p className="text-sm font-bold text-brand">
            Protein {grams(day.consumed.protein)}
            <span className="font-normal text-muted"> / {target.protein}g</span>
          </p>
          <Bar pct={day.proteinPct} label="Protein toward today's target" />
          <p className="mt-1 text-xs">
            {day.proteinMet ? "Protein goal reached" : `${day.remainingProtein}g to go`}
          </p>
        </div>
        {(
          [
            ["Carbs", day.consumed.carbs, targets.carbs],
            ["Fat", day.consumed.fat, targets.fat],
          ] as const
        ).map(([name, eaten, goal]) => (
          <div key={name} className="mt-3">
            <p className="text-sm font-bold text-brand">
              {name} {grams(eaten)}
              <span className="font-normal text-muted"> / {goal}g</span>
            </p>
            <Bar
              pct={goal ? Math.min(100, Math.round((eaten / goal) * 100)) : 0}
              label={`${name} toward today's target`}
            />
          </div>
        ))}
        <p className="mt-3 text-xs text-muted">
          {meals.length} meal{meals.length === 1 ? "" : "s"} logged
        </p>
      </Card>

      <LogMealButton
        href={`/nutrition/log?date=${date}`}
        quick={quick}
        className="inline-flex min-h-12 items-center justify-center rounded-button bg-brand px-4 text-sm font-bold text-on-brand"
      >
        + Log meal
      </LogMealButton>
      {/* A full page load (not a client-side link): the scan page has its own camera permission header. */}
      <a
        href="/nutrition/scan"
        className="inline-flex min-h-12 items-center justify-center rounded-button border-2 border-line px-4 text-sm font-bold text-brand"
      >
        Scan a packaged food
      </a>
      {streak >= 2 ? (
        <p className="text-center text-xs font-bold text-brand">
          {streak}-day logging streak. Keep it going.
        </p>
      ) : null}
      {canCopy ? (
        <form action={copyYesterday}>
          <Button variant="ghost" className="w-full">
            Copy yesterday&apos;s meals
          </Button>
        </form>
      ) : null}

      {MEAL_TYPES.map((t) => {
        const list = meals.filter((m) => m.meal_type === t);
        if (list.length === 0 && t === "other") return null;
        return (
          <section key={t} className="flex flex-col gap-2">
            <Cap>{t === "snack" ? "Snacks" : MEAL_LABELS[t]}</Cap>
            {list.length === 0 ? (
              <p className="text-xs text-muted">Nothing logged.</p>
            ) : (
              list.map((m) => {
                const img = m.photo_path ? thumb.get(m.photo_path) : null;
                return (
                  <Link key={m.id} href={`/nutrition/meal/${m.id}`}>
                    <Card className="flex items-center gap-3">
                      {img ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={img}
                          alt=""
                          className="size-16 shrink-0 rounded-xl object-cover"
                        />
                      ) : null}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-brand">
                          {m.description || MEAL_LABELS[m.meal_type]}
                        </p>
                        <p className="text-[11px] text-muted">
                          {MEAL_LABELS[m.meal_type]} · {localTime(m.eaten_at, tz)}
                        </p>
                        <p className="text-xs">
                          {m.ai_estimated
                            ? approxKcal(m.final_calories)
                            : `${m.final_calories} kcal`}{" "}
                          · {grams(Number(m.final_protein_g))} protein
                        </p>
                      </div>
                    </Card>
                  </Link>
                );
              })
            )}
          </section>
        );
      })}

      <div className="flex flex-wrap gap-4 text-xs font-bold text-brand">
        <Link href="/accountability/diet" className="underline underline-offset-4">
          Meal plan
        </Link>
        <Link href="/nutrition/history" className="underline underline-offset-4">
          History
        </Link>
        <Link href="/nutrition/setup" className="underline underline-offset-4">
          Change my targets
        </Link>
      </div>
      <p className="text-center text-[11px] text-muted">
        Estimates only, for building habits. Not medical advice.
      </p>
    </>
  );
}
