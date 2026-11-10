/* eslint-disable @next/next/no-img-element */
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  FOOD_LOOKUPS_PER_DAY,
  OFF_ATTRIBUTION,
  betterSwaps,
  ckFoodScore,
  grams,
  localTime,
  localToUtc,
  mealTypeForHour,
  normalizeBarcode,
  productLabel,
  type FoodProduct,
} from "@ck/core";
import { Cap, Card, Flash } from "@/components/app/ui";
import { BarcodeScanner } from "@/components/nutrition/BarcodeScanner";
import { LockedNutrition } from "@/components/nutrition/Bits";
import { LogFood, ScoreDial } from "@/components/nutrition/FoodScan";
import { track } from "@/lib/events";
import {
  cachedProducts,
  lookupProduct,
  sameCategoryProducts,
  type LookupResult,
} from "@/lib/food-products";
import { nutritionGate, type NutritionCtx } from "@/lib/nutrition";
import { clearRecentScans } from "./actions";

export const metadata: Metadata = { title: "Food scan" };

const ERRORS: Record<string, string> = {
  code: "That does not look like a barcode. It is the 8 to 14 digits under the stripes.",
  type: "Choose a meal.",
  product: "We could not load that product again. Please try once more.",
  portion: "Choose how much you had.",
  save: "We could not save that. Please try again.",
};

const linkBtn =
  "inline-flex min-h-11 items-center justify-center rounded-button px-4 text-xs font-bold";

