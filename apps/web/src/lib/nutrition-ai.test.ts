import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const reply = (content: string) =>
  Promise.resolve(
    new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
      status: 200,
    }),
  );

describe("analyzeMeal", () => {
  beforeEach(() => {
    vi.resetModules();
    process.env.OPENAI_API_KEY = "test-key";
    delete process.env.OPENAI_NUTRITION_MODEL;
  });
  afterEach(() => vi.unstubAllGlobals());

  it("does nothing without a server key", async () => {
    delete process.env.OPENAI_API_KEY;
    const { analyzeMeal } = await import("./nutrition-ai");
    expect(await analyzeMeal({ description: "dal" })).toEqual({
      ok: false,
      error: "unavailable",
    });
  });

  it("returns validated items and uses the configured model", async () => {
    process.env.OPENAI_NUTRITION_MODEL = "my-model";
    const fetchMock = vi.fn(() =>
      reply(
        '```json\n{"items":[{"name":"Dal","estimated_calories":220,"estimated_protein_g":13,"estimated_carbs_g":30,"estimated_fat_g":6}],"notes":["Oil unknown"]}\n```',
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { analyzeMeal } = await import("./nutrition-ai");
    const r = await analyzeMeal({
      imageBase64: "AAAA",
      description: "dal",
      mealType: "lunch",
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.model).toBe("my-model");
      expect(r.value.totals.calories).toBe(220);
    }
    const body = JSON.parse(
      (fetchMock.mock.calls[0] as unknown as [string, { body: string }])[1].body,
    );
    expect(body.model).toBe("my-model");
    expect(JSON.stringify(body)).toContain("data:image/jpeg;base64,AAAA");
    expect(JSON.stringify(body)).not.toContain("test-key");
  });

  it("never returns a broken result", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => reply("sorry, I cannot help")),
    );
    const { analyzeMeal } = await import("./nutrition-ai");
    expect(await analyzeMeal({ description: "x" })).toEqual({
      ok: false,
      error: "unreadable",
    });
  });

  it("fails gently when the service is down", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response("no", { status: 500 }))),
    );
    const { analyzeMeal } = await import("./nutrition-ai");
    expect(await analyzeMeal({ description: "x" })).toEqual({
      ok: false,
      error: "failed",
    });
  });
});

describe("nutrition label variant", () => {
  beforeEach(() => {
    vi.resetModules();
    process.env.OPENAI_API_KEY = "test-key";
  });
  afterEach(() => vi.unstubAllGlobals());

  it("sends the label prompt and reads one serving from the table", async () => {
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(() =>
      reply(
        '{"items":[{"name":"Greek yogurt","quantity":1,"serving_description":"3/4 cup (175 g)","estimated_calories":100,"estimated_protein_g":18,"estimated_carbs_g":6,"estimated_fat_g":0,"confidence":"high"}],"notes":[]}',
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { analyzeMeal, promptFor } = await import("./nutrition-ai");
    expect(promptFor("label")).toMatch(/Nutrition Facts/);
    expect(promptFor()).not.toBe(promptFor("label"));
    const r = await analyzeMeal({ imageBase64: "AAAA", kind: "label" });
    expect(r.ok && r.value.items[0]).toMatchObject({
      protein: 18,
      serving: "3/4 cup (175 g)",
    });
    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(body.messages[0].content).toBe(promptFor("label"));
  });
});
