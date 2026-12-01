"use server";

import type { Macros } from "@ck/core";
import { OPS, requireStaff } from "@/lib/admin";
import {
  AI_EFFORTS,
  AI_MODELS,
  aiEffort,
  analyzeMeal,
  estimateCostUsd,
  type AiEffort,
} from "@/lib/nutrition-ai";

export interface LabRun {
  model: string;
  /** The model that actually answered (differs only if a stand-in took over). */
  served: string | null;
  ok: boolean;
  problem?: string;
  seconds: number;
  costUsd: number | null;
  totals: Macros | null;
  items: { name: string; grams: number | null; calories: number }[];
  notes: string[];
}

// About 3 MB of picture, far more than a shrunk phone photo needs.
const MAX_BASE64 = 4_000_000;

/**
 * Runs one test meal through both models side by side, with the same prompt members get.
 * Owners and admins only. Nothing is stored: not the photo, not the result.
 */
export async function labEstimate(input: {
  imageBase64?: string;
  description?: string;
  effort?: string;
}): Promise<{ ok: true; runs: LabRun[] } | { ok: false; error: string }> {
  await requireStaff(OPS);
  const imageBase64 = input.imageBase64 || undefined;
  const description = String(input.description ?? "")
    .trim()
    .slice(0, 500);
  if (!imageBase64 && !description)
    return { ok: false, error: "Add a photo or a description." };
  if (imageBase64 && imageBase64.length > MAX_BASE64)
    return { ok: false, error: "That photo is too large." };
  const effort = AI_EFFORTS.includes(input.effort as AiEffort)
    ? (input.effort as AiEffort)
    : aiEffort();

  const runs = await Promise.all(
    AI_MODELS.map(async (model): Promise<LabRun> => {
      const started = Date.now();
      const r = await analyzeMeal({ imageBase64, description, model, effort });
      const seconds = Math.round((Date.now() - started) / 100) / 10;
      if (!r.ok)
        return {
          model,
          served: null,
          ok: false,
          problem:
            r.error === "unavailable"
              ? "The API key is not set on the server yet."
              : (r.detail ?? r.error),
          seconds,
          costUsd: null,
          totals: null,
          items: [],
          notes: [],
        };
      return {
        model,
        served: r.model,
        ok: true,
        seconds,
        costUsd: estimateCostUsd(r.model, r.usage),
        totals: r.value.totals,
        items: r.value.items.map((i) => ({
          name: i.name,
          grams: i.grams,
          calories: i.calories,
        })),
        notes: r.value.notes,
      };
    }),
  );
  return { ok: true, runs };
}
