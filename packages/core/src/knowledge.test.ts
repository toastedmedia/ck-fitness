import { describe, expect, it } from "vitest";
import {
  BASE_GUIDES,
  GUIDE_ROLES,
  KB_GROUPS,
  KB_PATHS,
  correctionsBlock,
  guideForPage,
  guideSlug,
  guideVisible,
  guidesBlock,
  helpfulScore,
  mergeGuides,
  parseSteps,
  questionKey,
  readReview,
  reviewSummary,
  searchGuides,
  type Guide,
} from "./knowledge";

const at = (path: string, params: Record<string, string> = {}, guides = BASE_GUIDES) =>
  guideForPage(path, params, guides)?.slug ?? null;

describe("shipped guides", () => {
  it("are complete and well formed", () => {
    const slugs = new Set(BASE_GUIDES.map((g) => g.slug));
    expect(slugs.size).toBe(BASE_GUIDES.length);
    for (const g of BASE_GUIDES) {
      expect(g.title.length, g.slug).toBeGreaterThan(5);
      expect(g.steps.length, g.slug).toBeGreaterThanOrEqual(3);
      expect(g.steps.length, g.slug).toBeLessThanOrEqual(6);
      expect(
        KB_GROUPS.some((p) => p.key === g.place),
        g.slug,
      ).toBe(true);
      expect(
        g.who.every((r) => GUIDE_ROLES.includes(r)),
        g.slug,
      ).toBe(true);
      expect(g.href.startsWith("/admin"), g.slug).toBe(true);
    }
  });

  it("the reading paths only list guides that exist and that the role may read", () => {
    for (const p of KB_PATHS)
      for (const s of p.slugs) {
        const g = BASE_GUIDES.find((x) => x.slug === s);
        expect(g, s).toBeTruthy();
        expect(guideVisible(g!, p.roles), `${p.key} ${s}`).toBe(true);
      }
  });

  it("never put a dash of the long kind or a price in a guide", () => {
    for (const g of BASE_GUIDES)
      expect(`${g.title} ${g.steps.join(" ")} ${g.note}`, g.slug).not.toMatch(/—|\$\d/);
  });
});

describe("guideForPage", () => {
  it("opens the guide for the page and for the exact view", () => {
    expect(at("/admin")).toBe("daily-routine");
    expect(at("/admin/users")).toBe("find-member");
    expect(at("/admin/users", { view: "add" })).toBe("add-member");
    expect(at("/admin/users", { view: "import" })).toBe("import-members");
    expect(at("/admin/users/123", { tab: "programs" })).toBe("give-access");
    expect(at("/admin/calendar", { view: "block" })).toBe("block-time");
    expect(at("/admin/coach", { tab: "learning" })).toBe("approve-learning");
  });

  it("keeps the plain page's guide when other filters are in the address", () => {
    expect(at("/admin/users", { f: "quiet", s: "least" })).toBe("find-member");
  });

  it("gives nothing for a page without a guide", () => {
    expect(at("/admin/nowhere/at/all")).toBeNull();
  });

  it("has a guide for every page in the menu", () => {
    for (const p of [
      "/admin",
      "/admin/reports",
      "/admin/users",
      "/admin/leads",
      "/admin/calendar",
      "/admin/accountability",
      "/admin/support",
      "/admin/community",
      "/admin/coach",
      "/admin/programs",
      "/admin/videos",
      "/admin/meal-plans",
      "/admin/banners",
      "/admin/tags",
      "/admin/whatsapp",
      "/admin/emails",
      "/admin/notifications",
      "/admin/push-automations",
      "/admin/sms",
      "/admin/billing",
      "/admin/kpis",
      "/admin/settings",
      "/admin/assistant",
      "/admin/assistant/learning",
      "/admin/nutrition-lab",
      "/admin/android",
      "/admin/crm",
      "/admin/health",
      "/admin/audit",
    ])
      expect(at(p), p).not.toBeNull();
  });
});

