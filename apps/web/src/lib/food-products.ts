import "server-only";
import {
  OFF_FIELDS,
  cacheFresh,
  foodProductFromRow,
  foodProductToRow,
  mainCategory,
  normalizeBarcode,
  parseOffProduct,
  type FoodProduct,
  type FoodProductRow,
} from "@ck/core";
import { createAdminSupabase } from "@/lib/supabase/admin";

/**
 * CK Food Scan lookups. Product facts come from Open Food Facts (free, ODbL) and are cached in
 * `food_products` (migration 0030, server only). If that table is missing, everything still works
 * without the cache.
 */
export const OFF_USER_AGENT = "ChardikalaFitness/1.0 (support@chardikalafitness.com)";
const OFF_BASE = "https://world.openfoodfacts.org/api/v2/product/";

export type LookupResult =
  | { status: "found"; product: FoodProduct; cached: boolean }
  | { status: "not_found"; barcode: string }
  | { status: "invalid" }
  | { status: "limit" }
  | { status: "unavailable" };

// Open Food Facts asks for at most 100 product reads a minute. Stay well under that per server instance.
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 50;
let calls: number[] = [];
function takeSlot(now = Date.now()): boolean {
  calls = calls.filter((t) => now - t < WINDOW_MS);
  if (calls.length >= MAX_PER_WINDOW) return false;
  calls.push(now);
  return true;
}

function admin() {
  try {
    return createAdminSupabase();
  } catch {
    return null;
  }
}

async function readCache(barcode: string): Promise<FoodProductRow | null> {
  const db = admin();
  if (!db) return null;
  const { data, error } = await db
    .from("food_products")
    .select("*")
    .eq("barcode", barcode)
    .maybeSingle();
  // A missing table (migration 0030 not applied yet) is just "no cache".
  if (error) return null;
  return (data as FoodProductRow | null) ?? null;
}

async function writeCache(row: Partial<FoodProductRow> & { barcode: string }) {
  const db = admin();
  if (!db) return;
  const { error } = await db
    .from("food_products")
    .upsert({ ...row, fetched_at: new Date().toISOString() }, { onConflict: "barcode" });
  if (error && !/food_products/.test(error.message))
    console.error("food cache write failed", error.code);
}

type OffAnswer =
  { kind: "found"; product: FoodProduct } | { kind: "missing" } | { kind: "error" };

async function askOpenFoodFacts(barcode: string): Promise<OffAnswer> {
  if (!takeSlot()) return { kind: "error" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await fetch(`${OFF_BASE}${barcode}?fields=${OFF_FIELDS}`, {
      signal: controller.signal,
      headers: { "user-agent": OFF_USER_AGENT, accept: "application/json" },
      cache: "no-store",
    });
    if (res.status === 404) return { kind: "missing" };
    if (!res.ok) {
      console.error("open food facts request failed", res.status);
      return { kind: "error" };
    }
    const product = parseOffProduct(await res.json(), barcode);
    return product ? { kind: "found", product } : { kind: "missing" };
  } catch (e) {
    console.error("open food facts error", (e as Error).name);
    return { kind: "error" };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Finds a product by barcode: fresh cache first, then Open Food Facts (when `allowNetwork`).
 * If Open Food Facts is down, an older cached copy is still used.
 */
export async function lookupProduct(
  raw: string,
  { allowNetwork = true }: { allowNetwork?: boolean } = {},
): Promise<LookupResult> {
  const barcode = normalizeBarcode(raw);
  if (!barcode) return { status: "invalid" };
  const cached = await readCache(barcode);
  if (cached && cacheFresh(cached.fetched_at ?? "", cached.found)) {
    const product = foodProductFromRow(cached);
    return product
      ? { status: "found", product, cached: true }
      : { status: "not_found", barcode };
  }
  const stale = cached ? foodProductFromRow(cached) : null;
  if (!allowNetwork)
    return stale
      ? { status: "found", product: stale, cached: true }
      : { status: "limit" };
  const answer = await askOpenFoodFacts(barcode);
  if (answer.kind === "found") {
    await writeCache(foodProductToRow(answer.product));
    return { status: "found", product: answer.product, cached: false };
  }
  if (answer.kind === "missing") {
    await writeCache({ barcode, found: false });
    return { status: "not_found", barcode };
  }
  return stale
    ? { status: "found", product: stale, cached: true }
    : { status: "unavailable" };
}

/** Cached products by barcode (for the Recent scans list). Empty when the cache table is missing. */
export async function cachedProducts(
  barcodes: string[],
): Promise<Map<string, FoodProduct>> {
  const out = new Map<string, FoodProduct>();
  const db = admin();
  if (!db || barcodes.length === 0) return out;
  const { data, error } = await db
    .from("food_products")
    .select("*")
    .in("barcode", barcodes.slice(0, 50));
  if (error) return out;
  for (const row of (data ?? []) as FoodProductRow[]) {
    const p = foodProductFromRow(row);
    if (p) out.set(p.barcode, p);
  }
  return out;
}

/** Other cached products in the same (most specific) Open Food Facts category, for Better swaps. */
export async function sameCategoryProducts(product: FoodProduct): Promise<FoodProduct[]> {
  const cat = mainCategory(product);
  const db = admin();
  if (!cat || !db) return [];
  const { data, error } = await db
    .from("food_products")
    .select("*")
    .eq("found", true)
    .contains("categories", [cat])
    .neq("barcode", product.barcode)
    .limit(60);
  if (error) return [];
  return ((data ?? []) as FoodProductRow[])
    .map(foodProductFromRow)
    .filter((p): p is FoodProduct => p !== null);
}
