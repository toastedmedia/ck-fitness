import { describe, expect, it } from "vitest";
import {
  DEFAULT_PUSH_SETTINGS,
  fillPush,
  mergePushSettings,
  pushRuleDue,
  reaskDue,
  pushRuleLink,
} from "./push-plan";

describe("automatic pushes", () => {
  it("falls back to safe defaults and checks every value", () => {
    const s = mergePushSettings({
      maxPerDay: 99,
      reaskDays: "2",
      rules: {
        morning: { hour: 30, title: " ", days: [9, 1, 1, 0], link: "https://evil.com" },
        midday: { on: false, hour: 13, link: "/progress" },
      },
    });
    expect(s.maxPerDay).toBe(3);
    expect(s.reaskDays).toBe(2);
    expect(s.rules.morning.hour).toBe(7);
    expect(s.rules.morning.title).toBe(DEFAULT_PUSH_SETTINGS.rules.morning.title);
    expect(s.rules.morning.days).toEqual([0, 1]);
    expect(s.rules.morning.link).toBe("{{next_link}}");
    expect(s.rules.midday).toMatchObject({ on: false, hour: 13, link: "/progress" });
    expect(mergePushSettings(null)).toEqual(DEFAULT_PUSH_SETTINGS);
  });
  it("sends in the chosen hour window on the chosen days only", () => {
    const r = { ...DEFAULT_PUSH_SETTINGS.rules.weekly_wrap }; // Sunday 18:00
    expect(pushRuleDue(r, 18, 6)).toBe(true);
    expect(pushRuleDue(r, 20, 6)).toBe(true);
    expect(pushRuleDue(r, 21, 6)).toBe(false);
    expect(pushRuleDue(r, 17, 6)).toBe(false);
    expect(pushRuleDue(r, 18, 5)).toBe(false);
    expect(pushRuleDue({ ...r, on: false }, 18, 6)).toBe(false);
  });
  it("fills names and tidies missing ones", () => {
    expect(fillPush("Good morning, {{first_name}}", { first_name: "Simran" })).toBe(
      "Good morning, Simran",
    );
    expect(fillPush("Good morning, {{first_name}}!", {})).toBe("Good morning!");
    expect(
      fillPush("{{next_lesson}} in {{training}}", {
        next_lesson: "Day 3",
        training: "Winter Challenge",
      }),
    ).toBe("Day 3 in Winter Challenge");
  });
  it("only allows links inside the app", () => {
    expect(pushRuleLink("/home")).toBe("/home");
    expect(pushRuleLink("//x.com")).toBeNull();
    expect(pushRuleLink("https://x.com")).toBeNull();
  });
  it("re-asks every few days, up to a limit", () => {
    const s = { reaskDays: 3, reaskMax: 2 };
    const day = 86_400_000;
    expect(reaskDue(null, 0, 10 * day, s)).toBe(true);
    expect(reaskDue(8 * day, 1, 10 * day, s)).toBe(false);
    expect(reaskDue(7 * day, 1, 10 * day, s)).toBe(true);
    expect(reaskDue(1, 2, 10 * day, s)).toBe(false);
    expect(reaskDue(1, 50, 10 * day, { reaskDays: 3, reaskMax: 0 })).toBe(true);
  });
});
