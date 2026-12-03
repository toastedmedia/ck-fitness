import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import * as z from "zod/v4";
import { extractJson, parseAiMeal, type AiMeal } from "@ck/core";

/** The two models the owners compare in Admin -> Calorie test. */
export const AI_MODELS = ["claude-opus-5-5", "claude-sonnet-5-5"] as const;
export const AI_EFFORTS = ["low", "medium", "high"] as const;
export type AiEffort = (typeof AI_EFFORTS)[number];

/** Settings, not constants: change them in Vercel without a code change. */
/** Sonnet 5.5 for members (owner decision 2026-12-01); Opus 5.5 stays in the owners' Calorie test. */
export const aiModel = () => process.env.ANTHROPIC_NUTRITION_MODEL || AI_MODELS[1];
export const aiEffort = (): AiEffort => {
  const e = process.env.ANTHROPIC_NUTRITION_EFFORT as AiEffort;
  return AI_EFFORTS.includes(e) ? e : "high";
};
export const aiConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);

const SYSTEM = `You estimate the nutrition of a meal for a fitness coaching app, from a photo and/or the member's description. Members track calories, protein, carbohydrate and fat with your numbers, after checking and correcting them, so give the most accurate estimate the evidence supports.

How to work:
- List each food as its own item. Fold tiny garnishes into the dish they belong to.
- First estimate each item's cooked weight in grams from the size cues in the photo (a dinner plate is usually about 26 cm across and a side bowl 12 to 15 cm; use cutlery, hands, cups and packaging too). Then work out calories and macros for that weight from standard food composition values. Calories should agree with the macros (about 4 kcal per gram of protein or carbohydrate, 9 per gram of fat).
- Include the cooking oil, butter, ghee, cream, sugar and sauces the dish normally contains, even when you cannot see them, and mention important hidden ones in "notes".
- You know home-cooked and restaurant food from around the world, including South Asian meals (roti, chapati, paratha, dal, rajma, chole, paneer dishes, sabji, biryani, pulao, poha, idli, dosa, kadhi, dahi, lassi, chai, butter chicken, chicken curry, mixed home thalis). Estimate what is actually on the plate, not a fixed number per dish name.
- The member's description or correction is more reliable than the photo. When they give weights, counts, ingredients or amounts, use them.
- "serving_description": the amount in plain words, for example "2 medium rotis" or "1 small bowl".
- "confidence": low, medium or high for each item.
- Give one best estimate, never a range. If you are unsure, say why in "notes" (at most three short plain-English notes).
- No medical claims or diagnoses, no mention of eating disorders or medical conditions, and no diet or calorie advice.
- If there is no food in the photo and no description of food, return an empty "items" list and explain in "notes".`;

/** Variant for a photo of a packaged food's Nutrition Facts table (CK Food Scan, product not found). */
const LABEL_SYSTEM = `You read Nutrition Facts labels for a fitness coaching app. The photo shows the nutrition table on a food package (Canadian/US "Nutrition Facts" or a per-100 g table).

How to work:
- Read the numbers printed on the label. Do not guess from the type of food.
- Return one item for one serving as stated on the label. If the label only shows per 100 g or 100 mL, use 100 g (or 100 mL) as the serving.
- "name": the product name if it is visible on the package or given by the member, otherwise "Packaged food".
- "grams": the weight of that serving in grams (or mL). Use 0 if the label does not say.
- "serving_description": the serving as printed, in plain words (for example "3/4 cup (175 g)", "1 bar (60 g)", "100 g").
- Calories in kcal. If only kJ is printed, divide by 4.184. Protein, carbohydrate and fat in grams.
- "confidence": high if all four numbers are clearly readable, medium if one is unclear, low if most are unclear.
- If you cannot see a nutrition table, return an empty "items" list and explain in "notes" (for example "Please photograph the Nutrition Facts table").
- No medical or health claims about the product.`;

export const promptFor = (kind: "meal" | "label" = "meal") =>
  kind === "label" ? LABEL_SYSTEM : SYSTEM;

