/**
 * CK Membership as sold since 2026-11-30: Stripe payment links, sent by email or WhatsApp. Never shown
 * inside the iPhone app. Prices are CAD, before tax (Stripe adds tax by the buyer's location).
 * The links and product ids are public.
 */
export const MEMBERSHIP_OFFER = {
  joiningFee: 200,
  rejoinFee: 100,
  monthly: 30,
  /** New members: $200 + $30 a month, promotion codes allowed. */
  joinLink: "https://buy.stripe.com/28E3cve5Q2J76WXd2aawo0y",
  /** Former members: $100 + $30 a month. */
  rejoinLink: "https://buy.stripe.com/fZufZh3rc3Nb1CD0foawo0z",
  /** Stripe product "CK Membership": only its subscriptions unlock the app. */
  productId: "prod_VR0kCE7DSr1suw",
} as const;

/** The rejoin link for one signed-in former member (their account and email filled in). */
export function rejoinUrl(userId: string, email?: string | null): string {
  const q = new URLSearchParams({ client_reference_id: userId });
  if (email) q.set("prefilled_email", email);
  return `${MEMBERSHIP_OFFER.rejoinLink}?${q}`;
}
