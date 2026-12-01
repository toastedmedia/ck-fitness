/**
 * CK Food Scan: packaged-food barcode lookups (Open Food Facts) and the CK Score.
 * The CK Score looks at how well a product fits a protein-first goal. It never judges brands,
 * never calls a food dangerous and never rates additives.
 */

const round1 = (n: number) => Math.round(n * 10) / 10;

/* ---------------------------------------------------------------- barcode */

/** Digits only, 8 to 14 long (EAN-8, UPC-A, EAN-13, GTIN-14). Spaces and dashes are ignored. */
export function normalizeBarcode(raw: unknown): string | null {
  const s = String(raw ?? "").replace(/[\s-]/g, "");
  return /^\d{8,14}$/.test(s) ? s : null;
}

/* ---------------------------------------------------------------- product */

export interface FoodNutrients {
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  sugar: number | null;
  fibre: number | null;
  /** Milligrams. */
  sodiumMg: number | null;
}

export type NutriGrade = "a" | "b" | "c" | "d" | "e";

export interface FoodProduct {
  barcode: string;
  name: string;
  brand: string | null;
  imageUrl: string | null;
  quantity: string | null;
  servingSize: string | null;
  servingG: number | null;
  per100: FoodNutrients;
  perServing: FoodNutrients;
  nutriscore: NutriGrade | null;
  nova: 1 | 2 | 3 | 4 | null;
  /** Stored for reference only. Never scored or shown as a warning. */
  additives: string[];
  /** Open Food Facts category tags, general first, most specific last. */
  categories: string[];
}

export const OFF_FIELDS = [
  "code",
  "product_name",
  "product_name_en",
  "generic_name",
  "brands",
  "image_front_url",
  "image_url",
  "quantity",
  "serving_size",
  "serving_quantity",
  "nutriments",
  "nutriscore_grade",
  "nova_group",
  "additives_tags",
  "categories_tags",
].join(",");

export const OFF_ATTRIBUTION =
  "Product facts from Open Food Facts, a free database made by volunteers, under the Open Database License (ODbL).";

const exact = (v: unknown, max = 100000): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
};
const num = (v: unknown, max = 100000): number | null => {
  const n = exact(v, max);
  return n === null ? null : round1(n);
};

const text = (v: unknown, max: number): string | null => {
  const s = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
  return s ? s.slice(0, max) : null;
};

/** Only Open Food Facts image links over https are kept (never an arbitrary address). */
function safeImage(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim() : "";
  try {
    const u = new URL(s);
    if (u.protocol !== "https:") return null;
    if (!/(^|\.)openfoodfacts\.(org|net)$/.test(u.hostname)) return null;
    return s.slice(0, 500);
  } catch {
    return null;
  }
}

function nutrients(
  n: Record<string, unknown>,
  suffix: "_100g" | "_serving",
): FoodNutrients {
  let kcal = num(n[`energy-kcal${suffix}`], 10000);
  if (kcal === null) {
    const kj = num(n[`energy-kj${suffix}`], 40000) ?? num(n[`energy${suffix}`], 40000);
    kcal = kj === null ? null : round1(kj / 4.184);
  }
  // Open Food Facts stores sodium and salt in grams. Salt is about 2.5 x sodium.
  // Not rounded first: 0.043 g of sodium is 43 mg, not 0.
  const sodiumG = exact(n[`sodium${suffix}`], 100);
  const saltG = exact(n[`salt${suffix}`], 100);
  const sodiumMg =
    sodiumG !== null
      ? round1(sodiumG * 1000)
      : saltG !== null
        ? round1((saltG / 2.5) * 1000)
        : null;
  return {
    kcal,
    protein: num(n[`proteins${suffix}`], 1000),
    carbs: num(n[`carbohydrates${suffix}`], 1000),
    fat: num(n[`fat${suffix}`], 1000),
    sugar: num(n[`sugars${suffix}`], 1000),
    fibre: num(n[`fiber${suffix}`], 1000),
    sodiumMg,
  };
}

/**
 * Reads an Open Food Facts API v2 product response. Returns null when the product is unknown
 * (status 0 or no product object). Values are bounded and never trusted blindly.
 */
