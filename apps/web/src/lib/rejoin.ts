import "server-only";
import type Stripe from "stripe";
import { MEMBERSHIP_OFFER } from "@ck/core";
import { sendRaw } from "@/lib/email/send";
import type { createAdminSupabase } from "@/lib/supabase/admin";

/**
 * A payment link cannot stop a former member from using the new-member link (and a code on it). When
 * one comes back without paying the rejoin fee, tell the team so they can check. Never throws.
 */
export async function checkRejoinFee(
  stripe: Stripe,
  db: ReturnType<typeof createAdminSupabase>,
  subscriptionId: string,
  userId: string,
) {
  try {
    const sessions = await stripe.checkout.sessions.list({
      subscription: subscriptionId,
      limit: 1,
    });
    const session = sessions.data[0];
    if (!session) return;
    const items = await stripe.checkout.sessions.listLineItems(session.id, {
      limit: 10,
    });
    const paidRejoinFee = items.data.some(
      (i) =>
        i.price?.type === "one_time" &&
        i.amount_subtotal === MEMBERSHIP_OFFER.rejoinFee * 100 &&
        i.amount_discount === 0,
    );
    if (paidRejoinFee) return;
    const [{ data: p }, { data: support }] = await Promise.all([
      db
        .from("profiles")
        .select("email,first_name,last_name")
        .eq("user_id", userId)
        .maybeSingle(),
      db.from("app_settings").select("value").eq("key", "support_email").maybeSingle(),
    ]);
    const to = typeof support?.value === "string" ? support.value : "";
    if (!to) return;
    const who = [p?.first_name, p?.last_name].filter(Boolean).join(" ") || "A member";
    const fees = items.data
      .map(
        (i) =>
          `${i.description}: $${(i.amount_total / 100).toFixed(2)} (discount $${(i.amount_discount / 100).toFixed(2)})`,
      )
      .join("; ");
    const text = `${who} (${p?.email ?? "no email"}) rejoined CK Membership without the $${MEMBERSHIP_OFFER.rejoinFee} rejoin fee link. Paid: ${fees}. Please check the payment in Stripe.`;
    await sendRaw({
      to,
      subject: "Check a rejoin payment",
      text,
      html: `<p>${text.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>`,
    });
  } catch (e) {
    console.error("rejoin fee check failed", (e as Error).message);
  }
}
