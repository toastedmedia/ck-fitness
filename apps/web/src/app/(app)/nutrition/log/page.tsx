import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  distinctRecent,
  hasAiConsent,
  localTime,
  localToUtc,
  mealTypeForHour,
  validMealDate,
} from "@ck/core";
import { Flash } from "@/components/app/ui";
import { LockedNutrition } from "@/components/nutrition/Bits";
import { ScanFlow } from "@/components/nutrition/ScanFlow";
import { nutritionGate } from "@/lib/nutrition";
import { allowanceFor, scansLeft, scansUsedSince } from "@/lib/nutrition-limits";
import { aiConfigured } from "@/lib/nutrition-ai";

// A careful estimate can take most of a minute, with one retry.
export const maxDuration = 120;
export const metadata: Metadata = { title: "Log meal" };

const ERRORS: Record<string, string> = {
  type: "Choose a meal type.",
  date: "Choose a valid date.",
  items: "Add at least one food with a name.",
  save: "We could not save that meal. Please try again.",
};

export default async function LogMealPage({
  searchParams,
}: {
  searchParams: Promise<{
    date?: string;
    error?: string;
    mode?: string;
    manual?: string;
  }>;
}) {
  const sp = await searchParams;
  const { supabase, tz, today, allowed, native, user } = await nutritionGate();
  if (!allowed) return <LockedNutrition native={native} />;
  const { data: np } = await supabase
    .from("nutrition_profiles")
    .select("ai_consent_at")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!np) redirect("/nutrition/setup");
  const { data: past } = await supabase
    .from("meal_logs")
    .select(
      "id,eaten_at,meal_items(name,grams,serving_description,final_calories,final_protein_g,final_carbs_g,final_fat_g,confidence,sort_order)",
    )
    .eq("user_id", user.id)
    .order("eaten_at", { ascending: false })
    .limit(40);
  const recent = distinctRecent(
    (past ?? []).map((m) => ({
      id: m.id as string,
      items: (
        (m.meal_items ?? []) as {
          name: string;
          grams: number | null;
          serving_description: string | null;
          final_calories: number;
          final_protein_g: number;
          final_carbs_g: number;
          final_fat_g: number;
          confidence: string | null;
          sort_order: number;
        }[]
      )
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((i) => ({
          name: i.name,
          serving: i.serving_description ?? "",
          grams: i.grams ? String(Number(i.grams)) : "",
          calories: String(i.final_calories),
          protein: String(Number(i.final_protein_g)),
          carbs: String(Number(i.final_carbs_g)),
          fat: String(Number(i.final_fat_g)),
          confidence: i.confidence,
        })),
    })),
  ).map((m) => ({
    id: m.id,
    items: m.items,
    label: `${m.items.map((i) => i.name).join(", ")} · ${m.items.reduce((n, i) => n + Number(i.calories), 0)} kcal`,
  }));
  const allowance = await allowanceFor(supabase, user.id);
  const used = await scansUsedSince(
    supabase,
    user.id,
    (localToUtc(today, "00:00", tz) ?? new Date(Date.now() - 86_400_000)).toISOString(),
  );
  const now = new Date();
  const date = sp.date && validMealDate(sp.date, today) ? sp.date : today;
  const time = localTime(now, tz);
  return (
    <>
      <h1 className="sr-only">
        {sp.mode === "label" ? "Snap a nutrition label" : "Log meal"}
      </h1>
      {sp.error ? <Flash tone="error">{ERRORS[sp.error] ?? ERRORS.save}</Flash> : null}
      <ScanFlow
        userId={user.id}
        aiAvailable={aiConfigured()}
        aiConsent={hasAiConsent(np.ai_consent_at)}
        scans={{ left: scansLeft(allowance, used), limit: allowance.limit }}
        recent={recent}
        mode={sp.mode === "label" ? "label" : "meal"}
        startManual={sp.manual === "1"}
        base={{
          mealType: mealTypeForHour(Number(time.slice(0, 2))),
          date,
          time,
          description: "",
        }}
      />
    </>
  );
}