export function parseOffProduct(raw: unknown, barcode: string): FoodProduct | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as { status?: unknown; product?: unknown };
  if (o.status === 0 || o.status === "0") return null;
  if (!o.product || typeof o.product !== "object") return null;
  const p = o.product as Record<string, unknown>;
  const n =
    p.nutriments && typeof p.nutriments === "object"
      ? (p.nutriments as Record<string, unknown>)
      : {};
  const grade = String(p.nutriscore_grade ?? "").toLowerCase();
  const nova = Number(p.nova_group);
  const tags = (v: unknown, max: number) =>
    Array.isArray(v)
      ? v
          .filter((t): t is string => typeof t === "string" && t.length <= 120)
          .slice(0, max)
      : [];
  const brand = text(p.brands, 200);
  return {
    barcode,
    name:
      text(p.product_name_en, 200) ??
      text(p.product_name, 200) ??
      text(p.generic_name, 200) ??
      "Unnamed product",
    // "Brand A, Brand B" -> the first one is the one on the pack.
    brand: brand ? brand.split(",")[0].trim() : null,
    imageUrl: safeImage(p.image_front_url) ?? safeImage(p.image_url),
    quantity: text(p.quantity, 80),
    servingSize: text(p.serving_size, 80),
    servingG: num(p.serving_quantity, 5000) || null,
    per100: nutrients(n, "_100g"),
    perServing: nutrients(n, "_serving"),
    nutriscore: (["a", "b", "c", "d", "e"] as const).find((g) => g === grade) ?? null,
    nova: nova === 1 || nova === 2 || nova === 3 || nova === 4 ? nova : null,
    additives: tags(p.additives_tags, 60),
    categories: tags(p.categories_tags, 40),
  };
}

/* ------------------------------------------------------- database row shape */

export interface FoodProductRow {
  barcode: string;
  found: boolean;
  name: string | null;
  brand: string | null;
  image_url: string | null;
  quantity: string | null;
  serving_size: string | null;
  serving_g: number | string | null;
  kcal_100g: number | string | null;
  protein_100g: number | string | null;
  carbs_100g: number | string | null;
  fat_100g: number | string | null;
  sugar_100g: number | string | null;
  fibre_100g: number | string | null;
  sodium_mg_100g: number | string | null;
  kcal_serving: number | string | null;
  protein_serving: number | string | null;
  carbs_serving: number | string | null;
  fat_serving: number | string | null;
  sugar_serving: number | string | null;
  fibre_serving: number | string | null;
  sodium_mg_serving: number | string | null;
  nutriscore_grade: string | null;
  nova_group: number | null;
  additives: string[] | null;
  categories: string[] | null;
  fetched_at?: string;
}

export function foodProductToRow(p: FoodProduct): Omit<FoodProductRow, "fetched_at"> {
  return {
    barcode: p.barcode,
    found: true,
    name: p.name,
    brand: p.brand,
    image_url: p.imageUrl,
    quantity: p.quantity,
    serving_size: p.servingSize,
    serving_g: p.servingG,
    kcal_100g: p.per100.kcal,
    protein_100g: p.per100.protein,
    carbs_100g: p.per100.carbs,
    fat_100g: p.per100.fat,
    sugar_100g: p.per100.sugar,
    fibre_100g: p.per100.fibre,
    sodium_mg_100g: p.per100.sodiumMg,
    kcal_serving: p.perServing.kcal,
    protein_serving: p.perServing.protein,
    carbs_serving: p.perServing.carbs,
    fat_serving: p.perServing.fat,
    sugar_serving: p.perServing.sugar,
    fibre_serving: p.perServing.fibre,
    sodium_mg_serving: p.perServing.sodiumMg,
    nutriscore_grade: p.nutriscore,
    nova_group: p.nova,
    additives: p.additives,
    categories: p.categories,
  };
}

