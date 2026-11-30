# Payments (Stripe Checkout, direct)

> **Selling is switched off since 2026-11-03** (`flags.selfServeMembership = false`): studio clients get CK Membership free, given by
> staff. Nothing below runs for new members until the owners switch it back on (and re-check Apple's rules first).

**Decision (2026-10-10):** Phase 1 uses Stripe Checkout directly, not RevenueCat. This avoids a 1% fee on top of Stripe's, and
the `memberships` table is provider-agnostic (`provider`, `source`), so Apple purchases can be added in Phase 2 either through
Apple's server notifications or RevenueCat, without changing any access check. This is the "smallest safe alternative" to guide §3/§10.

## How it works

1. Member opens **Membership** and taps _Continue to secure checkout_ -> `POST /api/stripe/checkout` creates a Stripe Checkout session
   (price comes from `STRIPE_PRICE_ID`, never from the app) tagged with her user id.
2. Stripe takes payment on its own page. Card details never touch CK servers.
3. Stripe calls `POST /api/stripe/webhook` (signature verified). On every relevant event we **re-read the subscription from Stripe**
   and upsert `memberships`, so repeated or out-of-order events cannot corrupt state.
4. Access is computed from `memberships` (`resolveMembership()` in TypeScript and `current_entitlement()` in the database):
   - active/trialing: access until period end
   - cancelled: keeps access until the paid period ends
   - past due: 3 day grace window, then access stops
5. Lifecycle events (`membership_started/cancelled/expired`, `billing_problem`) are queued for Toasted Media CRM and shown to the member as in-app notifications.
6. _Manage billing or cancel_ opens Stripe's customer portal (`POST /api/stripe/portal`).

## New membership price (decided 2026-11-30, not built yet)

- **$200 CAD one-time joining fee + $30 CAD per month**, both **before tax**; tax is added by the buyer's location at
  checkout. This replaces the $31.49 (GST included) price below when the new checkout is built.
- Two coupons for the **joining fee only** (the monthly price never changes): 50% off ($100) and 100% off ($0).
  In Stripe: separate product for the joining fee, coupons limited to that product, duration "once", with promotion
  codes. Not created yet.

## Stripe setup checklist

- Create a product "CK Membership" with a recurring price of **31.49 CAD / month including 5% GST** (the live price); copy the price id to `STRIPE_PRICE_ID`.
- Developers -> Webhooks -> add endpoint `https://<your-domain>/api/stripe/webhook` with events:
  `checkout.session.completed`, `customer.subscription.created|updated|deleted|paused|resumed`, `invoice.paid`, `invoice.payment_failed`.
  Copy the signing secret to `STRIPE_WEBHOOK_SECRET`.
- Settings -> Billing -> Customer portal: enable cancel subscription, update payment method, invoice history.
- Test with Stripe test mode and test card `4242 4242 4242 4242` before going live.
- `STRIPE_SECRET_KEY` is server-only. Never expose it to the browser.

## When a renewal payment fails

1. Stripe tries the card again on its own schedule (set it in Stripe: Settings -> Billing -> Subscriptions and emails -> Manage failed payments; suggested: Smart Retries within 1 week, then **cancel the subscription**). Stripe also emails the member (turn on "Send emails when a payment fails" and "when a card is about to expire").
2. The app keeps the member's access for a **3 day grace** counted from the day she was last paid up to (for example paid to 5 Nov: access to 8 Nov). She sees a "problem with your payment" notice and the Membership page offers "Update payment method".
3. If any retry succeeds, Stripe sends `invoice.paid`, the membership turns active again and access is never interrupted.
4. If not, access ends after the grace window. If Stripe cancels the subscription, access ends then too (never at the end of an unpaid period). She can rejoin from Membership at any time and her progress is kept.

## Manually assigned premium clients

Staff can insert a `memberships` row with `provider = 'manual'`, `entitlement = 'ck_premium'`. Stripe webhooks never overwrite manual rows.
