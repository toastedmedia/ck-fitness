import "server-only";
import { renderReceipt } from "@ck/core";
import type Stripe from "stripe";
import { sendRaw } from "@/lib/email/send";
import { isMembership, stripeClient } from "@/lib/stripe";
import { createAdminSupabase } from "@/lib/supabase/admin";

/**
 * The receipt for one paid CK Membership invoice (Stripe's own receipts are off, and studio payments
 * are never emailed from here). Safe to call twice; never throws.
 */
export async function sendReceipt(invoice: Stripe.Invoice, subscriptionId: string) {
  try {
    const email = invoice.customer_email?.trim();
    if (!email || !invoice.amount_paid) return;
    const sub = await stripeClient().subscriptions.retrieve(subscriptionId);
    if (!isMembership(sub)) return;
    const db = createAdminSupabase();
    const query = db.from("profiles").select("first_name");
    const userId = sub.metadata?.user_id;
    const { data } = await (
      userId
        ? query.eq("user_id", userId)
        : query.ilike("email", email.replace(/[\\%_]/g, "\\$&"))
    ).limit(1);
    const profile = data?.[0] as { first_name: string | null } | undefined;
    const withoutTax = invoice.total_excluding_tax;
    const paidAt = invoice.status_transitions?.paid_at ?? invoice.created;
    const mail = renderReceipt(
      {
        name: profile?.first_name ?? invoice.customer_name?.split(" ")[0] ?? undefined,
        email,
        amount: invoice.amount_paid,
        tax: typeof withoutTax === "number" ? invoice.total - withoutTax : 0,
        currency: invoice.currency,
        date: new Intl.DateTimeFormat("en-CA", {
          day: "numeric",
          month: "long",
          year: "numeric",
          timeZone: "America/Vancouver",
        }).format(new Date(paidAt * 1000)),
        invoiceUrl: invoice.hosted_invoice_url ?? null,
        first: invoice.billing_reason === "subscription_create",
        hasAccount: Boolean(userId || profile),
      },
      {
        siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "https://app.chardikalafitness.com",
      },
    );
    await sendRaw({ to: email, ...mail, idempotencyKey: `receipt/${invoice.id}` });
  } catch (e) {
    console.error("receipt email failed", invoice.id, (e as Error).message);
  }
}
