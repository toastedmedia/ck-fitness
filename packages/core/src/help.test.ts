import { describe, expect, it } from "vitest";
import { HELP_TOPICS, helpGuideText, searchHelp } from "./help";

describe("help guide", () => {
  it("has unique slugs and only in-app links", () => {
    const slugs = HELP_TOPICS.map((t) => t.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const t of HELP_TOPICS) {
      expect(t.steps.length).toBeGreaterThan(0);
      if (t.href) expect(t.href.startsWith("/") && !t.href.startsWith("//")).toBe(true);
    }
  });
  it("finds topics by the words people use", () => {
    expect(searchHelp("forgot password")[0].slug).toBe("sign-in");
    expect(searchHelp("change my days")[0].slug).toBe("my-plan");
    expect(searchHelp("")).toHaveLength(HELP_TOPICS.length);
  });
  it("gives Coach the steps with help links", () => {
    const text = helpGuideText();
    expect(text).toContain("/help#bmi");
    expect(text).toContain("1. Tap Trainings in the bottom bar.");
  });
});
