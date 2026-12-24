import { describe, expect, it } from "vitest";
import { smallCentsHtml, splitPrices } from "./price-text";
import { MEMBERSHIP_FIRST_PAYMENT, MEMBERSHIP_PRICE_LINE, money } from "./offer";

describe("prices with small cents", () => {
  it("splits prices out of text", () => {
    expect(splitPrices("Pay $199.99 now, then $29.99.")).toEqual([
      "Pay ",
      { dollars: "$199", cents: ".99" },
      " now, then ",
      { dollars: "$29", cents: ".99" },
      ".",
    ]);
    expect(splitPrices("No price here, $30 a session")).toEqual([
      "No price here, $30 a session",
    ]);
    expect(splitPrices("$1,249.98")).toEqual([{ dollars: "$1,249", cents: ".98" }]);
  });
  it("wraps the cents in email HTML", () => {
    expect(smallCentsHtml("Only $49.99 a month")).toBe(
      'Only $49<span style="font-size:0.6em;vertical-align:0.55em;line-height:0">.99</span> a month',
    );
    expect(smallCentsHtml("$30 flat")).toBe("$30 flat");
  });
  it("writes money and the price line", () => {
    expect(money(199.99)).toBe("$199.99");
    expect(money(30)).toBe("$30");
    expect(MEMBERSHIP_FIRST_PAYMENT).toBe(199.99);
    expect(MEMBERSHIP_PRICE_LINE).toBe(
      "$199.99 joining fee, which covers your first month, then $49.99 a month for 6 months, then $29.99 a month, plus GST",
    );
  });
});
