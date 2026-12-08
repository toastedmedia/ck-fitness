/**
 * CK Membership as sold since 2026-12-06 (prices end in .99 since 2026-12-08): one Stripe payment link for everyone (new and returning
 * members), sent by email, WhatsApp or the website. Never shown inside the iPhone app.
 * Prices are CAD before GST; Stripe adds GST (HST where a province charges it) at checkout.
 *
 * - Month 1: $199.99 joining fee + $49.99
 * - Months 2 to 6: $49.99 a month
 * - From month 7: $29.99 a month
 *
 * The payment link starts the subscription on the $49.99 price; the webhook then gives it a Stripe
 * subscription schedule (6 months at $49.99, then $29.99 for good). The links and ids are public.
 * Pages and emails show the cents smaller beside the dollars (see price-text.ts).
 */
export const MEMBERSHIP_OFFER = {
  joiningFee: 199.99,
  /** The first months' price and how many months it lasts. */
  introMonthly: 49.99,
  introMonths: 6,
  /** The price from month 7 on. */
  monthly: 29.99,
  /** Everyone, new or returning: $199.99 + $49.99 a month x 6, then $29.99. Promotion codes allowed. */
  joinLink: "https://buy.stripe.com/28E3cve5Q2J76WXd2aawo0y",
  /** Stripe product "CK Membership": only its subscriptions unlock the app. */
  productId: "prod_VR0kCE7DSr1suw",
  /** Stripe prices of that product: $49.99 a month (first 6 months) and $29.99 a month (after), since 2026-12-08. */
  introPriceId: "price_1UkXIyElrvZ8ClXgTVlLakYM",
  monthlyPriceId: "price_1UkXJGElrvZ8ClXgtpqHFiZd",
  /** The 2026-12-06 prices ($49 then $30): nobody was on them, kept only so an old subscription still gets its schedule. */
  oldIntroPriceId: "price_1UjkSEElrvZ8ClXgEzlLTrqI",
  oldMonthlyPriceId: "price_1UhZqiElrvZ8ClXgPfwcqBHW",
} as const;

/** A dollar amount as text: 199.99 -> "$199.99", 30 -> "$30". */
export function money(n: number): string {
  const s = (Math.round(n * 100) / 100).toFixed(2);
  return `$${s.endsWith(".00") ? s.slice(0, -3) : s}`;
}

/** The price in one line, for pages and emails. */
export const MEMBERSHIP_PRICE_LINE = `${money(MEMBERSHIP_OFFER.joiningFee)} joining fee, then ${money(MEMBERSHIP_OFFER.introMonthly)} a month for the first ${MEMBERSHIP_OFFER.introMonths} months, then ${money(MEMBERSHIP_OFFER.monthly)} a month, plus GST`;

/** What the first payment comes to before GST (joining fee + first month). */
export const MEMBERSHIP_FIRST_PAYMENT =
  Math.round((MEMBERSHIP_OFFER.joiningFee + MEMBERSHIP_OFFER.introMonthly) * 100) / 100;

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
  let intro = sub.introPriceId ?? MEMBERSHIP_OFFER.introPriceId;
  let after = sub.monthlyPriceId ?? MEMBERSHIP_OFFER.monthlyPriceId;
  if (
    !sub.priceIds.includes(intro) &&
    sub.priceIds.includes(MEMBERSHIP_OFFER.oldIntroPriceId)
  ) {
    intro = MEMBERSHIP_OFFER.oldIntroPriceId;
    after = MEMBERSHIP_OFFER.oldMonthlyPriceId;
  }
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
