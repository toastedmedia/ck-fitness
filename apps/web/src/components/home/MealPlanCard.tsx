import Link from "next/link";
import { Card, Cap } from "@/components/app/ui";

/**
 * A small card that opens the member's meal plan. `title` is the live plan, if there is one.
 * Meal plans are for CK Members only: free accounts see the card with a lock (no price, no buy
 * link), and the page explains how to ask about member access.
 */
export function MealPlanCard({
  title,
  diet,
  locked = false,
}: {
  title: string | null;
  diet?: string;
  locked?: boolean;
}) {
  if (locked) {
    return (
      <Card>
        <div className="flex items-center justify-between gap-2">
          <Cap>Meal plan</Cap>
          <span className="inline-flex items-center gap-1 rounded-full bg-page px-2 py-0.5 text-[11px] font-bold text-brand">
            <span aria-hidden="true">🔒</span> Members only
          </span>
        </div>
        <p className="mt-1 text-sm font-bold text-brand">
          Weekly meal plans from your coach
        </p>
        <p className="text-xs text-muted">
          Vegetarian and non-vegetarian plans with portion sizes are part of CK
          Membership.
        </p>
        <Link
          href="/accountability/diet"
          className="mt-2 inline-flex min-h-11 items-center rounded-button border-2 border-line px-4 text-xs font-bold text-brand"
        >
          See how to get it
        </Link>
      </Card>
    );
  }
  return (
    <Card>
      <Cap>Meal plan</Cap>
      <p className="mt-1 text-sm font-bold text-brand">
        {title ?? "See what to eat each week"}
      </p>
      <p className="text-xs text-muted">
        {title
          ? `${diet ?? ""} plan with portion sizes.`.trim()
          : "Vegetarian and non-vegetarian plans from your coach."}
      </p>
      <Link
        href="/accountability/diet"
        className="mt-2 inline-flex min-h-11 items-center rounded-button border-2 border-line px-4 text-xs font-bold text-brand"
      >
        Open meal plan
      </Link>
    </Card>
  );
}
