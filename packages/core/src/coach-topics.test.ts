import { describe, expect, it } from "vitest";
import { cleanTheme, coachTopic, groupThemes, topicInfo } from "./coach-topics";

describe("coach topics", () => {
  it("keeps known topics and falls back to other", () => {
    expect(coachTopic("food")).toBe("food");
    expect(coachTopic("nonsense")).toBe("other");
    expect(topicInfo("pain").label).toBe("Pain & injuries");
    expect(topicInfo(null).key).toBe("other");
  });
  it("tidies theme labels", () => {
    expect(cleanTheme("  roti portions\nat dinner.  ")).toBe("Roti portions at dinner");
    expect(cleanTheme("")).toBe("");
  });
  it("groups the same theme, counting people and flags", () => {
    const g = groupThemes([
      {
        theme: "Roti portions at dinner",
        topic: "food",
        user_id: "a",
        created_at: "2026-12-01",
      },
      {
        theme: "roti portions at dinner",
        topic: "food",
        user_id: "b",
        feedback: -1,
        created_at: "2026-12-03",
      },
      {
        theme: "Roti portions at dinner",
        topic: "food",
        user_id: "a",
        created_at: "2026-12-02",
      },
      {
        theme: "Knee pain in lunges",
        topic: "pain",
        user_id: "c",
        safety: true,
        unsure: true,
      },
      { theme: null, topic: "food" },
    ]);
    expect(g).toHaveLength(2);
    expect(g[0]).toMatchObject({
      theme: "Roti portions at dinner",
      asked: 3,
      people: 2,
      unhelpful: 1,
      latest: "2026-12-03",
    });
    expect(g[1]).toMatchObject({ topic: "pain", safety: 1, unsure: 1 });
  });
});
