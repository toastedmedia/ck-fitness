import { describe, expect, it } from "vitest";
import {
  betterSwaps,
  cacheFresh,
  ckFoodScore,
  foodProductFromRow,
  foodProductToRow,
  foodScoreLabel,
  mainCategory,
  normalizeBarcode,
  parseOffProduct,
  portionMacros,
  portionOptions,
  productLabel,
  type FoodProduct,
  type FoodNutrients,
} from "./foodscan";

const blank: FoodNutrients = {
  kcal: null,
  protein: null,
  carbs: null,
  fat: null,
  sugar: null,
  fibre: null,
  sodiumMg: null,
};

const product = (
  over: Omit<Partial<FoodProduct>, "per100" | "perServing"> & {
    per100?: Partial<FoodNutrients>;
    perServing?: Partial<FoodNutrients>;
  },
): FoodProduct =>
  ({
    barcode: "0000000000017",
    name: "Test food",
    brand: null,
    imageUrl: null,
    quantity: null,
    servingSize: null,
    servingG: null,
    nutriscore: null,
    nova: null,
    additives: [],
    categories: [],
    ...over,
    per100: { ...blank, ...over.per100 },
    perServing: { ...blank, ...over.perServing },
  }) as FoodProduct;

const greekYogurt = product({
  barcode: "0068200010304",
  name: "Plain Greek yogurt 0%",
  brand: "Oikos",
  categories: ["en:dairies", "en:yogurts", "en:greek-yogurts"],
  per100: {
    kcal: 59,
    protein: 10.3,
    carbs: 3.6,
    fat: 0.4,
    sugar: 3.2,
    fibre: 0,
    sodiumMg: 36,
  },
  nutriscore: "a",
  nova: 1,
  servingG: 175,
});

const cola = product({
  barcode: "0067000004114",
  name: "Cola",
  categories: ["en:beverages", "en:carbonated-drinks", "en:sodas", "en:colas"],
  per100: { kcal: 42, protein: 0, carbs: 10.6, fat: 0, sugar: 10.6, sodiumMg: 4 },
  nutriscore: "e",
  nova: 4,
});

const BANNED = /danger|toxic|harm|hazard|bad for you|poison|avoid|unhealthy|junk/i;

describe("normalizeBarcode", () => {
  it("keeps 8 to 14 digits and drops spaces and dashes", () => {
    expect(normalizeBarcode("3017624010701")).toBe("3017624010701");
    expect(normalizeBarcode(" 0 68200-010304 ")).toBe("068200010304");
    expect(normalizeBarcode("12345678")).toBe("12345678");
  });
  it("rejects anything else", () => {
    for (const bad of [
      "",
      "1234567",
      "123456789012345",
      "abc12345678",
      null,
      "12.345678",
    ])
      expect(normalizeBarcode(bad)).toBeNull();
  });
});

