import Link from "next/link";
import { memberAccessHref } from "@/components/app/MemberAccessBar";
import { Cap, Card } from "@/components/app/ui";
import { flags } from "@/lib/flags";
import { isNativeApp } from "@/lib/native";
import { PriceText } from "@/components/ui/PriceText";

/** Only benefits that exist today are listed. Billing terms are never hidden. */
export async function Paywall({
  price,
  showCta = true,
  program,
  title = "This training is for members",
}: {
  price: string;
  showCta?: boolean;
  /** The training she is looking at, passed along with her question. */
  program?: string;
  /** Heading of the locked card (meal plans use their own). */
  title?: string;
}) {
  if ((await isNativeApp()) || !flags.selfServeMembership) {
    return (
      <Card className="border-2 border-accent bg-page">
        <Cap>CK Membership</Cap>
        <h2 className="mt-1 text-[15px] font-bold text-brand">{title}</h2>
        <p className="mt-1 text-xs">
          Would you like to know how to become a member? Send our team a message and we
          will get back to you.
        </p>
        <Link
          href={memberAccessHref(program)}
          className="mt-3 inline-flex min-h-12 w-full items-center justify-center rounded-button bg-accent px-5 text-sm font-bold text-on-accent"
        >
          Ask about member access
        </Link>
        <p className="mt-2 text-[11px] text-muted">
          Already a member? Make sure you are signed in with your member email.
        </p>
      </Card>
    );
  }
  return (
    <Card className="bg-page">
      <Cap>CK Membership</Cap>
      <h2 className="mt-1 text-[15px] font-bold text-brand">
        Unlock the complete Chardikala Fitness experience
      </h2>
      <ul className="mt-2 flex flex-col gap-1 text-xs">
        {[
          "Full training library",
          "Structured paths with weekly guidance",
          "Member accountability and weekly summary",
          "Early access to new trainings",
        ].map((b) => (
          <li key={b} className="flex gap-2">
            <span aria-hidden="true" className="text-success">
              ✓
            </span>
            {b}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-lg font-extrabold text-brand">
        <PriceText>{price}</PriceText>
      </p>
      <p className="text-[10.5px] text-muted">
        Renews monthly until you cancel. Cancel any time in Profile. Access continues to
        the end of the paid period.
      </p>
      {showCta ? (
        <Link
          href="/membership"
          className="mt-3 inline-flex min-h-11 items-center rounded-button bg-accent px-5 text-xs font-bold text-on-accent"
        >
          Become a member
        </Link>
      ) : null}
    </Card>
  );
}
