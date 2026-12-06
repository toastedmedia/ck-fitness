import { describe, expect, it } from "vitest";
import {
  automationDays,
  bodyToEditorBlocks,
  editorBlocksToBody,
  campaignBlocks,
  renderCampaign,
  safeCtaUrl,
  CAMPAIGN_PRESETS,
  fillTraining,
  TRAINING_WELCOME_DEFAULT,
} from "./campaigns";

const site = "https://app.chardikalafitness.com";
const base = {
  subject: "Hi {{name}}",
  preheader: "p",
  heading: "H {{name}}",
  body: "One\n\nTwo",
  ctaLabel: "Go",
  ctaUrl: "/home",
};

describe("campaignBlocks", () => {
  it("splits paragraphs and bullet lists", () => {
    expect(campaignBlocks("A\nline\n\n- x\n- y\n\nB")).toEqual([
      { type: "p", text: "A line" },
      { type: "ul", items: ["x", "y"] },
      { type: "p", text: "B" },
    ]);
  });
});

describe("safeCtaUrl", () => {
  it("allows https and in-app paths only", () => {
    expect(safeCtaUrl("/home", site)).toBe(`${site}/home`);
    expect(safeCtaUrl("https://example.com/x", site)).toBe("https://example.com/x");
    expect(safeCtaUrl("javascript:alert(1)", site)).toBeNull();
    expect(safeCtaUrl("//evil.com", site)).toBeNull();
    expect(safeCtaUrl("http://plain.com", site)).toBeNull();
  });
});

describe("renderCampaign", () => {
  it("adds a second button and lets long words wrap", () => {
    const e = renderCampaign(
      {
        ...base,
        cta2: {
          label: "Add to Google Calendar",
          url: "https://calendar.google.com/x?a=1",
        },
      },
      {},
      { siteUrl: site },
    );
    expect(e.html).toContain(">Add to Google Calendar</a>");
    expect(e.html).toContain("overflow-wrap:anywhere");
    expect(e.html).toContain('content="light only"');
    expect(e.text).toContain("Add to Google Calendar: https://calendar.google.com/x?a=1");
    const none = renderCampaign(
      { ...base, cta2: { label: "X", url: "javascript:1" } },
      {},
      { siteUrl: site },
    );
    expect(none.html).not.toContain(">X</a>");
  });
  it("personalises, escapes, and adds an unsubscribe link and the address", () => {
    const e = renderCampaign(
      { ...base, body: "Hi <b>{{name}}</b>" },
      { name: "Priya" },
      { siteUrl: site, unsubscribeUrl: "https://x/u" },
    );
    expect(e.subject).toBe("Hi Priya");
    expect(e.html).toContain("Hi &lt;b&gt;Priya&lt;/b&gt;");
    expect(e.html).toContain("Unsubscribe");
    expect(e.html).toContain("Surrey, British Columbia");
    expect(e.html).toContain(`${site}/home`);
  });
  it("puts her own email into a {{email}} button link", () => {
    const e = renderCampaign(
      { ...base, ctaUrl: "/signup?email={{email}}" },
      { name: "Priya", email: "Priya+1@Mail.com" },
      { siteUrl: site },
    );
    expect(e.html).toContain(`${site}/signup?email=priya%2B1%40mail.com`);
  });
  it("leaves out the button when the link is not safe", () => {
    const e = renderCampaign({ ...base, ctaUrl: "javascript:x" }, {}, { siteUrl: site });
    expect(e.html).not.toContain("javascript:");
    expect(e.html).not.toContain(">Go<");
  });
  it("every preset renders", () => {
    for (const p of CAMPAIGN_PRESETS)
      expect(
        renderCampaign({ ...p, imageUrl: null }, { name: "A" }, { siteUrl: site }).html
          .length,
      ).toBeGreaterThan(200);
  });
});

describe("training emails", () => {
  it("fills the training name and keeps {{name}} for the member", () => {
    const c = {
      subject: fillTraining(TRAINING_WELCOME_DEFAULT.subject, "Winter Challenge"),
      preheader: "",
      heading: fillTraining(TRAINING_WELCOME_DEFAULT.heading, "Winter Challenge"),
      body: fillTraining(TRAINING_WELCOME_DEFAULT.body, "Winter Challenge"),
      ctaLabel: "Start the training",
      ctaUrl: "/programs/winter",
    };
    const e = renderCampaign(
      c,
      { name: "Gurjit" },
      { siteUrl: "https://app.example.com", reason: "You were given this training." },
    );
    expect(e.subject).toBe("Welcome to Winter Challenge, Gurjit!");
    expect(e.html).toContain("You were given this training.");
    expect(e.html).not.toContain("offers and news");
    expect(e.html).toContain("https://app.example.com/programs/winter");
  });
});

describe("email editor blocks", () => {
  it("turns a body into blocks and back without changing it", () => {
    const body = [
      "Hi {{name}}, welcome.",
      "## What you get",
      "- Two workouts\n- A daily plan",
      "::offer\nThis week\n50% off\nFor new members\ncode: WIN50",
      "::cards\n12-Week | Real strength\nMeal plans | Desi food",
    ].join("\n\n");
    const blocks = bodyToEditorBlocks(body);
    expect(blocks.map((b) => b.kind)).toEqual([
      "text",
      "title",
      "list",
      "offer",
      "cards",
    ]);
    expect(editorBlocksToBody(blocks)).toBe(body);
  });
  it("drops empty blocks and keeps text on one line", () => {
    expect(
      editorBlocksToBody([
        { kind: "text", text: "  " },
        { kind: "list", items: ["", "One"] },
        { kind: "text", text: "a\nb" },
      ]),
    ).toBe("- One\n\na b");
  });
  it("counts the day of each automation email", () => {
    expect(
      automationDays([{ delay_days: 3 }, { delay_days: 4 }, { delay_days: 0 }]),
    ).toEqual([3, 7, 7]);
  });
});
