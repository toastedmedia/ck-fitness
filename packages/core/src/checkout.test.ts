import { describe, expect, it } from "vitest";
import { MEMBERSHIP_OFFER } from "./offer";
import {
  checkoutOffer,
  checkoutUrl,
  isLinkBot,
  offerOfLink,
  parseCheckoutRef,
} from "./checkout";

const U = "11111111-1111-4111-8111-111111111111";
const C = "22222222-2222-4222-8222-222222222222";

describe("checkout links", () => {
  it("knows our two payment links and nothing else", () => {
    expect(offerOfLink(`${MEMBERSHIP_OFFER.joinLink}?prefilled_promo_code=X`)).toBe(
      "membership",
    );
    expect(offerOfLink("https://buy.stripe.com/3cI3cv3rc3Nb0yz4vEawo0w")).toBe("winter");
    expect(offerOfLink("https://buy.stripe.com/other")).toBeNull();
    expect(offerOfLink("/signup")).toBeNull();
    expect(checkoutOffer("winter")).toBe("winter");
    expect(checkoutOffer("anything")).toBe("membership");
  });
  it("opens the same payment link, with the person attached", () => {
    const u = new URL(
      checkoutUrl("membership", { userId: U, contactId: C, email: "a+b@c.co" }),
    );
    expect(`${u.origin}${u.pathname}`).toBe(MEMBERSHIP_OFFER.joinLink);
    expect(u.searchParams.get("client_reference_id")).toBe(U);
    expect(u.searchParams.get("prefilled_email")).toBe("a+b@c.co");
    expect(checkoutUrl("membership", {})).toBe(MEMBERSHIP_OFFER.joinLink);
    expect(checkoutUrl("membership", { promo: "SAVE&x=1" })).toBe(
      MEMBERSHIP_OFFER.joinLink,
    );
  });
  it("a lead's reference is never read as an account", () => {
    const ref = new URL(checkoutUrl("winter", { contactId: C })).searchParams.get(
      "client_reference_id",
    );
    expect(parseCheckoutRef(ref)).toEqual({ contactId: C });
    expect(parseCheckoutRef(U)).toEqual({ userId: U });
    expect(parseCheckoutRef("lead_x")).toEqual({});
    expect(parseCheckoutRef(null)).toEqual({});
  });
  it("tells link previews from people", () => {
    expect(isLinkBot("WhatsApp/2.23.20.0")).toBe(true);
    expect(isLinkBot("facebookexternalhit/1.1")).toBe(true);
    expect(isLinkBot(null)).toBe(true);
    expect(
      isLinkBot("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1"),
    ).toBe(false);
  });
});