/** The shape the model must answer in. Grams comes first so the weight is estimated before the numbers. */
const Estimate = z.object({
  items: z.array(
    z.object({
      name: z.string(),
      grams: z.number(),
      serving_description: z.string(),
      estimated_calories: z.number(),
      estimated_protein_g: z.number(),
      estimated_carbs_g: z.number(),
      estimated_fat_g: z.number(),
      confidence: z.enum(["low", "medium", "high"]),
    }),
  ),
  notes: z.array(z.string()),
});

export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
}

/** US dollars per million tokens (input, output), list prices on 2026-12-01. */
export const PRICES: Record<string, [number, number]> = {
  "claude-opus-5-5": [4, 20],
  "claude-sonnet-5-5": [2, 10],
  "claude-opus-5": [5, 25],
  "claude-opus-4-8": [5, 25],
  "claude-sonnet-5": [2, 10],
};
/** What one estimate cost, or null for a model without a price here. */
export function estimateCostUsd(model: string, usage: AiUsage): number | null {
  const p = PRICES[model];
  return p ? (usage.inputTokens * p[0] + usage.outputTokens * p[1]) / 1e6 : null;
}

export type AnalyzeResult =
  | { ok: true; value: AiMeal; model: string; usage: AiUsage }
  | {
      ok: false;
      error: "unavailable" | "unreadable" | "failed";
      /** Technical reason, for the owners' test page and logs. Never shown to members. */
      detail?: string;
    };

/** Server only. The API key never reaches the browser. Nothing is saved here: the member reviews first. */
export async function analyzeMeal(input: {
  imageBase64?: string;
  description?: string;
  mealType?: string;
  /** "label": the photo is a Nutrition Facts table, read the numbers instead of estimating a meal. */
  kind?: "meal" | "label";
  /** Only the owners' test page overrides these. */
  model?: string;
  effort?: AiEffort;
}): Promise<AnalyzeResult> {
  if (!aiConfigured()) return { ok: false, error: "unavailable" };
  const model = input.model ?? aiModel();
  const context = [
    input.mealType ? `Meal type: ${input.mealType}.` : "",
    input.description ? `The member says: "${input.description.slice(0, 500)}"` : "",
  ]
    .filter(Boolean)
    .join("\n");
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (input.imageBase64)
    content.push({
      type: "image",
      source: { type: "base64", media_type: "image/jpeg", data: input.imageBase64 },
    });
  content.push({
    type: "text",
    text:
      context ||
      (input.kind === "label"
        ? "Read the Nutrition Facts label in this photo."
        : "Estimate the meal in this photo."),
  });

  try {
    // One retry, and a timeout that keeps both attempts inside the page's time limit.
    const client = new Anthropic({ maxRetries: 1, timeout: 55_000 });
    const res = await client.beta.messages.create({
      model,
      max_tokens: 16_000,
      // If the model declines a request, the service answers it with its recommended stand-in.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: promptFor(input.kind),
      messages: [{ role: "user", content }],
      output_config: {
        effort: input.effort ?? aiEffort(),
        format: betaZodOutputFormat(Estimate),
      },
    });
    if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens") {
      console.error("claude nutrition stopped", res.stop_reason);
      return { ok: false, error: "failed", detail: `Stopped: ${res.stop_reason}` };
    }
    // After a stand-in takes over, only what follows the last hand-over counts.
    const from = res.content.map((b) => b.type).lastIndexOf("fallback") + 1;
    const text = res.content
      .slice(from)
      .map((b) => (b.type === "text" ? b.text : ""))
      .join("");
    const usage = {
      inputTokens: res.usage.input_tokens,
      outputTokens: res.usage.output_tokens,
    };
    console.log("claude nutrition", res.model, usage.inputTokens, usage.outputTokens);
    const parsed = parseAiMeal(extractJson(text));
    if (!parsed.ok) return { ok: false, error: "unreadable", detail: parsed.error };
    return { ok: true, value: parsed.value, model: res.model, usage };
  } catch (e) {
    const detail =
      e instanceof Anthropic.APIError
        ? `${e.status ?? "network"}: ${e.message}`.slice(0, 300)
        : (e as Error).name;
    console.error("claude nutrition error", detail);
    return { ok: false, error: "failed", detail };
  }
}