/** A cached row back into a product (numeric columns arrive as strings from Postgres). */
export function foodProductFromRow(r: FoodProductRow): FoodProduct | null {
  if (!r.found) return null;
  const n = (v: number | string | null) => (v === null ? null : num(v));
  const grade = (r.nutriscore_grade ?? "") as NutriGrade;
  const nova = r.nova_group;
  return {
    barcode: r.barcode,
    name: r.name ?? "Unnamed product",
    brand: r.brand,
    imageUrl: r.image_url,
    quantity: r.quantity,
    servingSize: r.serving_size,
    servingG: n(r.serving_g),
    per100: {
      kcal: n(r.kcal_100g),
      protein: n(r.protein_100g),
      carbs: n(r.carbs_100g),
      fat: n(r.fat_100g),
      sugar: n(r.sugar_100g),
      fibre: n(r.fibre_100g),
      sodiumMg: n(r.sodium_mg_100g),
    },
    perServing: {
      kcal: n(r.kcal_serving),
      protein: n(r.protein_serving),
      carbs: n(r.carbs_serving),
      fat: n(r.fat_serving),
      sugar: n(r.sugar_serving),
      fibre: n(r.fibre_serving),
      sodiumMg: n(r.sodium_mg_serving),
    },
    nutriscore: ["a", "b", "c", "d", "e"].includes(grade) ? grade : null,
    nova: nova === 1 || nova === 2 || nova === 3 || nova === 4 ? nova : null,
    additives: r.additives ?? [],
    categories: r.categories ?? [],
  };
}

/** How long a cached lookup is trusted before asking Open Food Facts again. */
export const FOOD_CACHE_DAYS = { found: 30, notFound: 2 } as const;

export function cacheFresh(
  fetchedAt: string | Date,
  found: boolean,
  now: Date = new Date(),
): boolean {
  const t = new Date(fetchedAt).getTime();
  if (!Number.isFinite(t)) return false;
  const days = found ? FOOD_CACHE_DAYS.found : FOOD_CACHE_DAYS.notFound;
  return now.getTime() - t < days * 86_400_000;
}

/** Open Food Facts lookups one member may trigger per day (cached products do not count). */
export const FOOD_LOOKUPS_PER_DAY = 60;

/* ---------------------------------------------------------------- CK Score */

export type FoodScoreLabel = "Great" | "Good" | "OK" | "Poor";

export interface FoodScore {
  /** 0 to 100. */
  score: number;
  label: FoodScoreLabel;
  /** One to three short, supportive reasons. */
  reasons: string[];
  /** True when some facts were missing, so the score is based on fewer things. */
  partial: boolean;
}

/** Points per part of the score (they add up to 100). Protein first, by design. */
export const FOOD_SCORE_WEIGHTS = {
  protein: 30,
  fibre: 15,
  sugar: 15,
  sodium: 10,
  processing: 15,
  nutriscore: 15,
} as const;

type Part = keyof typeof FOOD_SCORE_WEIGHTS;

/** 1 at `good`, 0 at `bad`, straight line in between (works in either direction). */
function lin(x: number, good: number, bad: number): number {
  const f = (x - bad) / (good - bad);
  return Math.min(1, Math.max(0, f));
}

const NOVA_POINTS: Record<1 | 2 | 3 | 4, number> = { 1: 1, 2: 0.8, 3: 0.6, 4: 0.2 };
const NUTRI_POINTS: Record<NutriGrade, number> = {
  a: 1,
  b: 0.8,
  c: 0.55,
  d: 0.3,
  e: 0.1,
};

export const isBeverage = (p: Pick<FoodProduct, "categories">) =>
  p.categories.includes("en:beverages");

export function foodScoreLabel(score: number): FoodScoreLabel {
  if (score >= 75) return "Great";
  if (score >= 55) return "Good";
  if (score >= 35) return "OK";
  return "Poor";
}

/**
 * The CK Score: how well a product fits a protein-first goal, out of 100.
 * Uses protein per 100 kcal, fibre, sugar, sodium, processing (NOVA group) and the Nutri-Score grade.
 * Missing facts are left out and the rest is scaled up. Returns null when there is too little to go on
 * (no calories, or fewer than two parts known).
 */
