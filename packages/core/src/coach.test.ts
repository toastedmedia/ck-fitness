import { describe, expect, it } from "vitest";
import {
  bodyNumbers,
  coachAccess,
  coachBlocks,
  coachCostUsd,
  conversationTitle,
  formatCatalog,
  parseCoachSettings,
  programStatus,
  safeCoachHref,
  searchLessons,
  splitFollowUps,
  bmiInsight,
  bmiGaugePosition,
  nextCheckIn,
  starterQuestions,
  type CoachLesson,
  type CoachProgram,
} from "./coach";

const program = (o: Partial<CoachProgram> = {}): CoachProgram => ({
  id: "p1",
  slug: "core",
  title: "Core",
  short_description: "Short",
  long_description: "",
  access_level: "member",
  level: "beginner",
  duration_label: "5 days",
  published: true,
  ...o,
});
const lesson = (o: Partial<CoachLesson> = {}): CoachLesson => ({
  id: "l1",
  section_id: "s1",
  title: "Glute Bridge",
  content_type: "workout",
  summary: "",
  instructions: "",
  equipment: "",
  safety_notes: "",
  duration_minutes: 10,
  order_index: 0,
  published: true,
  ...o,
});

describe("Ask Coach settings and access", () => {
  it("defaults to staff only with a sensible daily limit", () => {
    expect(parseCoachSettings(null)).toEqual({
      audience: "staff",
      testers: [],
      dailyLimit: 30,
    });
    expect(
      parseCoachSettings({
        audience: "selected",
        testers: "A@x.com, bad, b@y.ca",
        dailyLimit: 999,
      }),
    ).toEqual({ audience: "selected", testers: ["a@x.com", "b@y.ca"], dailyLimit: 200 });
    // Settings saved before the three-way choice existed.
    expect(parseCoachSettings({ membersOn: true }).audience).toBe("members");
  });
  it("opens it for staff, chosen people, then members, step by step", () => {
    const member = { entitlement: "ck_member", staffRoles: [], email: "m@x.com" };
    const free = { entitlement: "free", staffRoles: [], email: "f@x.com" };
    const coach = { entitlement: "free", staffRoles: ["coach"] };
    const staffOnly = { audience: "staff" as const, testers: ["m@x.com"] };
    const selected = { audience: "selected" as const, testers: ["f@x.com"] };
    const all = { audience: "members" as const, testers: [] };
    expect(coachAccess(coach, staffOnly)).toBe("open");
    expect(coachAccess(member, staffOnly)).toBe("hidden");
    expect(coachAccess(free, selected)).toBe("open");
    expect(coachAccess(member, selected)).toBe("hidden");
    expect(coachAccess(member, all)).toBe("open");
    expect(coachAccess(free, all)).toBe("locked");
    expect(coachAccess({ entitlement: "free", staffRoles: ["support"] }, all)).toBe(
      "locked",
    );
  });
});

describe("body numbers", () => {
  it("works out BMI, energy and everyday ranges", () => {
    const b = bodyNumbers({ weightKg: 70, heightCm: 165, age: 35 });
    expect(b.bmi).toBe(25.7);
    expect(b.bmiLabel).toBe("Above typical range");
    expect(b.bmr).toBe(1395); // 700 + 1031.25 - 175 - 161
    expect(b.maintenance?.seated).toBe(1670);
    expect(b.proteinG).toEqual({ low: 85, high: 110 });
    expect(b.waterMl).toEqual({ low: 2100, high: 2500 });
    expect(b.missing).toEqual([]);
  });
  it("says what is missing instead of guessing", () => {
    const b = bodyNumbers({ weightKg: 70, heightCm: null, age: null });
    expect(b.bmi).toBeNull();
    expect(b.bmr).toBeNull();
    expect(b.missing).toEqual(["height", "age"]);
  });
});

describe("training catalog and search", () => {
  it("labels drafts and separate programs so the coach never offers them", () => {
    expect(programStatus(program({ published: false }))).toMatch(/DRAFT/);
    expect(programStatus(program({ members_included: false }))).toMatch(/SEPARATE/);
    expect(programStatus(program({ access_level: "free" }))).toBe("Free for everyone");
  });
  it("lists trainings, weeks and lessons in a fixed order", () => {
    const text = formatCatalog(
      [program()],
      [
        {
          id: "s1",
          program_id: "p1",
          title: "Day 1",
          section_type: "week",
          order_index: 0,
          published: true,
        },
      ],
      [lesson({ published: false })],
    );
    expect(text).toContain("## Core (slug: core)");
    expect(text).toContain("- Day 1:");
    expect(text).toContain("Glute Bridge (workout, 10 min, draft; id l1)");
  });
  it("finds lessons by title first, then by their instructions", () => {
    const hits = searchLessons(
      [
        lesson({ id: "a", title: "Bird Dog", instructions: "Keep the glutes tight" }),
        lesson({ id: "b", title: "Glute Bridge" }),
        lesson({ id: "c", title: "Cat-Cow" }),
      ],
      "glute exercises",
    );
    expect(hits.map((h) => h.lesson.id)).toEqual(["b", "a"]);
    expect(searchLessons([lesson()], "the and")).toEqual([]);
  });
});