/** Today's scans so far (for the daily lookup limit) and the latest one (to avoid duplicates on refresh). */
async function scansToday(ctx: NutritionCtx) {
  const since =
    localToUtc(ctx.today, "00:00", ctx.tz) ?? new Date(Date.now() - 86_400_000);
  const [{ count, error }, { data: last }] = await Promise.all([
    ctx.supabase
      .from("food_scans")
      .select("*", { count: "exact", head: true })
      .eq("user_id", ctx.user.id)
      .gte("created_at", since.toISOString()),
    ctx.supabase
      .from("food_scans")
      .select("barcode,created_at")
      .eq("user_id", ctx.user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  // No table yet (migration 0030 not run): no history, no limit beyond the server's own rate limit.
  return { count: error ? 0 : (count ?? 0), last: error ? null : last };
}

async function recordScan(
  ctx: NutritionCtx,
  barcode: string,
  found: boolean,
  last: { barcode: unknown; created_at: unknown } | null,
) {
  const recent =
    last?.barcode === barcode &&
    Date.now() - new Date(last.created_at as string).getTime() < 10 * 60_000;
  if (recent) return;
  await ctx.supabase.from("food_scans").insert({ user_id: ctx.user.id, barcode, found });
}

export default async function FoodScanPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await nutritionGate();
  if (!ctx.allowed) return <LockedNutrition native={ctx.native} />;
  const { data: np } = await ctx.supabase
    .from("nutrition_profiles")
    .select("user_id")
    .eq("user_id", ctx.user.id)
    .maybeSingle();
  if (!np) redirect("/nutrition/setup");

  const error = sp.error ? (ERRORS[sp.error] ?? ERRORS.save) : null;
  const code = sp.code ? normalizeBarcode(sp.code) : null;
  if (!code)
    return (
      <>
        <h1 className="sr-only">Food scan</h1>
        {error || sp.code ? <Flash tone="error">{error ?? ERRORS.code}</Flash> : null}
        <StartScreen ctx={ctx} />
      </>
    );

  const { count, last } = await scansToday(ctx);
  const result = await lookupProduct(code, {
    allowNetwork: count < FOOD_LOOKUPS_PER_DAY,
  });
  if (result.status === "found" || result.status === "not_found")
    await recordScan(ctx, code, result.status === "found", last);
  await track(ctx.user.id, "food_scan_lookup", { status: result.status });
  const mealType = mealTypeForHour(Number(localTime(new Date(), ctx.tz).slice(0, 2)));

  return (
    <>
      <h1 className="sr-only">Food scan result</h1>
      {error ? <Flash tone="error">{error}</Flash> : null}
      {result.status === "found" ? (
        <ProductResult product={result.product} mealType={mealType} />
      ) : (
        <Problem result={result} code={code} />
      )}
      <Link
        href="/nutrition/scan"
        className={`${linkBtn} border-2 border-line text-brand`}
      >
        Scan another
      </Link>
      <Attribution code={result.status === "found" ? code : null} />
    </>
  );
}

async function StartScreen({ ctx }: { ctx: NutritionCtx }) {
  const { data: rows, error } = await ctx.supabase
    .from("food_scans")
    .select("barcode,found,created_at")
    .eq("user_id", ctx.user.id)
    .order("created_at", { ascending: false })
    .limit(40);
  const codes: { barcode: string; found: boolean }[] = [];
  for (const r of error ? [] : (rows ?? [])) {
    if (codes.some((c) => c.barcode === r.barcode)) continue;
    codes.push({ barcode: r.barcode as string, found: Boolean(r.found) });
    if (codes.length >= 8) break;
  }
  const products = await cachedProducts(codes.map((c) => c.barcode));
  return (
    <>
      <BarcodeScanner />
      <Card>
        <Cap>Type the barcode</Cap>
        <form action="/nutrition/scan" method="get" className="mt-2 flex gap-2">
          <label className="sr-only" htmlFor="barcode">
            Barcode number
          </label>
          <input
            id="barcode"
            name="code"
            inputMode="numeric"
            autoComplete="off"
            maxLength={20}
            placeholder="e.g. 0068200010304"
            className="min-h-11 min-w-0 flex-1 rounded-2xl border-2 border-line bg-surface px-3 text-sm"
          />
          <button className={`${linkBtn} bg-brand text-on-brand`}>Look up</button>
        </form>
        <p className="mt-2 text-[11px] text-muted">
          The numbers printed under the barcode stripes.
        </p>
      </Card>
      {codes.length ? (
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <Cap>Recent scans</Cap>
            <form action={clearRecentScans}>
              <button className="min-h-11 text-[11px] font-bold text-muted underline underline-offset-4">
                Clear
              </button>
            </form>
          </div>
          {codes.map((c) => {
            const p = products.get(c.barcode);
            const s = p ? ckFoodScore(p) : null;
            return (
              <Link key={c.barcode} href={`/nutrition/scan?code=${c.barcode}`}>
                <Card className="flex items-center gap-3">
                  {s ? <ScoreDial score={s.score} label={s.label} size="sm" /> : null}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-brand">
                      {p ? productLabel(p) : c.found ? "Product" : "Not found"}
                    </p>
                    <p className="text-[11px] text-muted">
                      {s ? `CK Score ${s.score}, ${s.label}` : c.barcode}
                    </p>
                  </div>
                </Card>
              </Link>
            );
          })}
        </section>
      ) : null}
      <p className="text-center text-[11px] text-muted">
        CK Food Scan works for packaged foods. For home-cooked meals, use{" "}
        <Link href="/nutrition/log" className="font-bold text-brand underline">
          Log meal
        </Link>
        .
      </p>
    </>
  );
}

async function ProductResult({
  product,
  mealType,
}: {
  product: FoodProduct;
  mealType: string;
}) {
  const score = ckFoodScore(product);
  const perServing =
    product.perServing.kcal !== null
      ? product.perServing
      : product.servingG && product.per100.kcal !== null
        ? {
            kcal: Math.round((product.per100.kcal * product.servingG) / 100),
            protein: ((product.per100.protein ?? 0) * product.servingG) / 100,
          }
        : null;
  const shown = perServing ?? product.per100;
  const per = perServing
    ? `per serving${product.servingSize ? ` (${product.servingSize})` : ""}`
    : product.categories.includes("en:beverages")
      ? "per 100 mL"
      : "per 100 g";
  const swaps = score ? betterSwaps(product, await sameCategoryProducts(product)) : [];
  const noFacts = product.per100.kcal === null && product.perServing.kcal === null;

  return (
    <>
      <Card>
        <div className="flex gap-3">
          {product.imageUrl ? (
            <img
              src={product.imageUrl}
              alt={`Package of ${product.name}`}
              className="size-24 shrink-0 rounded-xl bg-page object-contain"
            />
          ) : null}
          <div className="min-w-0 flex-1">
            {product.brand ? <Cap>{product.brand}</Cap> : null}
            <h2 className="text-[15px] font-bold text-brand">{product.name}</h2>
            {product.quantity ? (
              <p className="text-[11px] text-muted">{product.quantity}</p>
            ) : null}
          </div>
        </div>
        {score ? (
          <div className="mt-4 flex items-center gap-4">
            <ScoreDial score={score.score} label={score.label} />
            <div>
              <Cap>CK Score</Cap>
              {shown.kcal !== null ? (
                <p className="mt-1 text-lg font-extrabold text-brand">
                  {Math.round(shown.kcal)} kcal
                </p>
              ) : null}
              {shown.protein !== null ? (
                <p className="text-sm font-bold text-brand">
                  {grams(shown.protein)} protein
                </p>
              ) : null}
              <p className="text-[11px] text-muted">{per}</p>
            </div>
          </div>
        ) : null}
        {score ? (
          <ul className="mt-3 flex list-disc flex-col gap-1 pl-5 text-xs">
            {score.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-xs">
            {noFacts
              ? "This product does not have nutrition facts in the database yet."
              : "There are not enough nutrition facts for a CK Score yet."}
          </p>
        )}
        <p className="mt-3 text-[11px] text-muted">
          The CK Score shows how well a food fits a protein-first goal: protein for its
          calories, fibre, sugar, salt, processing and Nutri-Score.
          {score?.partial
            ? " Some facts are missing, so it is based on fewer things."
            : ""}{" "}
          It is a guide for everyday choices, not medical advice.
        </p>
      </Card>

      {noFacts ? <NotFoundOptions /> : <LogFood product={product} mealType={mealType} />}

      {swaps.length >= 2 ? (
        <section className="flex flex-col gap-2">
          <Cap>Better swaps</Cap>
          <p className="text-xs">
            Similar products in our food list with a higher CK Score.
          </p>
          {swaps.map((s) => (
            <Link
              key={s.product.barcode}
              href={`/nutrition/scan?code=${s.product.barcode}`}
            >
              <Card className="flex items-center gap-3">
                <ScoreDial score={s.score.score} label={s.score.label} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-brand">
                    {productLabel(s.product)}
                  </p>
                  <p className="text-[11px] text-muted">
                    CK Score {s.score.score}, {s.score.label}
                  </p>
                </div>
              </Card>
            </Link>
          ))}
        </section>
      ) : null}
    </>
  );
}

function NotFoundOptions() {
  return (
    <div className="flex flex-col gap-2">
      <Link
        href="/nutrition/log?mode=label"
        className={`${linkBtn} bg-brand text-on-brand`}
      >
        Snap the nutrition label instead
      </Link>
      <Link
        href="/nutrition/log?manual=1"
        className={`${linkBtn} border-2 border-line text-brand`}
      >
        Add it manually
      </Link>
    </div>
  );
}

function Problem({
  result,
  code,
}: {
  result: Exclude<LookupResult, { status: "found" }>;
  code: string;
}) {
  const text = {
    not_found: {
      title: "We could not find this product",
      body: `Barcode ${code} is not in the food database yet. You can snap the Nutrition Facts label instead, or add it by hand.`,
    },
    invalid: { title: "That barcode did not read", body: ERRORS.code },
    limit: {
      title: "That is a lot of scans today",
      body: "New products can be looked up again tomorrow. Products you have scanned before still work, and you can snap the label any time.",
    },
    unavailable: {
      title: "The food database is not answering",
      body: "Please try again in a minute. You can also snap the Nutrition Facts label instead.",
    },
  }[result.status];
  return (
    <>
      <Card>
        <h2 className="text-[15px] font-bold text-brand">{text.title}</h2>
        <p className="mt-1 text-xs">{text.body}</p>
      </Card>
      <NotFoundOptions />
    </>
  );
}

function Attribution({ code }: { code: string | null }) {
  return (
    <p className="text-center text-[11px] text-muted">
      {OFF_ATTRIBUTION}{" "}
      <a
        href={
          code
            ? `https://world.openfoodfacts.org/product/${code}`
            : "https://world.openfoodfacts.org"
        }
        target="_blank"
        rel="noopener noreferrer"
        className="font-bold text-brand underline"
      >
        {code ? "See or improve this product on Open Food Facts" : "openfoodfacts.org"}
      </a>
      . Product photos are shared by contributors under CC BY-SA.
    </p>
  );
}
