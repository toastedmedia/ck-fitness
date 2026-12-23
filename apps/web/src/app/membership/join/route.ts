import { NextResponse, type NextRequest } from "next/server";
import { checkoutOffer, checkoutUrl, isLinkBot, promoOf } from "@ck/core";
import { checkoutPerson, isMemberNow, recordCheckoutOpened } from "@/lib/checkout";
import { verifyJoin } from "@/lib/email/tracking";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const go = (url: string | URL) =>
  NextResponse.redirect(url, { status: 302, headers: { "cache-control": "no-store" } });

/** Link checkers ask for the headers only: nothing to record. */
export function HEAD() {
  return new NextResponse(null, { status: 200 });
}

/**
 * Every "Join" button comes here first. Someone we know (signed in, or from a link in our email)
 * goes straight on to Stripe; anyone else gives a name and email on the next page. Inside the phone
 * app nothing is sold, so without an email link it only shows the plain Membership page.
 */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const offer = checkoutOffer(q.get("o"));
  const promo = promoOf(q.get("code"));
  const ua = request.headers.get("user-agent");
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? request.url;
  if (isLinkBot(ua)) return go(checkoutUrl(offer, { promo }));

  try {
    const sent = verifyJoin(q);
    const {
      data: { user },
    } = await (await createServerSupabase()).auth.getUser();
    if (!sent && ua!.includes("CKFitnessApp")) return go(new URL("/membership", base));
    const db = createAdminSupabase();
    if (user && offer === "membership" && (await isMemberNow(db, user.id)))
      return go(new URL("/membership", base)); // Already a member: never charge twice.

    if (user || sent) {
      const who = await checkoutPerson(
        db,
        user
          ? { userId: user.id }
          : sent!.kind === "member"
            ? { userId: sent!.id }
            : { contactId: sent!.id },
      );
      if (who) {
        await recordCheckoutOpened(db, who, offer, sent ? "email" : "signed_in");
        // An emailed link can be forwarded, so only a signed-in account is put on the payment.
        return go(
          checkoutUrl(offer, {
            userId: user?.id,
            contactId: who.contactId,
            email: user?.email ?? who.email,
            promo,
          }),
        );
      }
    }
  } catch (e) {
    // Paying matters more than knowing who: open Stripe anyway.
    console.error("join link failed", (e as Error).message);
    return go(checkoutUrl(offer, { promo }));
  }
  const next = new URL("/membership/join/details", base);
  next.searchParams.set("o", offer);
  if (promo) next.searchParams.set("code", promo);
  return go(next);
}
