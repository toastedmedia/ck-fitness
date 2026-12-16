import { describe, expect, it } from "vitest";
import { renderCampaign } from "./campaigns";
import { RESULT_FILTERS } from "./drip";
import { FOLLOW_UP_GROUPS, followUpEmail } from "./follow-up-emails";

const invite = "https://app.chardikalafitness.com/signup?email={{email}}";

describe("followUpEmail", () => {
  it("has a different email for every group, all real result groups", () => {
    const all = FOLLOW_UP_GROUPS.map((g) => followUpEmail(g, invite)!);
    expect(new Set(all.map((e) => e.subject)).size).toBe(FOLLOW_UP_GROUPS.length);
    expect(new Set(all.map((e) => e.body)).size).toBe(FOLLOW_UP_GROUPS.length);
    const keys = RESULT_FILTERS.map((f) => f.key as string);
    for (const g of FOLLOW_UP_GROUPS) expect(keys).toContain(g);
  });

  it("keeps the sign-up link, fits the editor and shows no price", () => {
    for (const g of FOLLOW_UP_GROUPS) {
      const e = followUpEmail(g, invite)!;
      expect(e.ctaUrl).toBe(invite);
      expect(e.ctaLabel.length).toBeLessThanOrEqual(40);
      expect(e.subject.length).toBeLessThanOrEqual(150);
      expect(e.preheader.length).toBeLessThanOrEqual(150);
      const r = renderCampaign(
        e,
        { name: "Priya", email: "a@b.ca" },
        { siteUrl: "https://x.ca" },
      );
      expect(r.html).toContain("signup?email=a%40b.ca");
      expect(r.html + r.subject).not.toContain("{{");
      expect(r.text).not.toMatch(/\$\d/);
    }
  });

  it("is only for app invites and known groups", () => {
    expect(followUpEmail("quiet", "/home")).toBeNull();
    expect(followUpEmail("quiet", "")).toBeNull();
    expect(followUpEmail("joined", invite)).toBeNull();
    expect(followUpEmail("quiet", "/signup")).not.toBeNull();
  });
});
