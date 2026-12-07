import "server-only";
import { cache } from "react";
import { flags } from "./flags";
import { createAdminSupabase } from "./supabase/admin";

/**
 * Feature switches the owners turn on and off in Admin -> Settings (since 2026-12-06). Saved in
 * app_settings under "feature_switches"; anything not saved there falls back to the default in
 * lib/flags.ts. Read once per request.
 */
export const SWITCHES = [
  {
    key: "community",
    label: "Community",
    help: "Members' feed, posts, comments and the Community tab. Posts and settings are kept while it is off.",
  },
  {
    key: "nutrition",
    label: "Calorie tracker (CK Nutrition)",
    help: "Meal photo and barcode scanning, calories, protein, carbs and fat for CK Members. Each AI scan uses Claude API credit.",
  },
  {
    key: "newDesign",
    label: "New app design",
    help: "The navy and white design for every member. Off = only owners and admins see it.",
  },
] as const;

export type SwitchKey = (typeof SWITCHES)[number]["key"];
export type Switches = Record<SwitchKey, boolean>;

export const SWITCH_DEFAULTS: Switches = {
  community: flags.community,
  nutrition: flags.nutrition_tracker_enabled,
  newDesign: flags.newDesign,
};

/** Saved values over the code defaults; only true/false values for known switches are used. */
export function mergeSwitches(saved: unknown): Switches {
  const out = { ...SWITCH_DEFAULTS };
  if (saved && typeof saved === "object")
    for (const { key } of SWITCHES) {
      const v = (saved as Record<string, unknown>)[key];
      if (typeof v === "boolean") out[key] = v;
    }
  return out;
}

export const getSwitches = cache(async (): Promise<Switches> => {
  try {
    const { data } = await createAdminSupabase()
      .from("app_settings")
      .select("value")
      .eq("key", "feature_switches")
      .maybeSingle();
    return mergeSwitches(data?.value);
  } catch {
    return { ...SWITCH_DEFAULTS };
  }
});
