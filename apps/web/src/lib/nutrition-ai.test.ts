import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Call = [string | URL, RequestInit];
const message = (text: string, extra: Record<string, unknown> = {}) =>
  new Response(
    JSON.stringify({
      id: "msg_1",
      type: "message",
      role: "assistant",
      model: "claude-opus-5-5",
      content: [{ type: "text", text }],
      stop_reason: "end_turn",
      usage: { input_tokens: 2000, output_tokens: 400 },
      ...extra,
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
const stub = (make: () => Response) => {
  const mock = vi.fn<(...a: Call) => Promise<Response>>(() => Promise.resolve(make()));
  vi.stubGlobal("fetch", mock);
  return mock;
};
const sent = (mock: ReturnType<typeof stub>) =>
  JSON.parse(String(mock.mock.calls[0]![1].body));

const DAL = JSON.stringify({
  items: [
    {
      name: "Dal",
      grams: 200,
      serving_description: "1 bowl",
      estimated_calories: 220,
      estimated_protein_g: 13,
      estimated_carbs_g: 30,
      estimated_fat_g: 6,
      confidence: "medium",
    },
  ],
  notes: ["Oil unknown"],
});

describe("analyzeMeal", () => {
  beforeEach(() => {
    vi.resetModules();
    process.env.ANTHROPIC_API_KEY = "test-key";
    delete process.env.ANTHROPIC_NUTRITION_MODEL;
    delete process.env.ANTHROPIC_NUTRITION_EFFORT;
  });
  afterEach(() => vi.unstubAllGlobals());

  it("does nothing without a server key", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const { analyzeMeal } = await import("./nutrition-ai");
    expect(await analyzeMeal({ description: "dal" })).toEqual({
      ok: false,
      error: "unavailable",
    });
  });

  it("asks Claude Opus for a structured answer and returns foods with grams", async () => {
    const mock = stub(() => message(DAL));
    const { analyzeMeal } = await import("./nutrition-ai");
    const r = await analyzeMeal({
      imageBase64: "AAAA",
      description: "dal",
      mealType: "lunch",
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.model).toBe("claude-opus-5-5");
      expect(r.value.items[0]).toMatchObject({ name: "Dal", grams: 200 });
      expect(r.value.totals.calories).toBe(220);
      expect(r.usage).toEqual({ inputTokens: 2000, outputTokens: 400 });
    }
    expect(String(mock.mock.calls[0]![0])).toContain("api.anthropic.com/v1/messages");
    const body = sent(mock);
    expect(body.model).toBe("claude-opus-5-5");
    expect(body.fallbacks).toBe("default");
    expect(body.output_config.effort).toBe("high");
    expect(body.output_config.format.type).toBe("json_schema");
    expect(body.messages[0].content[0].source).toMatchObject({
      type: "base64",
      media_type: "image/jpeg",
      data: "AAAA",
    });
    expect(JSON.stringify(body)).not.toContain("test-key");
  });

  it("uses the model and effort set by the owners", async () => {
    process.env.ANTHROPIC_NUTRITION_MODEL = "claude-sonnet-5-5";
    process.env.ANTHROPIC_NUTRITION_EFFORT = "medium";
    const mock = stub(() => message(DAL, { model: "claude-sonnet-5-5" }));
    const { analyzeMeal } = await import("./nutrition-ai");
    await analyzeMeal({ description: "dal" });
    expect(sent(mock).model).toBe("claude-sonnet-5-5");
    expect(sent(mock).output_config.effort).toBe("medium");
  });

  it("never returns a broken or declined result", async () => {
    stub(() => message("sorry, I cannot help"));
    const { analyzeMeal } = await import("./nutrition-ai");
    expect(await analyzeMeal({ description: "x" })).toMatchObject({
      ok: false,
      error: "unreadable",
    });
    stub(() => message(DAL, { stop_reason: "refusal" }));
    expect(await analyzeMeal({ description: "x" })).toMatchObject({
      ok: false,
      error: "failed",
    });
  });

  it("fails gently when the service refuses the request", async () => {
    stub(
      () =>
        new Response(
          JSON.stringify({
            type: "error",
            error: {
              type: "invalid_request_error",
              message: "Your credit balance is too low",
            },
          }),
          { status: 400, headers: { "content-type": "application/json" } },
        ),
    );
    const { analyzeMeal } = await import("./nutrition-ai");
    const r = await analyzeMeal({ description: "x" });
    expect(r).toMatchObject({ ok: false, error: "failed" });
    expect(!r.ok && r.detail).toContain("credit balance");
  });
});

describe("nutrition label variant", () => {
  beforeEach(() => {
    vi.resetModules();
    process.env.ANTHROPIC_API_KEY = "test-key";
  });
  afterEach(() => vi.unstubAllGlobals());

  it("sends the label prompt and reads one serving from the table", async () => {
    const mock = stub(() =>
      message(
        '{"items":[{"name":"Greek yogurt","grams":175,"serving_description":"3/4 cup (175 g)","estimated_calories":100,"estimated_protein_g":18,"estimated_carbs_g":6,"estimated_fat_g":0,"confidence":"high"}],"notes":[]}',
      ),
    );
    const { analyzeMeal, promptFor } = await import("./nutrition-ai");
    expect(promptFor("label")).toMatch(/Nutrition Facts/);
    expect(promptFor()).not.toBe(promptFor("label"));
    const r = await analyzeMeal({ imageBase64: "AAAA", kind: "label" });
    expect(r.ok && r.value.items[0]).toMatchObject({
      protein: 18,
      grams: 175,
      serving: "3/4 cup (175 g)",
    });
    expect(sent(mock).system).toBe(promptFor("label"));
  });
});

describe("cost of one estimate", () => {
  it("uses list prices and admits when it does not know the model", async () => {
    const { estimateCostUsd } = await import("./nutrition-ai");
    const usage = { inputTokens: 2000, outputTokens: 1000 };
    expect(estimateCostUsd("claude-opus-5-5", usage)).toBeCloseTo(0.028);
    expect(estimateCostUsd("claude-sonnet-5-5", usage)).toBeCloseTo(0.014);
    expect(estimateCostUsd("some-model", usage)).toBeNull();
  });
});
