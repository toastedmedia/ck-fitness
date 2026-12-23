"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  checkoutOffer,
  checkoutUrl,
  cleanEmail,
  normalizePhone,
  promoOf,
} from "@ck/core";
import { recordCheckoutOpened } from "@/lib/checkout";
import { upsertContact } from "@/lib/leads";
import { createAdminSupabase } from "@/lib/supabase/admin";

export type JoinState = { error?: "name" | "email"; name?: string; email?: string };

/** A few saves a minute per visitor (per server instance), against bots filling Leads. */
const hits = new Map<string, number[]>();
function tooMany(ip: string): boolean {
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  list.push(now);
  if (hits.size > 5000) hits.clear();
  hits.set(ip, list);
  return list.length > 5;
}

const str = (f: FormData, k: string, max: number) =>
  String(f.get(k) ?? "")
    .trim()
    .slice(0, max);

/** Saves who is joining as a lead, then opens the Stripe payment page with the email filled in. */
export async function continueToPayment(
  _prev: JoinState,
  formData: FormData,
): Promise<JoinState> {
  const offer = checkoutOffer(str(formData, "o", 20));
  const promo = promoOf(str(formData, "code", 60));
  const name = str(formData, "first_name", 80);
  const typed = str(formData, "email", 200);
  const email = cleanEmail(typed);
  if (!name) return { error: "name", name, email: typed };
  if (!email) return { error: "email", name, email: typed };
  const ip = ((await headers()).get("x-forwarded-for") ?? "").split(",")[0].trim() || "?";
  let contactId: string | null = null;
  // The hidden field is only filled in by bots. They still get the plain payment page.
  if (!str(formData, "website", 100) && !tooMany(ip)) {
    try {
      const db = createAdminSupabase();
      const c = await upsertContact(db, {
        email,
        first_name: name,
        phone: normalizePhone(str(formData, "phone", 40)) ?? "",
        source: offer === "winter" ? "challenge" : "website",
        enquiry: true,
      });
      contactId = c?.id ?? null;
      await recordCheckoutOpened(
        db,
        { contactId, userId: null, email },
        offer,
        "website",
      );
    } catch (e) {
      console.error("join details not saved", (e as Error).message);
    }
  }
  redirect(checkoutUrl(offer, { contactId, email, promo }));
}
