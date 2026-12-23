import "server-only";
import type Stripe from "stripe";
import {
  CHECKOUT_OFFERS,
  cleanEmail,
  parseCheckoutRef,
  resolveMembership,
  type CheckoutOffer,
  type MembershipRow,
} from "@ck/core";
import { track } from "@/lib/events";
import { logActivity } from "@/lib/leads";
import { createAdminSupabase } from "@/lib/supabase/admin";

type Db = ReturnType<typeof createAdminSupabase>;
/** The same person opening the same checkout again within this long is one visit. */
const REPEAT_HOURS = 6;

export interface CheckoutPerson {
  userId: string | null;
  contactId: string | null;
  email: string | null;
}

const byEmail = (email: string) => email.replace(/[%_\\]/g, (m) => `\\${m}`);

/** Fills in the other half (account or lead) and the email for someone we know by one id. */
export async function checkoutPerson(
  db: Db,
  who: { userId?: string; contactId?: string },
): Promise<CheckoutPerson | null> {
  const contacts = db.from("crm_contacts").select("id,user_id,email");
  const { data: c } = await (
    who.contactId ? contacts.eq("id", who.contactId) : contacts.eq("user_id", who.userId!)
  ).maybeSingle();
  if (!who.userId && !c) return null;
  const userId = who.userId ?? (c?.user_id as string | null) ?? null;
  let email = (c?.email as string | null) ?? null;
  if (who.userId) {
    const { data: p } = await db
      .from("profiles")
      .select("email")
      .eq("user_id", who.userId)
      .maybeSingle();
    email = (p?.email as string | null) ?? email;
  }
  return { userId, contactId: (c?.id as string | undefined) ?? null, email };
}

/**
 * Remembers that this person opened a checkout (server-only analytics_events; ids, never an email)
 * and writes it on the lead's timeline. Never throws: a failure must not stop someone from paying.
 */
export async function recordCheckoutOpened(
  db: Db,
  who: CheckoutPerson,
  offer: CheckoutOffer,
  from: string,
): Promise<void> {
  try {
    const key = who.contactId ?? who.userId;
    if (!key) return;
    const since = new Date(Date.now() - REPEAT_HOURS * 3_600_000).toISOString();
    const { data: seen } = await db
      .from("analytics_events")
      .select("id")
      .eq("event_name", "checkout_opened")
      .gte("created_at", since)
      .contains("properties", { key, offer })
      .limit(1);
    if (seen?.length) return;
    await track(who.userId, "checkout_opened", {
      key,
      offer,
      from,
      contact_id: who.contactId,
    });
    if (who.contactId)
      await logActivity(
        db,
        who.contactId,
        "note",
        `Opened the ${CHECKOUT_OFFERS[offer].label} checkout.`,
      );
  } catch (e) {
    console.error("checkout open not recorded", (e as Error).message);
  }
}

/** A checkout was paid: that person is no longer an unfinished one. Never throws. */
export async function recordCheckoutPaid(s: Stripe.Checkout.Session): Promise<void> {
  try {
    const db = createAdminSupabase();
    const ref = parseCheckoutRef(s.client_reference_id);
    const people: CheckoutPerson[] = [];
    if (ref.userId || ref.contactId) {
      const p = await checkoutPerson(db, ref);
      if (p) people.push(p);
    }
    // She may pay with another email than the one we knew: mark that person as well.
    const email = cleanEmail(s.customer_details?.email ?? "");
    if (email) {
      const [{ data: c }, { data: p }] = await Promise.all([
        db
          .from("crm_contacts")
          .select("id,user_id")
          .ilike("email", byEmail(email))
          .limit(1),
        db.from("profiles").select("user_id").ilike("email", byEmail(email)).limit(1),
      ]);
      const contactId = (c?.[0]?.id as string | undefined) ?? null;
      const userId = ((c?.[0]?.user_id ?? p?.[0]?.user_id) as string | undefined) ?? null;
      if ((contactId || userId) && !people.some((x) => x.contactId === contactId))
        people.push({ contactId, userId, email });
    }
    for (const p of people)
      await track(p.userId, "checkout_paid", { contact_id: p.contactId });
  } catch (e) {
    console.error("checkout payment not recorded", (e as Error).message);
  }
}

/** True when this account already has CK Membership. */
export async function isMemberNow(db: Db, userId: string): Promise<boolean> {
  const { data } = await db
    .from("memberships")
    .select("entitlement,status,period_end,cancel_at_period_end")
    .eq("user_id", userId)
    .maybeSingle();
  return resolveMembership(data as MembershipRow | null).entitlement !== "free";
}
