/**
 * CK Membership as sold since 2026-12-06 (prices end in .99 since 2026-12-08): one Stripe payment link for everyone (new and returning
 * members), sent by email, WhatsApp or the website. Never shown inside the iPhone app.
 * Prices are CAD before GST; Stripe adds GST (HST where a province charges it) at checkout.
 *
 * Since 2026-12-24 the joining fee covers the first month:
 * - Month 1 (30 days): $199.99 joining fee only
 * - Months 2 to 7: $49.99 a month
 * - From month 8: $29.99 a month
 *
 * The payment link starts the subscription on the $49.99 price with its first 30 days free; the webhook
 * then gives it a Stripe subscription schedule (free until day 30, 6 months at $49.99, then $29.99 for good). The links and ids are public.
 * Pages and emails show the cents smaller beside the dollars (see price-text.ts).
 */
export const MEMBERSHIP_OFFER = {
  joiningFee: 199.99,
  /** The price after the first month (which the joining fee covers) and how many months it lasts. */
  introMonthly: 49.99,
  introMonths: 6,
  /** The price after that, from month 8 on. */
  monthly: 29.99,
  /** Everyone, new or returning: $199.99 today, $49.99 a month x 6 from day 30, then $29.99. Promotion codes allowed. */
  joinLink: "https://buy.stripe.com/28E3cve5Q2J76WXd2aawo0y",
  /** Stripe product "CK Membership": only its subscriptions unlock the app. */
  productId: "prod_VR0kCE7DSr1suw",
  /** Stripe prices of that product: $49.99 a month (6 months) and $29.99 a month (after), since 2026-12-08. */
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
export const MEMBERSHIP_PRICE_LINE = `${money(MEMBERSHIP_OFFER.joiningFee)} joining fee, which covers your first month, then ${money(MEMBERSHIP_OFFER.introMonthly)} a month for ${MEMBERSHIP_OFFER.introMonths} months, then ${money(MEMBERSHIP_OFFER.monthly)} a month, plus GST`;

/** What the first payment comes to before GST (the joining fee, which covers the first month). */
export const MEMBERSHIP_FIRST_PAYMENT = MEMBERSHIP_OFFER.joiningFee;

/** The payment link for one signed-in person (their account and email filled in). */
export function joinUrl(userId: string, email?: string | null): string {
  const q = new URLSearchParams({ client_reference_id: userId });
  if (email) q.set("prefilled_email", email);
  return `${MEMBERSHIP_OFFER.joinLink}?${q}`;
}

/**
 * The schedule phases for a subscription that started on the intro price: free until `freeUntil`
 * when its first month is still running (the joining fee covers it), then the intro price for
 * `introMonths` billing months, then the regular monthly price with no end. The free part must be
 * its own phase: a schedule without it would end the free month and charge at once.
 * Null when the subscription is not on the intro price (nothing to schedule).
 */
export function introSchedulePhases(sub: {
  priceIds: string[];
  startDate: number;
  /** When the free first month ends (Stripe `trial_end`), if the subscription has one. */
  trialEnd?: number | null;
  /** Unix seconds; only a free month that is still running gets its own phase. */
  now?: number;
  introPriceId?: string;
  monthlyPriceId?: string;
}): null | {
  freeUntil: number | null;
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
  const now = sub.now ?? Math.floor(Date.now() / 1000);
  const freeUntil = sub.trialEnd && sub.trialEnd > now ? sub.trialEnd : null;
  return {
    freeUntil,
    intro: {
      price: intro,
      start_date: freeUntil ?? sub.startDate,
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