describe("parseOffProduct", () => {
  const nutella = {
    status: 1,
    code: "3017624010701",
    product: {
      product_name: "Nutella",
      brands: "Ferrero, Nutella",
      image_front_url:
        "https://images.openfoodfacts.org/images/products/301/762/401/0701/front_en.100.400.jpg",
      quantity: "400.0 g",
      serving_size: "15 g",
      serving_quantity: 15,
      nutriments: {
        "energy-kcal_100g": 539,
        proteins_100g: 6.3,
        carbohydrates_100g: 57.5,
        fat_100g: 30.9,
        sugars_100g: 56.3,
        sodium_100g: 0.043,
        "energy-kcal_serving": 80.9,
        proteins_serving: 0.94,
      },
      nutriscore_grade: "e",
      nova_group: 4,
      additives_tags: ["en:e322", "en:e322i"],
      categories_tags: ["en:breakfasts", "en:spreads", "en:hazelnut-spreads"],
    },
  };
  it("reads a real-shaped Open Food Facts v2 response", () => {
    const p = parseOffProduct(nutella, "3017624010701")!;
    expect(p.name).toBe("Nutella");
    expect(p.brand).toBe("Ferrero");
    expect(p.imageUrl).toContain("images.openfoodfacts.org");
    expect(p.per100.kcal).toBe(539);
    expect(p.per100.sodiumMg).toBe(43);
    expect(p.per100.fibre).toBeNull();
    expect(p.perServing.kcal).toBe(80.9);
    expect(p.perServing.protein).toBe(0.9);
    expect(p.servingG).toBe(15);
    expect(p.nutriscore).toBe("e");
    expect(p.nova).toBe(4);
    expect(mainCategory(p)).toBe("en:hazelnut-spreads");
    expect(
      mainCategory({ categories: ["en:spreads", "en:hazelnut-spreads", "de:Other"] }),
    ).toBe("en:hazelnut-spreads");
    expect(mainCategory({ categories: ["fr:pates"] })).toBe("fr:pates");
    expect(mainCategory({ categories: [] })).toBeNull();
  });
  it("returns null for unknown products", () => {
    expect(
      parseOffProduct({ status: 0, status_verbose: "product not found" }, "1"),
    ).toBeNull();
    expect(parseOffProduct(null, "1")).toBeNull();
    expect(parseOffProduct({ status: 1 }, "1")).toBeNull();
  });
  it("converts kJ and salt when kcal and sodium are missing", () => {
    const p = parseOffProduct(
      {
        status: 1,
        product: { nutriments: { "energy-kj_100g": 418.4, salt_100g: 1.25 } },
      },
      "12345678",
    )!;
    expect(p.per100.kcal).toBe(100);
    expect(p.per100.sodiumMg).toBe(500);
    expect(p.name).toBe("Unnamed product");
  });
  it("drops images from other sites and nonsense numbers", () => {
    const p = parseOffProduct(
      {
        status: 1,
        product: {
          image_front_url: "https://evil.example.com/x.jpg",
          image_url: "http://images.openfoodfacts.org/x.jpg",
          nutriments: { "energy-kcal_100g": -5, proteins_100g: "abc" },
          nova_group: 9,
          nutriscore_grade: "z",
        },
      },
      "12345678",
    )!;
    expect(p.imageUrl).toBeNull();
    expect(p.per100.kcal).toBeNull();
    expect(p.per100.protein).toBeNull();
    expect(p.nova).toBeNull();
    expect(p.nutriscore).toBeNull();
  });
  it("survives a round trip through the database row", () => {
    const p = parseOffProduct(nutella, "3017624010701")!;
    const row = foodProductToRow(p);
    // Postgres numeric columns come back as strings.
    const back = foodProductFromRow({
      ...row,
      kcal_100g: "539.0",
      sodium_mg_100g: "43.0",
    });
    expect(back).toEqual(p);
    expect(foodProductFromRow({ ...row, found: false })).toBeNull();
  });
});

