/**
 * CK Membership as sold since 2026-12-06: one Stripe payment link for everyone (new and returning
 * members), sent by email, WhatsApp or the website. Never shown inside the iPhone app.
 * Prices are CAD before GST; Stripe adds GST (HST where a province charges it) at checkout.
 *
 * - Month 1: $200 joining fee + $49
 * - Months 2 to 6: $49 a month
 * - From month 7: $30 a month
 *
 * The payment link starts the subscription on the $49 price; the webhook then gives it a Stripe
 * subscription schedule (6 months at $49, then $30 for good). The links and ids are public.
 */
export const MEMBERSHIP_OFFER = {
  joiningFee: 200,
  /** The first months' price and how many months it lasts. */
  introMonthly: 49,
  introMonths: 6,
  /** The price from month 7 on. */
  monthly: 30,
  /** Everyone, new or returning: $200 + $49 a month x 6, then $30. Promotion codes allowed. */
  joinLink: "https://buy.stripe.com/28E3cve5Q2J76WXd2aawo0y",
  /** Stripe product "CK Membership": only its subscriptions unlock the app. */
  productId: "prod_VR0kCE7DSr1suw",
  /** Stripe prices of that product: $49 a month (first 6 months) and $30 a month (after). */
  introPriceId: "price_1UjkSEElrvZ8ClXgEzlLTrqI",
  monthlyPriceId: "price_1UhZqiElrvZ8ClXgPfwcqBHW",
} as const;

/** The price in one line, for pages and emails. */
export const MEMBERSHIP_PRICE_LINE = `$${MEMBERSHIP_OFFER.joiningFee} joining fee, then $${MEMBERSHIP_OFFER.introMonthly} a month for the first ${MEMBERSHIP_OFFER.introMonths} months, then $${MEMBERSHIP_OFFER.monthly} a month, plus GST`;

/** What the first payment comes to before GST (joining fee + first month). */
export const MEMBERSHIP_FIRST_PAYMENT =
  MEMBERSHIP_OFFER.joiningFee + MEMBERSHIP_OFFER.introMonthly;

/** The payment link for one signed-in person (their account and email filled in). */
export function joinUrl(userId: string, email?: string | null): string {
  const q = new URLSearchParams({ client_reference_id: userId });
  if (email) q.set("prefilled_email", email);
  return `${MEMBERSHIP_OFFER.joinLink}?${q}`;
}

/**
 * The two schedule phases for a subscription that started on the intro price: the intro price for
 * `introMonths` billing months counted from its start, then the regular monthly price with no end.
 * Null when the subscription is not on the intro price (nothing to schedule).
 */
export function introSchedulePhases(sub: {
  priceIds: string[];
  startDate: number;
  introPriceId?: string;
  monthlyPriceId?: string;
}): null | {
  intro: { price: string; start_date: number; months: number };
  after: { price: string };
} {
  const intro = sub.introPriceId ?? MEMBERSHIP_OFFER.introPriceId;
  const after = sub.monthlyPriceId ?? MEMBERSHIP_OFFER.monthlyPriceId;
  if (!sub.priceIds.includes(intro)) return null;
  return {
    intro: {
      price: intro,
      start_date: sub.startDate,
      months: MEMBERSHIP_OFFER.introMonths,
    },
    after: { price: after },
  };
}

/** Monthly revenue before GST: the sum of what each paying subscription is charged a month now. */
export function monthlyRevenue(amountsInCents: number[]): number {
  return Math.round(amountsInCents.reduce((s, c) => s + c, 0)) / 100;
}

/** Why someone counts as a member: they pay (card, or cash given by hand), staff gave it free (studio client, gift), or a test account. */
export type MemberKind = "paying" | "complimentary" | "test";

/** Stripe (or Apple), or given by hand and marked paid (cash, e-transfer) = paying. Other hand-given = complimentary, unless a test account. */
export function memberKind(m: {
  provider: string;
  manual_kind?: string | null;
}): MemberKind {
  if (m.provider === "manual")
    return m.manual_kind === "test"
      ? "test"
      : m.manual_kind === "paid"
        ? "paying"
        : "complimentary";
  return "paying";
}