export function ckFoodScore(p: FoodProduct): FoodScore | null {
  const n = p.per100;
  if (n.kcal === null) return null;
  const drink = isBeverage(p);
  const parts: Partial<Record<Part, number>> = {};
  const density = n.kcal >= 10 && n.protein !== null ? (n.protein / n.kcal) * 100 : null;
  // Almost no calories (water, black coffee): protein density means nothing, so it is left out.
  if (density !== null) parts.protein = lin(density, 10, 1);
  if (n.fibre !== null && !drink) parts.fibre = lin(n.fibre, 6, 0);
  if (n.sugar !== null) parts.sugar = drink ? lin(n.sugar, 1, 8) : lin(n.sugar, 5, 25);
  if (n.sodiumMg !== null) parts.sodium = lin(n.sodiumMg, 120, 900);
  if (p.nova !== null) parts.processing = NOVA_POINTS[p.nova];
  if (p.nutriscore !== null) parts.nutriscore = NUTRI_POINTS[p.nutriscore];

  const known = Object.keys(parts) as Part[];
  if (known.length < 2) return null;
  const max = known.reduce((s, k) => s + FOOD_SCORE_WEIGHTS[k], 0);
  const got = known.reduce((s, k) => s + FOOD_SCORE_WEIGHTS[k] * parts[k]!, 0);
  const score = Math.round((got / max) * 100);

  const unit = drink ? "100 mL" : "100 g";
  const say: Record<Part, { good: string; low: string }> = {
    protein: {
      good: `High in protein for its calories (${round1(density ?? 0)} g per 100 kcal).`,
      low: "Low in protein. Pair it with a protein food like yogurt, eggs, dal or paneer.",
    },
    fibre: {
      good: `Has fibre (${n.fibre} g per ${unit}), which helps you feel full.`,
      low: "Low in fibre. Vegetables, fruit or whole grains on the side help you feel full.",
    },
    sugar: {
      good: "Low in sugar.",
      low: `Higher in sugar (${n.sugar} g per ${unit}). A smaller portion helps it fit your day.`,
    },
    sodium: {
      good: "Low in salt.",
      low: `Higher in salt (${Math.round(n.sodiumMg ?? 0)} mg sodium per ${unit}). Fresh foods help balance your day.`,
    },
    processing: {
      good: "Minimally processed.",
      low: "Ultra-processed (NOVA group 4). Fine now and then; whole foods help most days.",
    },
    nutriscore: {
      good: `Nutri-Score ${(p.nutriscore ?? "").toUpperCase()}: a balanced choice overall.`,
      low: `Nutri-Score ${(p.nutriscore ?? "").toUpperCase()}. Enjoy it in a smaller portion.`,
    },
  };
  const candidates = known
    .map((k) => {
      const v = parts[k]!;
      // "Low in sugar/salt" only when it really is low (full points: at most 5 g sugar, or 1 g in
      // a drink, and 120 mg sodium per 100 g), never just "less than most".
      const strict = k === "sugar" || k === "sodium";
      const tone = (strict ? v >= 1 : v >= 0.75) ? "good" : v <= 0.35 ? "low" : null;
      return tone
        ? {
            k,
            tone,
            text: say[k][tone],
            impact: FOOD_SCORE_WEIGHTS[k] * Math.abs(v - 0.5),
          }
        : null;
    })
    .filter((c): c is NonNullable<typeof c> => c !== null)
    // Processing only counts as "good" for NOVA 1, and as "low" for NOVA 4.
    .filter(
      (c) => c.k !== "processing" || (c.tone === "good" ? p.nova === 1 : p.nova === 4),
    )
    .sort((a, b) => b.impact - a.impact)
    .slice(0, 3)
    .sort((a, b) => (a.tone === b.tone ? 0 : a.tone === "good" ? -1 : 1));
  const reasons = candidates.length
    ? candidates.map((c) => c.text)
    : [
        "A middle-of-the-road choice. The portion you choose makes the biggest difference.",
      ];
  return {
    score,
    label: foodScoreLabel(score),
    reasons,
    // Fibre is not scored for drinks, and protein is not scored for near-zero-calorie products.
    partial:
      known.length <
      Object.keys(FOOD_SCORE_WEIGHTS).length - (drink ? 1 : 0) - (n.kcal < 10 ? 1 : 0),
  };
}

/* ---------------------------------------------------------------- portions */

export type Portion = { servings: number } | { grams: number };

