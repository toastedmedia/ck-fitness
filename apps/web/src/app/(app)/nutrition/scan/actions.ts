"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  isMealType,
  localTime,
  localToUtc,
  mealDay,
  normalizeBarcode,
  portionMacros,
  productLabel,
  type Portion,
} from "@ck/core";
import { track } from "@/lib/events";
import { lookupProduct } from "@/lib/food-products";
import { nutritionGate } from "@/lib/nutrition";

/**
 * "Log this" from a scanned product: adds one meal with one food item to today's log.
 * Calories and macros are worked out here from the product facts, never taken from the browser.
 * Never calls the AI.
 */
export async function logFood(formData: FormData): Promise<void> {
  const { supabase, user, tz, today, allowed } = await nutritionGate();
  if (!allowed) redirect("/nutrition");
  const barcode = normalizeBarcode(formData.get("barcode"));
  if (!barcode) redirect("/nutrition/scan?error=code");
  const back = (e: string) => redirect(`/nutrition/scan?code=${barcode}&error=${e}`);

  const mealType = String(formData.get("meal_type") ?? "");
  if (!isMealType(mealType)) back("type");
  const mode = String(formData.get("mode") ?? "");
  const amount = Number(String(formData.get("amount") ?? "").trim());
  const portion: Portion = mode === "grams" ? { grams: amount } : { servings: amount };

  const found = await lookupProduct(barcode!);
  if (found.status !== "found") back("product");
  const product = found.status === "found" ? found.product : null;
  const macros = product ? portionMacros(product, portion) : null;
  if (!product || !macros) back("portion");

  const now = new Date();
  const at = localToUtc(today, localTime(now, tz), tz) ?? now;
  const name = productLabel(product!);
  const { data: meal, error } = await supabase
    .from("meal_logs")
    .insert({
      user_id: user.id,
      meal_date: mealDay(at, tz),
      eaten_at: at.toISOString(),
      meal_type: mealType,
      description: name.slice(0, 500),
      ai_estimated: false,
      final_calories: macros!.calories,
      final_protein_g: macros!.protein,
      final_carbs_g: macros!.carbs,
      final_fat_g: macros!.fat,
      share_with_coach: true,
    })
    .select("id,meal_date")
    .single();
  if (error || !meal) back("save");
  const { error: itemError } = await supabase.from("meal_items").insert({
    meal_log_id: meal!.id,
    user_id: user.id,
    name,
    quantity: "servings" in portion ? portion.servings : null,
    grams:
      "grams" in portion
        ? portion.grams
        : product!.servingG
          ? Math.round(product!.servingG * portion.servings * 10) / 10
          : null,
    serving_description: macros!.serving.slice(0, 160),
    final_calories: macros!.calories,
    final_protein_g: macros!.protein,
    final_carbs_g: macros!.carbs,
    final_fat_g: macros!.fat,
    confidence: "high",
    sort_order: 0,
  });
  if (itemError) {
    await supabase.from("meal_logs").delete().eq("id", meal!.id);
    back("save");
  }
  await track(user.id, "food_scan_logged", { mode });
  revalidatePath("/nutrition");
  redirect(`/nutrition?date=${meal!.meal_date}`);
}

/** Clears the member's Recent scans list. */
export async function clearRecentScans(): Promise<void> {
  const { supabase, user, allowed } = await nutritionGate();
  if (!allowed) redirect("/nutrition");
  await supabase.from("food_scans").delete().eq("user_id", user.id);
  revalidatePath("/nutrition/scan");
  redirect("/nutrition/scan");
}
