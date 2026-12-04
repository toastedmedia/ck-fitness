# Payments (Stripe Checkout, direct)

> **Since 2026-11-30 CK Membership is sold with Stripe payment links** (email, WhatsApp, website; never inside the
> iPhone app). The in-app Checkout button stays off (`flags.selfServeMembership = false`).

## The complete flow (automatic; nothing to do by hand)

| Step | What happens                                                             | Who does it          | Message to the person                                                                    |
| ---- | ------------------------------------------------------------------------ | -------------------- | ---------------------------------------------------------------------------------------- |
| 1    | They open the payment link and pay                                       | Stripe               | Stripe's confirmation page: use the same email in the app                                |
| 2    | Stripe tells the app (`/api/stripe/webhook`)                             | automatic            |                                                                                          |
| 3    | Receipt email                                                            | app (Resend)         | Amount, tax, receipt link; on joining: sign in or create the account, iPhone app link    |
| 4a   | Account with that email exists: access on at once                        | app                  | In-app welcome note                                                                      |
| 4b   | No account yet: access on within ~5 minutes of signing up and confirming | 5-minute job         | "Welcome to membership" email                                                            |
| 5    | Every month Stripe charges the saved card                                | Stripe               | Receipt email (no reminder before the charge)                                            |
| 6    | Card declined                                                            | Stripe tells the app | One "Your card was declined" email + one text message + in-app note; access stays 3 days |
| 7a   | Paid within the 3 days                                                   | automatic            | Receipt; access carries on                                                               |
| 7b   | Still unpaid after 3 days: subscription cancelled, free plan             | 5-minute job         | "Your membership has ended" with the rejoin price                                        |
| 8    | Member cancels (website Membership -> Manage billing)                    | Stripe portal        | Access to the end of the paid month, then the "ended" email                              |

Every email has a **WhatsApp** button (+1 672-962-2219). In the app: Profile -> Send us a message / WhatsApp us; a new
message emails the support address and is answered in Admin -> Support.

**Stripe's own customer emails are all off** (successful payments, upcoming renewals, expiring cards, failed payments;
checked 2026-11-30), so people get only the app's emails. Keep them off, or people get two. Account setting "all retries
failed" = cancel the subscription.

**A paying member who had access given by hand** is managed by the payment from then on (CK Premium stays by hand).

**Declined text** (`sendDeclinedText`, `DECLINED_SMS` in core): sent through Twilio with the email, at most one a day, only when
Admin -> Text messages is switched on (Twilio keys not added yet, so today only the email goes). SQL 0047 applied 2026-12-04.

## Selling with payment links

| Who           | Link                                           | Charged (before tax)                                    |
| ------------- | ---------------------------------------------- | ------------------------------------------------------- |
| New member    | https://buy.stripe.com/28E3cve5Q2J76WXd2aawo0y | $200 joining fee + $30 a month; promotion codes allowed |
| Former member | https://buy.stripe.com/fZufZh3rc3Nb1CD0foawo0z | $100 rejoin fee + $30 a month                           |

- **Access:** the webhook (and `/api/cron/memberships`, every 5 minutes) matches the payment to the app account with the
  **same email**, or, if the email matches nobody (typed wrong), the **same phone number** (both payment links require a
  phone number since 2026-12-04; any format; skipped if two accounts share the number), stores `user_id` on the Stripe subscription and unlocks CK Membership. Paid before signing up: it unlocks
  within about 5 minutes of the account being created. Only subscriptions of the product "CK Membership" count
  (`MEMBERSHIP_OFFER.productId`), so studio session payments never unlock anything.
- **Failed renewal:** 3 days of access. Then the job **cancels the subscription in Stripe**, the account is on the free plan,
  and rejoining uses the rejoin link. Stripe's own retry settings are account-wide (studio payments too) and were not changed.
- **Cancelled by the member:** access to the end of the paid period; coming back also uses the rejoin link.
- **Former members** see _Rejoin CK Membership_ on the website's Membership page (their account is filled in). A link cannot
  stop someone using the new-member link again, so if a returning member did not pay the rejoin fee, the support email gets
  "Check a rejoin payment".
- **Given by hand** (Admin -> Assign manually) stays until that person pays through a link; then the payment controls it.
- Code: `packages/core/src/offer.ts` (prices, links), `apps/web/src/lib/stripe.ts`, `lib/rejoin.ts`.
- If someone paid with a different email: in Stripe open the subscription and add metadata `user_id` (their id from the
  Admin user page address), or change the customer's email to the app email.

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

## Prices in Stripe (set up 2026-11-30)

Account CHARDIKALA FITNESS AND PERFORMANCE INC. Product "CK Membership" ($30.00 CAD monthly; the old $31.49 price is unused),
"CK Membership joining fee" ($200.00), "CK Membership rejoin fee" ($100.00), all before tax. Coupons "Half off joining fee"
and "Free joining fee": joining fee only, once, no expiry or use limit (codes are in Stripe, not in the repo). Tax: Canada
GST/HST registration in Stripe Tax, automatic tax on both links; product category "General - Electronically Supplied
Services" (**accountant to confirm**). Older unrestricted codes in the account also work on the new-member link until they
are switched off.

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