describe("chat helpers", () => {
  it("titles a chat from the first question", () => {
    expect(conversationTitle("  how   do I start?  ")).toBe("how do I start?");
    expect(conversationTitle("x".repeat(80))).toHaveLength(58);
  });
  it("suggests questions that fit her answers", () => {
    const q = starterQuestions({
      goal: "Lose weight",
      pregnancy: "yes",
      hasTraining: true,
    });
    expect(q[0]).toBe("What should I do today?");
    expect(q).toContain("How much protein should I eat to lose fat?");
    expect(q).toContain("Which exercises are safe after having a baby?");
    expect(q).toHaveLength(4);
  });
  it("only makes in-app links clickable, never billing or outside links", () => {
    expect(safeCoachHref("/programs/core")).toBe("/programs/core");
    expect(safeCoachHref("//evil.com")).toBeNull();
    expect(safeCoachHref("https://evil.com")).toBeNull();
    expect(safeCoachHref("/membership")).toBeNull();
    expect(safeCoachHref("/admin/users")).toBeNull();
  });
  it("reads a safe subset of Markdown", () => {
    const blocks = coachBlocks(
      "## Today\nDo **3 sets**.\nSee [Day 1](/programs/core/l1) or [this](https://x.com).\n\n- one\n- two\n1. first",
    );
    expect(blocks[0]).toEqual({ type: "h", inline: [{ t: "text", v: "Today" }] });
    expect(blocks[1]).toEqual({
      type: "p",
      inline: [
        { t: "text", v: "Do " },
        { t: "b", v: "3 sets" },
        { t: "text", v: ". See " },
        { t: "link", v: "Day 1", href: "/programs/core/l1" },
        { t: "text", v: " or " },
        { t: "text", v: "this" },
        { t: "text", v: "." },
      ],
    });
    expect(blocks[2]).toMatchObject({
      type: "ul",
      items: [[{ v: "one" }], [{ v: "two" }]],
    });
    expect(blocks[3]).toMatchObject({ type: "ol" });
  });
  it("prices an answer including cached prompt reads", () => {
    expect(
      coachCostUsd([2, 10], {
        input_tokens: 1000,
        output_tokens: 500,
        cache_read_input_tokens: 20000,
      }),
    ).toBeCloseTo(0.009);
    expect(coachCostUsd(undefined, { input_tokens: 1, output_tokens: 1 })).toBeNull();
  });
});

describe("quick replies", () => {
  it("turns >> lines into buttons and hides a half-written one", () => {
    expect(
      splitFollowUps(
        'Great work, Chanveer.\n\n>> Give me a meal plan\n>> "Why protein?"',
      ),
    ).toEqual({
      body: "Great work, Chanveer.",
      replies: ["Give me a meal plan", "Why protein?"],
    });
    expect(splitFollowUps("Answer\n>").body).toBe("Answer");
    expect(splitFollowUps(">> a\n>> b\n>> c\n>> d").replies).toHaveLength(3);
  });
});

describe("coach check-ins", () => {
  const tz = "America/Vancouver";
  // Tuesday 2026-10-06, 10:00 in Vancouver (17:00 UTC, before BC stopped changing clocks).
  const after = new Date("2026-10-06T17:00:00Z");
  it("finds the next daily, weekday and weekly time in her zone", () => {
    expect(
      nextCheckIn({ repeat: "daily", time: "08:00", tz, after })?.toISOString(),
    ).toBe("2026-10-07T15:00:00.000Z");
    expect(
      nextCheckIn({ repeat: "daily", time: "18:30", tz, after })?.toISOString(),
    ).toBe("2026-10-07T01:30:00.000Z");
    // Friday 2026-10-09 18:00 -> next weekday is Monday 2026-10-12.
    expect(
      nextCheckIn({
        repeat: "weekdays",
        time: "08:00",
        tz,
        after: new Date("2026-10-10T01:30:00Z"),
      })?.toISOString(),
    ).toBe("2026-10-12T15:00:00.000Z");
    expect(
      nextCheckIn({
        repeat: "weekly",
        time: "08:00",
        tz,
        after,
        weekday: 0,
      })?.toISOString(),
    ).toBe("2026-10-12T15:00:00.000Z");
  });
  it("sends a one-off once, and refuses bad times", () => {
    expect(
      nextCheckIn({
        repeat: "once",
        time: "08:00",
        tz,
        after,
        startDay: "2026-10-08",
      })?.toISOString(),
    ).toBe("2026-10-08T15:00:00.000Z");
    expect(
      nextCheckIn({ repeat: "once", time: "08:00", tz, after, startDay: "2026-10-06" }),
    ).toBeNull();
    expect(nextCheckIn({ repeat: "daily", time: "8am", tz, after })).toBeNull();
  });
});

describe("BMI guidance", () => {
  it("explains a BMI of 31.4 and gives a realistic first goal", () => {
    const b = bmiInsight(85, 164.5)!;
    expect(b.bmi).toBe(31.4);
    expect(b.label).toBe("Obesity class 1");
    expect(b.healthyKg).toEqual({ low: 50.1, high: 67.4 });
    expect(b.toHealthyKg).toBe(17.6);
    expect(b.firstGoalKg).toBe(4.5);
    expect(b.firstGoalWeeks).toBe(9);
    expect(b.steps).toHaveLength(3);
    expect(b.southAsianNote).toBe(false);
  });
  it("handles the healthy and underweight ranges and the South Asian note", () => {
    const ok = bmiInsight(65, 165)!;
    expect(ok.band).toBe("healthy");
    expect(ok.toHealthyKg).toBe(0);
    expect(ok.firstGoalKg).toBeNull();
    expect(ok.southAsianNote).toBe(true);
    const low = bmiInsight(45, 165)!;
    expect(low.band).toBe("under");
    expect(low.toHealthyKg).toBeLessThan(0);
    expect(bmiInsight(20, 165)).toBeNull();
    expect(bmiGaugePosition(30)).toBe(0.5);
  });
});
