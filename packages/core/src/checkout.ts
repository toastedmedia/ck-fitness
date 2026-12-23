/**
 * Knowing who opened a Stripe checkout. Every "Join" button goes through our own address
 * (/membership/join), which remembers the person and then opens the same Stripe payment link.
 * Pure and tested; no price is decided here.
 */
import { MEMBERSHIP_OFFER } from "./offer";

export const CHECKOUT_OFFERS = {
  membership: { label: "CK Membership", link: MEMBERSHIP_OFFER.joinLink as string },
  winter: {
    label: "30-Day Winter Fitness Challenge",
    link: "https://buy.stripe.com/3cI3cv3rc3Nb0yz4vEawo0w",
  },
} as const;
export type CheckoutOffer = keyof typeof CHECKOUT_OFFERS;

export const checkoutOffer = (v: unknown): CheckoutOffer =>
  v === "winter" ? "winter" : "membership";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

/** Which of our tracked payment links a button address is, or null for any other address. */
export function offerOfLink(url: string): CheckoutOffer | null {
  const bare = url.trim().split(/[?#]/)[0].replace(/\/$/, "");
  const hit = (Object.keys(CHECKOUT_OFFERS) as CheckoutOffer[]).find(
    (k) => CHECKOUT_OFFERS[k].link === bare,
  );
  return hit ?? null;
}

/** A Stripe promotion code from an address, or "" when there is none (or it is not one). */
export const promoOf = (v: string | null | undefined): string =>
  /^[\w-]{1,60}$/.test(v ?? "") ? v! : "";

/**
 * The Stripe page for one person. The reference tells us later which visit was paid: the account id
 * for someone signed in (it also unlocks that account), or "lead_<id>" for a lead, which never
 * unlocks anything by itself (an email can be forwarded; the paid email decides).
 */
export function checkoutUrl(
  offer: CheckoutOffer,
  who: {
    userId?: string | null;
    contactId?: string | null;
    email?: string | null;
    promo?: string;
  },
): string {
  const q = new URLSearchParams();
  if (who.userId) q.set("client_reference_id", who.userId);
  else if (who.contactId) q.set("client_reference_id", `lead_${who.contactId}`);
  if (who.email) q.set("prefilled_email", who.email);
  if (promoOf(who.promo)) q.set("prefilled_promo_code", who.promo!);
  const s = q.toString();
  return s ? `${CHECKOUT_OFFERS[offer].link}?${s}` : CHECKOUT_OFFERS[offer].link;
}

/** Reads the reference back from a finished checkout. */
export function parseCheckoutRef(ref: string | null | undefined): {
  userId?: string;
  contactId?: string;
} {
  const id = ref?.match(/^lead_(.+)$/)?.[1];
  if (isUuid(ref)) return { userId: ref };
  return isUuid(id) ? { contactId: id } : {};
}

/** Link previews and scanners open links too; they are not people. */
export const isLinkBot = (userAgent: string | null | undefined): boolean =>
  !userAgent ||
  /bot\b|crawl|spider|preview|facebookexternalhit|whatsapp|slurp|scanner|proofpoint|mimecast|barracuda|headless|curl|wget|python/i.test(
    userAgent,
  );
