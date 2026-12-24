import "server-only";
import Stripe from "stripe";
import {
  MEMBERSHIP_OFFER,
  introSchedulePhases,
  monthlyRevenue,
  membershipEvents,
  membershipFromSubscription,
  outdatedSubscription,
  staffManaged,
  unpaidTooLong,
  type MembershipRow,
  samePhone,
} from "@ck/core";
import { sendMemberEmail } from "@/lib/email/send";
import { notifyUser, queueCrm, track } from "@/lib/events";
import { sendDeclinedText } from "@/lib/sms";
import { createAdminSupabase } from "@/lib/supabase/admin";

export function stripeClient(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("Missing required environment variable: STRIPE_SECRET_KEY");
  return new Stripe(key);
}

const productId = () => process.env.STRIPE_PRODUCT_ID ?? MEMBERSHIP_OFFER.productId;

/** Only CK Membership unlocks the app: studio sessions and other payments are left alone. */
export const isMembership = (sub: Stripe.Subscription) =>
  sub.items.data.some((i) => {
    const p = i.price.product;
    return (typeof p === "string" ? p : p.id) === productId();
  });

/**
 * Someone who paid through a payment link: find the app account with the same email or, if the
 * email does not match (typed wrong), the same phone number. Only one account may match a phone.
 * Remember the match on the subscription. Nothing found = not signed up yet; the 5-minute job retries.
 */
async function matchByEmail(
  stripe: Stripe,
  db: ReturnType<typeof createAdminSupabase>,
  sub: Stripe.Subscription,
  customerId: string,
): Promise<string | undefined> {
  const customer = await stripe.customers.retrieve(customerId);
  if (customer.deleted) return undefined;
  const email = customer.email?.trim();
  let userId: string | undefined;
  if (email) {
    const { data } = await db
      .from("profiles")
      .select("user_id")
      .ilike("email", email.replace(/[\\%_]/g, "\\$&"))
      .limit(1);
    userId = data?.[0]?.user_id as string | undefined;
  }
  const phone = customer.phone?.trim();
  const digits = phone?.replace(/\D/g, "") ?? "";
  if (!userId && digits.length >= 10) {
    const { data } = await db
      .from("profiles")
      .select("user_id,phone")
      .ilike("phone", `%${digits.slice(-4)}%`)
      .limit(50);
    const hits = (data ?? []).filter((p) => samePhone(p.phone as string, phone));
    if (hits.length === 1) userId = hits[0].user_id as string;
  }
  if (userId)
    await stripe.subscriptions.update(sub.id, {
      metadata: { ...sub.metadata, user_id: userId },
    });
  return userId;
}

const introPrice = () =>
  process.env.STRIPE_INTRO_PRICE_ID ?? MEMBERSHIP_OFFER.introPriceId;
const monthlyPrice = () =>
  process.env.STRIPE_MONTHLY_PRICE_ID ?? MEMBERSHIP_OFFER.monthlyPriceId;

/**
 * A payment link can only start a subscription on one price. A subscription that started on the
 * $49.99 intro price gets a schedule: nothing until its free first month ends (the joining fee covers
 * it; older subscriptions have none), $49.99 for 6 billing months, then $29.99 a month for good (the
 * schedule then lets go of the subscription). Safe to call again: a
 * subscription that already has a schedule, or is not on the intro price, is left alone. Never throws.
 */
export async function ensureIntroSchedule(stripe: Stripe, sub: Stripe.Subscription) {
  try {
    if (sub.schedule || !["active", "trialing", "past_due"].includes(sub.status)) return;
    const plan = introSchedulePhases({
      priceIds: sub.items.data.map((i) => i.price.id),
      startDate: sub.start_date,
      trialEnd: sub.trial_end,
      introPriceId: introPrice(),
      monthlyPriceId: monthlyPrice(),
    });
    if (!plan) return;
    const schedule = await stripe.subscriptionSchedules.create({
      from_subscription: sub.id,
    });
    const current = schedule.phases[0];
    const startDate = current?.start_date ?? sub.start_date;
    const tax = { automatic_tax: { enabled: sub.automatic_tax?.enabled ?? true } };
    await stripe.subscriptionSchedules.update(schedule.id, {
      end_behavior: "release",
      proration_behavior: "none",
      metadata: { ck: "intro_6_months" },
      phases: [
        ...(plan.freeUntil
          ? [
              {
                items: [{ price: plan.intro.price, quantity: 1 }],
                start_date: startDate,
                end_date: plan.freeUntil,
                trial: true,
                proration_behavior: "none" as const,
                ...tax,
              },
            ]
          : []),
        {
          items: [{ price: plan.intro.price, quantity: 1 }],
          ...(plan.freeUntil ? {} : { start_date: startDate }),
          duration: { interval: "month", interval_count: plan.intro.months },
          proration_behavior: "none",
          ...tax,
        },
        {
          items: [{ price: plan.after.price, quantity: 1 }],
          proration_behavior: "none",
          ...tax,
        },
      ],
    });
  } catch (e) {
    console.error("intro schedule failed", sub.id, (e as Error).message);
  }
}

