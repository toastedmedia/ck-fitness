import { describe, expect, it } from "vitest";
import { renderCampaign } from "./campaigns";

const base = {
  subject: "s",
  preheader: "",
  heading: "",
  body: "Hi {{name}},\n\nFirst line.\n\nLast line.",
  ctaLabel: "",
  ctaUrl: "",
};
const render = (imageUrl: string | null) =>
  renderCampaign({ ...base, imageUrl }, {}, { siteUrl: "https://app.test" }).html;

describe("email picture", () => {
  it("sits between the opening lines and the rest, with curved corners", () => {
    const html = render("https://x.test/a.gif");
    const at = html.indexOf("<img");
    expect(at).toBeGreaterThan(html.indexOf("First line."));
    expect(at).toBeLessThan(html.indexOf("Last line."));
    expect(html).toContain("border-radius:18px");
    expect(html).toContain("max-width:360px");
  });
  it("shows the editor's unsaved picture but nothing unsafe", () => {
    expect(render("blob:https://app.test/1")).toContain("<img");
    expect(render("javascript:alert(1)")).not.toContain("<img");
    expect(render(null)).not.toContain("<img");
  });
});