export interface PortionResult {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  /** Plain words for the meal log, e.g. "1 serving (30 g)" or "150 g". */
  serving: string;
}

/** What a product offers to log by: servings (when the pack says what one is), grams (when per-100 g facts exist). */
export function portionOptions(p: FoodProduct): { servings: boolean; grams: boolean } {
  return {
    servings:
      p.perServing.kcal !== null || (p.servingG !== null && p.per100.kcal !== null),
    grams: p.per100.kcal !== null,
  };
}

/** Drinks are measured in mL, everything else in grams. */
export const portionUnit = (p: Pick<FoodProduct, "categories">) =>
  isBeverage(p) ? "mL" : "g";

const servingWord = (n: number) => {
  const s = n === 0.5 ? "½" : n === 1.5 ? "1½" : String(n);
  return `${s} serving${n === 1 || n === 0.5 ? "" : "s"}`;
};

/**
 * Calories and macros for a portion. Always computed on the server from the product facts,
 * never from numbers sent by the browser. Returns null when the portion cannot be worked out.
 */
export function portionMacros(p: FoodProduct, portion: Portion): PortionResult | null {
  const make = (src: FoodNutrients, factor: number, serving: string): PortionResult => ({
    calories: Math.round((src.kcal ?? 0) * factor),
    protein: round1((src.protein ?? 0) * factor),
    carbs: round1((src.carbs ?? 0) * factor),
    fat: round1((src.fat ?? 0) * factor),
    serving,
  });
  if ("grams" in portion) {
    const g = Number(portion.grams);
    if (!Number.isFinite(g) || g < 1 || g > 2000 || p.per100.kcal === null) return null;
    return make(p.per100, g / 100, `${round1(g)} ${portionUnit(p)}`);
  }
  const s = Number(portion.servings);
  if (!Number.isFinite(s) || s < 0.25 || s > 10) return null;
  const size = p.servingG ? ` (${round1(p.servingG * s)} ${portionUnit(p)})` : "";
  if (p.perServing.kcal !== null)
    return make(p.perServing, s, `${servingWord(s)}${size}`);
  if (p.servingG && p.per100.kcal !== null)
    return make(p.per100, (p.servingG * s) / 100, `${servingWord(s)}${size}`);
  return null;
}

/** "Brand Name" for the meal log, kept within the 120-character item name limit. */
export const productLabel = (p: Pick<FoodProduct, "name" | "brand">) =>
  (p.brand && !p.name.toLowerCase().includes(p.brand.toLowerCase())
    ? `${p.brand} ${p.name}`
    : p.name
  ).slice(0, 120);

/* ---------------------------------------------------------------- swaps */

/**
 * The most specific Open Food Facts category: the last English tag (the last tag overall can be a
 * one-off local tag like "de:Other" that no other product shares).
 */
export function mainCategory(p: Pick<FoodProduct, "categories">): string | null {
  const en = p.categories.filter((c) => c.startsWith("en:"));
  const list = en.length ? en : p.categories;
  return list.length ? list[list.length - 1] : null;
}

/**
 * Better swaps: other cached products in the same (most specific) category with a clearly higher
 * CK Score. Returns an empty list when there are fewer than `min`, so the section stays hidden.
 */
export function betterSwaps(
  product: FoodProduct,
  candidates: FoodProduct[],
  opts: { min?: number; max?: number; minGain?: number } = {},
): { product: FoodProduct; score: FoodScore }[] {
  const { min = 2, max = 4, minGain = 5 } = opts;
  const base = ckFoodScore(product);
  const cat = mainCategory(product);
  if (!base || !cat) return [];
  const seen = new Set<string>([productLabel(product).toLowerCase()]);
  const out: { product: FoodProduct; score: FoodScore }[] = [];
  for (const c of candidates) {
    if (c.barcode === product.barcode || !c.categories.includes(cat)) continue;
    const s = ckFoodScore(c);
    if (!s || s.score < base.score + minGain) continue;
    out.push({ product: c, score: s });
  }
  out.sort((a, b) => b.score.score - a.score.score);
  const unique = out.filter((x) => {
    const key = productLabel(x.product).toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return unique.length >= min ? unique.slice(0, max) : [];
}
