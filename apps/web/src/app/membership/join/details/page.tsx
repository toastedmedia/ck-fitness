import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CHECKOUT_OFFERS, checkoutOffer, checkoutUrl, promoOf } from "@ck/core";
import { AuthShell } from "@/components/AuthShell";
import { isNativeApp } from "@/lib/native";
import { JoinForm } from "./JoinForm";

export const metadata: Metadata = { title: "Join", robots: { index: false } };

/** The one short step before Stripe for someone we do not know yet. Never shown in the phone app. */
export default async function JoinDetailsPage({
  searchParams,
}: {
  searchParams: Promise<{ o?: string; code?: string }>;
}) {
  if (await isNativeApp()) redirect("/membership");
  const sp = await searchParams;
  const offer = checkoutOffer(sp.o);
  const promo = promoOf(sp.code);
  return (
    <AuthShell
      title={`Join ${CHECKOUT_OFFERS[offer].label}`}
      intro="Tell us who is joining. Next is the secure Stripe payment page, where you see the full price before you pay."
    >
      <JoinForm offer={offer} promo={promo} />
      <p className="mt-4 text-sm text-muted">
        We save these details so our team can set up your access and contact you about
        joining. See our{" "}
        <Link href="/privacy" className="underline">
          Privacy Policy
        </Link>
        .
      </p>
      <p className="mt-2 text-sm">
        <a
          href={checkoutUrl(offer, { promo })}
          className="inline-flex min-h-11 items-center font-semibold text-brand underline"
        >
          Skip and go to payment
        </a>
      </p>
    </AuthShell>
  );
}