/**
 * Brings our memberships table in line with Stripe's current truth for one subscription.
 * Called for every relevant webhook; it re-reads the subscription, so out-of-order or repeated
 * events cannot leave us with stale data. False = nothing to change for any account.
 */
export async function syncSubscription(
  subscriptionId: string,
  fallbackUserId?: string,
  /** Matched later by the 5-minute job: tell them their access is now on. */
  announceWelcome = false,
): Promise<boolean> {
  const stripe = stripeClient();
  const db = createAdminSupabase();
  const sub = await stripe.subscriptions.retrieve(subscriptionId);
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  if (!isMembership(sub)) return false;
  // First month free, $49.99 for 6 months, then $29.99: set once, even before the payer has an app account.
  await ensureIntroSchedule(stripe, sub);

  let userId = sub.metadata?.user_id || fallbackUserId;
  if (userId && !sub.metadata?.user_id)
    await stripe.subscriptions.update(sub.id, {
      metadata: { ...sub.metadata, user_id: userId },
    });
  if (!userId) {
    const { data } = await db
      .from("memberships")
      .select("user_id")
      .eq("provider_customer_id", customerId)
      .maybeSingle();
    userId = data?.user_id;
  }
  // A subscription that never got paid or has ended must not be attached to a new account.
  if (!userId && ["active", "trialing", "past_due"].includes(sub.status))
    userId = await matchByEmail(stripe, db, sub, customerId);
  if (!userId) {
    console.warn("stripe: no app account yet for subscription", subscriptionId);
    return false;
  }

  const periodEnd =
    sub.items.data[0]?.current_period_end ?? Math.floor(Date.now() / 1000);
  const row = membershipFromSubscription(
    {
      id: sub.id,
      customer: customerId,
      status: sub.status,
      cancel_at_period_end: sub.cancel_at_period_end,
      start_date: sub.start_date,
      period_end: periodEnd,
      period_start: sub.items.data[0]?.current_period_start,
      ended_at: sub.ended_at,
    },
    userId,
  );

  const { data: previous } = await db
    .from("memberships")
    .select(
      "provider,entitlement,provider_subscription_id,status,cancel_at_period_end,period_end",
    )
    .eq("user_id", userId)
    .maybeSingle();
  // Access given by hand stays as it is, unless the member starts paying (see staffManaged).
  if (staffManaged(previous, row.status)) return false;
  if (outdatedSubscription(previous, row)) return false;

  const { error } = await db.from("memberships").upsert(row, { onConflict: "user_id" });
  if (error) throw new Error(`memberships upsert failed: ${error.message}`);

  for (const event of membershipEvents(
    previous as Pick<MembershipRow, "status" | "cancel_at_period_end"> | null,
    row,
  )) {
    await queueCrm(userId, event, { status: row.status, period_end: row.period_end });
    await track(userId, event);
    if (event === "membership_started")
      await notifyUser(userId, {
        kind: "billing",
        title: "Welcome to CK Membership",
        body: "Your full training library is unlocked.",
        link: "/programs",
      });
    // Someone who paid with an account already gets this news in the receipt email.
    if (event === "membership_started" && announceWelcome)
      await sendMemberEmail(userId, "membership_welcome");
    if (event === "billing_problem")
      await notifyUser(userId, {
        kind: "billing",
        title: "There is a problem with your payment",
        body: "Please update your card to keep your access.",
        link: "/membership",
      });
    if (event === "billing_problem") {
      await sendMemberEmail(userId, "payment_problem");
      await sendDeclinedText(userId);
    }
    if (event === "membership_expired")
      await notifyUser(userId, {
        kind: "billing",
        title: "Your membership has ended",
        body: "You can rejoin any time.",
        link: "/membership",
      });
    if (event === "membership_expired") await sendMemberEmail(userId, "membership_ended");
  }
  return true;
}

/**
 * Every few minutes: cancels memberships still unpaid after 3 days, and unlocks people who paid
 * before they had an app account.
 */
export async function reconcileMemberships(now: Date = new Date()) {
  const stripe = stripeClient();
  const out = { cancelled: 0, matched: 0, errors: 0 };
  for await (const price of stripe.prices.list({ product: productId(), limit: 100 })) {
    for await (const sub of stripe.subscriptions.list({
      price: price.id,
      status: "all",
      limit: 100,
    })) {
      if (!["active", "trialing", "past_due", "unpaid"].includes(sub.status)) continue;
      try {
        await ensureIntroSchedule(stripe, sub);
        const late = unpaidTooLong(
          { status: sub.status, period_start: sub.items.data[0]?.current_period_start },
          now,
        );
        if (late) {
          await stripe.subscriptions.cancel(sub.id);
          await syncSubscription(sub.id);
          out.cancelled++;
        } else if (!sub.metadata?.user_id) {
          if (await syncSubscription(sub.id, undefined, true)) out.matched++;
        }
      } catch (e) {
        out.errors++;
        console.error("membership reconcile failed", sub.id, (e as Error).message);
      }
    }
  }
  return out;
}