describe("ckFoodScore", () => {
  it("rates a high-protein, minimally processed yogurt Great", () => {
    const s = ckFoodScore(greekYogurt)!;
    expect(s.score).toBeGreaterThanOrEqual(75);
    expect(s.label).toBe("Great");
    expect(s.reasons[0]).toMatch(/High in protein/);
  });
  it("rates a sugary soda Poor, kindly", () => {
    const s = ckFoodScore(cola)!;
    expect(s.score).toBeLessThan(35);
    expect(s.label).toBe("Poor");
    expect(s.reasons.join(" ")).toMatch(/sugar/i);
    expect(s.reasons.join(" ")).toMatch(/per 100 mL/);
  });
  it("gives 1 to 3 reasons and never uses alarming words or rates additives", () => {
    const loaded = { ...cola, additives: ["en:e150d", "en:e338", "en:e951"] };
    for (const p of [greekYogurt, cola, loaded]) {
      const s = ckFoodScore(p)!;
      expect(s.reasons.length).toBeGreaterThanOrEqual(1);
      expect(s.reasons.length).toBeLessThanOrEqual(3);
      for (const r of s.reasons) expect(r).not.toMatch(BANNED);
      expect(s.reasons.join(" ")).not.toMatch(/additive|E\d{3}/i);
    }
    expect(ckFoodScore(loaded)!.score).toBe(ckFoodScore(cola)!.score);
  });
  it("only says low in salt or sugar when it really is low", () => {
    const beans = product({
      per100: { kcal: 128, protein: 5.6, sugar: 10.4, fibre: 4.8, sodiumMg: 296 },
    });
    const text = ckFoodScore(beans)!.reasons.join(" ");
    expect(text).not.toMatch(/Low in salt|Low in sugar/);
    expect(ckFoodScore(greekYogurt)!.reasons.join(" ")).not.toMatch(/Low in salt/); // 36 mg, but ranked lower
    const plain = product({ per100: { kcal: 100, protein: 5, sugar: 2, sodiumMg: 50 } });
    expect(ckFoodScore(plain)!.reasons.join(" ")).toMatch(/Low in sugar|Low in salt/);
  });
  it("needs calories and at least two facts", () => {
    expect(ckFoodScore(product({ per100: { protein: 10 } }))).toBeNull();
    expect(ckFoodScore(product({ per100: { kcal: 200 } }))).toBeNull();
    const s = ckFoodScore(product({ per100: { kcal: 200, protein: 20 }, nova: 3 }))!;
    expect(s.partial).toBe(true);
  });
  it("leaves protein out for near-zero-calorie drinks like water", () => {
    const water = product({
      categories: ["en:beverages", "en:waters"],
      per100: { kcal: 0, protein: 0, sugar: 0, sodiumMg: 2 },
      nova: 1,
      nutriscore: "a",
    });
    const s = ckFoodScore(water)!;
    expect(s.score).toBe(100);
    expect(s.partial).toBe(false);
  });
  it("gives a neutral reason when nothing stands out", () => {
    const s = ckFoodScore(
      product({
        per100: { kcal: 200, protein: 11, sugar: 15 },
        nova: 3,
        nutriscore: "c",
      }),
    )!;
    expect(s.reasons).toHaveLength(1);
    expect(s.reasons[0]).toMatch(/portion/);
  });
  it("labels by score bands", () => {
    expect(foodScoreLabel(100)).toBe("Great");
    expect(foodScoreLabel(75)).toBe("Great");
    expect(foodScoreLabel(74)).toBe("Good");
    expect(foodScoreLabel(55)).toBe("Good");
    expect(foodScoreLabel(54)).toBe("OK");
    expect(foodScoreLabel(35)).toBe("OK");
    expect(foodScoreLabel(34)).toBe("Poor");
  });
  it("scores more protein higher, all else equal", () => {
    const base = { per100: { kcal: 200, sugar: 5, sodiumMg: 100 }, nova: 3 as const };
    const low = ckFoodScore(
      product({ ...base, per100: { ...base.per100, protein: 2 } }),
    )!;
    const high = ckFoodScore(
      product({ ...base, per100: { ...base.per100, protein: 20 } }),
    )!;
    expect(high.score).toBeGreaterThan(low.score);
  });
});

