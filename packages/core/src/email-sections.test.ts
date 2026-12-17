import { describe, expect, it } from "vitest";
import { campaignBlocks, renderCampaign } from "./campaigns";

const body = [
  "Hi {{name}},",
  "## What is new",
  "::offer\nJoining offer\n50% off\nYour joining fee with this code\ncode: ABC123",
  "::cards\nTrain | Member workouts\nTalk | Live <Zoom>\nStay | Accountability\nFour | left out",
  "- one\n- two",
].join("\n\n");

describe("email sections", () => {
  it("reads titles, the offer box, cards and lists", () => {
    expect(campaignBlocks(body).map((b) => b.type)).toEqual([
      "p",
      "h",
      "offer",
      "cards",
      "ul",
    ]);
    const cards = campaignBlocks(body)[3];
    expect(cards?.type === "cards" && cards.items).toHaveLength(3);
  });
  it("draws them, escapes what was typed and keeps a plain-text copy", () => {
    const e = renderCampaign(
      {
        subject: "s",
        preheader: "",
        heading: "Big",
        body,
        ctaLabel: "",
        ctaUrl: "",
      },
      { name: "Priya" },
      { siteUrl: "https://app.test" },
    );
    expect(e.html).toContain("ABC123");
    expect(e.html).toContain("Live &lt;Zoom&gt;");
    expect(e.html).not.toContain("::offer");
    expect(e.text).toContain("Code: ABC123");
    expect(e.text).toContain("Train: Member workouts");
    expect(e.text).toContain("Hi Priya,");
  });
  it("stacks the cards when a title has a word too long for a third of a phone", () => {
    const html = (cards: string) =>
      renderCampaign(
        {
          subject: "s",
          preheader: "",
          heading: "",
          body: cards,
          ctaLabel: "",
          ctaUrl: "",
        },
        {},
        { siteUrl: "https://app.test" },
      ).html;
    expect(html("::cards\n12-Week Transformation | a\nMeal plans | b")).not.toContain(
      "width:31%",
    );
    expect(html("::cards\nTrain | a\nMeal plans | b")).toContain("width:31%");
  });
  it("an offer box with only a few lines still works", () => {
    expect(campaignBlocks("::offer\n20% off")).toEqual([
      { type: "offer", label: "", big: "20% off", line: "", code: "" },
    ]);
    expect(campaignBlocks("::offer")).toEqual([]);
  });
});
