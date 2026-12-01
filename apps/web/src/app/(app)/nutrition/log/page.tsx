import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { hasAiConsent, localTime, mealTypeForHour, validMealDate } from "@ck/core";
import { Flash } from "@/components/app/ui";
import { LockedNutrition } from "@/components/nutrition/Bits";
import { ScanFlow } from "@/components/nutrition/ScanFlow";
import { nutritionGate } from "@/lib/nutrition";
import { scansLeftToday } from "@/lib/nutrition-limits";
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
  const scans = await scansLeftToday(supabase, user.id, tz, today);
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
        scans={scans}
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