describe("portions", () => {
  it("uses per-serving facts when the pack gives them", () => {
    const p = product({
      per100: { kcal: 539, protein: 6.3, carbs: 57.5, fat: 30.9 },
      perServing: { kcal: 80.9, protein: 0.9, carbs: 8.6, fat: 4.6 },
      servingG: 15,
    });
    expect(portionMacros(p, { servings: 2 })).toEqual({
      calories: 162,
      protein: 1.8,
      carbs: 17.2,
      fat: 9.2,
      serving: "2 servings (30 g)",
    });
    expect(portionMacros(p, { servings: 0.5 })!.serving).toBe("½ serving (7.5 g)");
  });
  it("works out a serving from the serving weight when only per-100 g facts exist", () => {
    expect(portionMacros(greekYogurt, { servings: 1 })).toEqual({
      calories: 103,
      protein: 18,
      carbs: 6.3,
      fat: 0.7,
      serving: "1 serving (175 g)",
    });
  });
  it("measures drinks in mL", () => {
    const juice = product({
      categories: ["en:beverages", "en:juices"],
      per100: { kcal: 45, protein: 0.5 },
      servingG: 250,
    });
    expect(portionMacros(juice, { servings: 1 })!.serving).toBe("1 serving (250 mL)");
    expect(portionMacros(juice, { grams: 330 })!.serving).toBe("330 mL");
  });
  it("logs by grams", () => {
    expect(portionMacros(greekYogurt, { grams: 200 })).toMatchObject({
      calories: 118,
      protein: 20.6,
      serving: "200 g",
    });
  });
  it("refuses portions it cannot work out", () => {
    const noServing = product({ per100: { kcal: 100 } });
    expect(portionOptions(noServing)).toEqual({ servings: false, grams: true });
    expect(portionMacros(noServing, { servings: 1 })).toBeNull();
    expect(portionMacros(greekYogurt, { grams: 0 })).toBeNull();
    expect(portionMacros(greekYogurt, { grams: 5000 })).toBeNull();
    expect(portionMacros(greekYogurt, { servings: 20 })).toBeNull();
    expect(portionMacros(product({}), { grams: 100 })).toBeNull();
  });
  it("names the product with its brand once", () => {
    expect(productLabel({ name: "Greek yogurt", brand: "Oikos" })).toBe(
      "Oikos Greek yogurt",
    );
    expect(productLabel({ name: "Oikos Pro", brand: "Oikos" })).toBe("Oikos Pro");
    expect(productLabel({ name: "Dal", brand: null })).toBe("Dal");
  });
});

describe("betterSwaps", () => {
  const yogurts = ["en:dairies", "en:yogurts", "en:flavoured-yogurts"];
  const sweet = product({
    barcode: "1000000000001",
    name: "Strawberry yogurt",
    categories: yogurts,
    per100: { kcal: 100, protein: 3, sugar: 14, sodiumMg: 50, fibre: 0 },
    nova: 4,
    nutriscore: "c",
  });
  const better = (code: string, name: string, protein: number) =>
    product({
      barcode: code,
      name,
      categories: yogurts,
      per100: { kcal: 80, protein, sugar: 6, sodiumMg: 50, fibre: 0 },
      nova: 3,
      nutriscore: "b",
    });
  it("lists higher-scoring products from the same category, best first", () => {
    const list = betterSwaps(sweet, [
      better("1000000000002", "Skyr strawberry", 9),
      better("1000000000003", "Light strawberry", 5),
      sweet,
      { ...better("1000000000004", "Other aisle", 12), categories: ["en:desserts"] },
    ]);
    expect(list.map((x) => x.product.name)).toEqual([
      "Skyr strawberry",
      "Light strawberry",
    ]);
    expect(list[0].score.score).toBeGreaterThan(list[1].score.score);
  });
  it("stays empty with fewer than two swaps", () => {
    expect(betterSwaps(sweet, [better("1000000000002", "Skyr strawberry", 9)])).toEqual(
      [],
    );
    expect(betterSwaps(sweet, [])).toEqual([]);
  });
  it("never suggests something worse or the same product twice", () => {
    const list = betterSwaps(sweet, [
      better("1000000000002", "Skyr strawberry", 9),
      better("1000000000005", "Skyr strawberry", 9),
      { ...sweet, barcode: "1000000000006", name: "Another sweet one" },
    ]);
    expect(list).toEqual([]);
  });
});

describe("cacheFresh", () => {
  const now = new Date("2026-11-10T12:00:00Z");
  it("trusts found products for 30 days and misses for 2", () => {
    expect(cacheFresh("2026-10-20T12:00:00Z", true, now)).toBe(true);
    expect(cacheFresh("2026-10-01T12:00:00Z", true, now)).toBe(false);
    expect(cacheFresh("2026-11-09T12:00:00Z", false, now)).toBe(true);
    expect(cacheFresh("2026-11-07T12:00:00Z", false, now)).toBe(false);
    expect(cacheFresh("nonsense", true, now)).toBe(false);
  });
});