describe("roles", () => {
  const g = (who: string[]) => ({ who });
  it("shows everyone's guides to all and owners everything", () => {
    expect(guideVisible(g([]), ["support"])).toBe(true);
    expect(guideVisible(g(["coach"]), ["support"])).toBe(false);
    expect(guideVisible(g(["coach"]), ["owner"])).toBe(true);
  });
});

describe("mergeGuides", () => {
  const own = (over: Partial<Guide & { hidden: boolean }>) =>
    ({
      slug: "x",
      place: "start",
      title: "X",
      who: [],
      minutes: 1,
      href: "/admin",
      at: [],
      keywords: "",
      steps: ["One"],
      note: "",
      ...over,
    }) as Guide & { hidden?: boolean };

  it("uses the owners' version, keeps its page, and adds new ones", () => {
    const all = mergeGuides([
      own({ slug: "find-member", title: "Our way to find someone" }),
      own({ slug: "print-waiver", title: "Print a waiver" }),
    ]);
    expect(all).toHaveLength(BASE_GUIDES.length + 1);
    const f = guideForPage("/admin/users", {}, all)!;
    expect(f.title).toBe("Our way to find someone");
    expect(f.edited).toBe(true);
  });

  it("leaves out hidden ones", () => {
    const all = mergeGuides([own({ slug: "find-member", hidden: true })]);
    expect(all.some((g) => g.slug === "find-member")).toBe(false);
  });
});

describe("search", () => {
  it("finds guides in the words people use, title first", () => {
    expect(searchGuides("block a holiday", BASE_GUIDES)[0]?.slug).toBe("block-time");
    expect(searchGuides("How do I import members?", BASE_GUIDES)[0]?.slug).toBe(
      "import-members",
    );
    expect(searchGuides("the of and", BASE_GUIDES)).toEqual([]);
    expect(searchGuides("zebra", BASE_GUIDES)).toEqual([]);
  });

  it("counts the same question in other words once", () => {
    expect(questionKey("How do I print a waiver?")).toBe(
      questionKey("print the waivers"),
    );
  });
});

describe("writing guides", () => {
  it("makes an address and cleans the steps", () => {
    expect(guideSlug("Can't sign in? Do this!")).toBe("cant-sign-in-do-this");
    expect(guideSlug("ਸਤ")).toBe("guide");
    expect(parseSteps("1. Open it\n\n- Press Save\n• Done")).toEqual([
      "Open it",
      "Press Save",
      "Done",
    ]);
  });

  it("gives the Assistant the steps and the address to link", () => {
    const b = guidesBlock(BASE_GUIDES.filter((g) => g.slug === "block-time"));
    expect(b).toContain("/admin/guides/block-time");
    expect(b).toContain("1. ");
    expect(guidesBlock([])).toBe("");
  });
});

describe("learning", () => {
  it("turns approved corrections into rules and skips empty ones", () => {
    expect(correctionsBlock([{ question: "Hours?", note: " " }])).toBe("");
    expect(correctionsBlock([{ question: "Hours?", note: "6 AM to 8 PM" }])).toContain(
      'Asked "Hours?": 6 AM to 8 PM',
    );
  });

  it("scores rated answers only", () => {
    expect(helpfulScore(0, 0)).toBeNull();
    expect(helpfulScore(3, 1)).toBe(75);
  });

  it("reads a stored review safely and sums it up in plain words", () => {
    expect(readReview(null)).toBeNull();
    expect(readReview({ week: 4 })).toBeNull();
    const r = readReview({ week: "2026-12-14", helpful: "3", wrong: 1, unanswered: -2 })!;
    expect([r.helpful, r.wrong, r.unanswered]).toEqual([3, 1, 0]);
    expect(
      reviewSummary({
        helpful: 3,
        wrong: 1,
        unanswered: 1,
        learned: 2,
        edits: 0,
        suggested: 0,
      }),
    ).toBe(
      "75% of the 4 rated answers were helpful. 1 question had no guide to answer from. It learned 2 new things.",
    );
  });
});