export interface InvoiceRow {
  id: string;
  number: string | null;
  customerId: string | null;
  customerEmail: string | null;
  status: string | null;
  amount: number;
  currency: string;
  created: string;
  hostedUrl: string | null;
}

const toRow = (i: Stripe.Invoice): InvoiceRow => ({
  id: i.id ?? "",
  number: i.number,
  customerId: typeof i.customer === "string" ? i.customer : (i.customer?.id ?? null),
  customerEmail: i.customer_email,
  status: i.status,
  amount: (i.amount_paid || i.amount_due) / 100,
  currency: (i.currency ?? "cad").toUpperCase(),
  created: new Date(i.created * 1000).toISOString(),
  hostedUrl: i.hosted_invoice_url ?? null,
});

/** Recent invoices from Stripe, or null when Stripe is not connected yet. Read-only. */
export async function listInvoices(
  opts: { customerId?: string; limit?: number } = {},
): Promise<InvoiceRow[] | null> {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  try {
    const res = await stripeClient().invoices.list({
      limit: opts.limit ?? 20,
      ...(opts.customerId ? { customer: opts.customerId } : {}),
    });
    return res.data.map(toRow);
  } catch (e) {
    console.error("stripe invoices failed", (e as Error).message);
    return null;
  }
}

/**
 * What CK Membership brings in a month right now, before GST: each active (or in-grace)
 * subscription at the price it is charged this month ($49.99 for 6 months, $29.99 after). People in
 * their first month (covered by the joining fee) are counted apart, at $0.
 * Null when Stripe is not connected. Read-only.
 */
export async function membershipRevenue(): Promise<{
  monthly: number;
  subscriptions: number;
  intro: number;
  regular: number;
  firstMonth: number;
} | null> {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  try {
    const stripe = stripeClient();
    const cents: number[] = [];
    let intro = 0;
    let regular = 0;
    let firstMonth = 0;
    for await (const price of stripe.prices.list({ product: productId(), limit: 100 })) {
      for await (const sub of stripe.subscriptions.list({
        price: price.id,
        status: "all",
        limit: 100,
      })) {
        if (!["active", "trialing", "past_due"].includes(sub.status)) continue;
        if (sub.status === "trialing") {
          firstMonth++;
          continue;
        }
        const item = sub.items.data.find((i) => i.price.id === price.id);
        const amount = (item?.price.unit_amount ?? 0) * (item?.quantity ?? 1);
        cents.push(amount);
        if (price.id === introPrice()) intro++;
        else regular++;
      }
    }
    return {
      monthly: monthlyRevenue(cents),
      subscriptions: cents.length + firstMonth,
      intro,
      regular,
      firstMonth,
    };
  } catch (e) {
    console.error("membership revenue failed", (e as Error).message);
    return null;
  }
}

export interface LiveSubscription {
  id: string;
  customerId: string;
  name: string;
  email: string;
  status: string;
  cancelAtPeriodEnd: boolean;
  periodEnd: number | null;
}

/** Every CK Membership subscription that can still charge (for Admin -> Payments: Cancel). */
export async function listLiveSubscriptions(): Promise<LiveSubscription[] | null> {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  const stripe = stripeClient();
  const out: LiveSubscription[] = [];
  for await (const price of stripe.prices.list({ product: productId(), limit: 100 })) {
    for await (const sub of stripe.subscriptions.list({
      price: price.id,
      status: "all",
      limit: 100,
      expand: ["data.customer"],
    })) {
      if (!["active", "trialing", "past_due", "unpaid"].includes(sub.status)) continue;
      if (out.some((o) => o.id === sub.id)) continue;
      const c = sub.customer as Stripe.Customer | Stripe.DeletedCustomer | string;
      const cust =
        typeof c === "object" && !("deleted" in c && c.deleted)
          ? (c as Stripe.Customer)
          : null;
      out.push({
        id: sub.id,
        customerId: typeof c === "string" ? c : c.id,
        name: cust?.name ?? "",
        email: cust?.email ?? "",
        status: sub.status,
        cancelAtPeriodEnd: sub.cancel_at_period_end,
        periodEnd: sub.items.data[0]?.current_period_end ?? null,
      });
    }
  }
  return out.sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
}

/**
 * Cancels one CK Membership subscription: "end" stops it at the end of the paid month (she keeps
 * access until then), "now" stops it at once. No refund is made here (refunds are done in Stripe).
 */
export async function cancelMembershipSubscription(
  subscriptionId: string,
  mode: "end" | "now",
): Promise<void> {
  const stripe = stripeClient();
  const sub = await stripe.subscriptions.retrieve(subscriptionId);
  if (!isMembership(sub)) throw new Error("Not a CK Membership subscription");
  if (mode === "now") await stripe.subscriptions.cancel(sub.id);
  else await stripe.subscriptions.update(sub.id, { cancel_at_period_end: true });
  await syncSubscription(sub.id).catch(() => false);
}
