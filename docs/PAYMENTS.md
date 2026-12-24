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

**Price since 2026-12-24 (owner decision; from 2026-12-08 the first payment was $199.99 + $49.99):** $199.99 joining fee, which covers the first month (30 days), then $49.99 a month for 6 months, then $29.99 a
month for good. All before GST; Stripe adds GST (HST in provinces that charge it) at checkout. Returning members pay the same.

| Who                    | Link                                           | Charged (before GST)                                                                                         |
| ---------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Everyone (new or back) | https://buy.stripe.com/28E3cve5Q2J76WXd2aawo0y | $199.99 today, first $49.99 after 30 days, $49.99 a month for 6 months, then $29.99; promotion codes allowed |
| Old rejoin link ($100) | https://buy.stripe.com/fZufZh3rc3Nb1CD0foawo0z | **Switched off 2026-12-06**; its page points to the link above                                               |

**Joining-fee codes** (the joining fee only, once, no expiry or limit): **CKHALF7K4** = 50% off (about $100 instead of $199.99),
**CKFREE9R2** = joining fee free. Older account-wide coupons ($20 off 3 months, $25 off 2 months, $50 off once) also still
work on the link; switch their codes off in Stripe if they should not.

**How $49.99 becomes $29.99 (automatic):** a payment link can only start a subscription on one price, so it starts on the $49.99 price, with 30 days free (the link's trial setting; the joining fee covers them).
The first time the app sees the subscription (webhook, or the 5-minute job as a safety net) `ensureIntroSchedule` in
`lib/stripe.ts` gives it a Stripe **subscription schedule**: free until day 30, then $49.99 for 6 months, then $29.99 with no
end, then the schedule releases the subscription. GST stays on (automatic tax in every phase), no proration. A subscription
that already has a schedule, or is not on the $49.99 price (or the old $49 one), is left alone. Visible in Stripe -> the subscription -> Schedule.

- **Access:** the webhook (and `/api/cron/memberships`, every 5 minutes) matches the payment to the app account with the
  **same email**, or, if the email matches nobody (typed wrong), the **same phone number** (both payment links require a
  phone number since 2026-12-04; any format; skipped if two accounts share the number), stores `user_id` on the Stripe subscription and unlocks CK Membership. Paid before signing up: it unlocks
  within about 5 minutes of the account being created. Only subscriptions of the product "CK Membership" count
  (`MEMBERSHIP_OFFER.productId`), so studio session payments never unlock anything.
- **Failed renewal:** 3 days of access. Then the job **cancels the subscription in Stripe**, the account is on the free plan,
  and rejoining uses the rejoin link. Stripe's own retry settings are account-wide (studio payments too) and were not changed.
- **Cancelled by the member:** access to the end of the paid period; coming back also uses the rejoin link.
- **Former members** see _Rejoin CK Membership_ on the website's Membership page (the same link, their account filled in).
  There is no rejoin fee any more, so the old "Check a rejoin payment" email is gone.
- **Given by hand** (Admin -> Assign manually) stays until that person pays through a link; then the payment controls it.
- Code: `packages/core/src/offer.ts` (prices, price ids, link, `MEMBERSHIP_PRICE_LINE`, `memberKind`), `apps/web/src/lib/stripe.ts`
  (`ensureIntroSchedule`, `membershipRevenue`).
- If someone paid with a different email: in Stripe open the subscription and add metadata `user_id` (their id from the
  Admin user page address), or change the customer's email to the app email.

**Decision (2026-10-10):** Phase 1 uses Stripe Checkout directly, not RevenueCat. This avoids a 1% fee on top of Stripe's, and
the `memberships` table is provider-agnostic (`provider`, `source`), so Apple purchases can be added in Phase 2 either through
Apple's server notifications or RevenueCat, without changing any access check. This is the "smallest safe alternative" to guide §3/§10.

## The join address (2026-12-23)

Send people to **`https://app.chardikalafitness.com/membership/join`** (Winter Challenge: add `?o=winter`), not to the
Stripe address. It records who opened checkout, then opens the same Stripe payment link with the email filled in.

- Signed in, or coming from a button in our emails: straight to Stripe.
- Anyone else: a short page asks for first name and email (phone optional), or **Skip and go to payment**. They become a lead.
- Email buttons that hold the Stripe link are turned into a personal join link when the email is sent.
- Saved as the events `checkout_opened` and `checkout_paid`, and as a line on the lead. Admin -> Today -> **Contact today**
  shows the people who opened it and did not pay.
- Prices, codes and the Stripe links are unchanged. Raw Stripe links still work but we cannot tell who opened them, and
  checkouts opened before this change cannot be traced to a person.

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

Account CHARDIKALA FITNESS AND PERFORMANCE INC. Product "CK Membership" (`prod_VR0kCE7DSr1suw`) with **$49.99 CAD monthly** (`price_1UkXIyElrvZ8ClXgTVlLakYM`, first 6 months, 2026-12-08) and **$29.99 CAD monthly** (`price_1UkXJGElrvZ8ClXgtpqHFiZd`, after, 2026-12-08), joining fee **$199.99** (`price_1UkXJzElrvZ8ClXgyGtuYuel`); older, no longer on the link: **$49.00 CAD monthly**
(`price_1UjkSEElrvZ8ClXgEzlLTrqI`, first 6 months, added 2026-12-06) and **$30.00 CAD monthly** (`price_1UhZqiElrvZ8ClXgPfwcqBHW`,
from month 7); the old $31.49 default price is unused (only the switched-off in-app checkout would read `STRIPE_PRICE_ID`).
"CK Membership joining fee" ($200.00) and "CK Membership rejoin fee" ($100.00, no longer sold), all tax exclusive. Coupons "Half off joining fee"
and "Free joining fee": joining fee only, once, no expiry or use limit (codes are in Stripe, not in the repo). Tax: Canada
GST/HST registration in Stripe Tax, automatic tax on both links; product category "General - Electronically Supplied
Services" (**accountant to confirm**). Older unrestricted codes in the account also work on the new-member link until they
are switched off.

## Stripe setup checklist

- Product "CK Membership" needs two monthly CAD prices, tax exclusive: $49.99 (6 months) and $29.99 (after). Their ids live in `packages/core/src/offer.ts` (override with `STRIPE_INTRO_PRICE_ID` / `STRIPE_MONTHLY_PRICE_ID`). Add the event `subscription_schedule.*` only if you want schedule changes logged; the app does not need it.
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

## Paying, complimentary and test members (2026-12-06)

Admin -> Money -> Payments and Admin -> KPIs split members three ways (`memberKind` in core, column
`memberships.manual_kind`, SQL 0052 applied 2026-12-06):

- **Paying:** a Stripe subscription (including the 3-day grace). Counts in revenue.
- **Complimentary:** given by hand (studio client, gift). Counts as a member, $0 revenue. Every hand-given membership was set
  to this on 2026-12-06 (32 people).
- **Paid in cash or e-transfer:** given by hand with Type "Paid member" and a monthly amount (SQL 0053 `manual_monthly`). Counts as paying and in revenue; never ends on its own.
- **Test or internal:** given by hand to your own or test accounts. Left out of every member count.

Set it on the person's page: Overview -> Assign manually -> Type. **Monthly revenue** is read live from Stripe: every active
or in-grace CK Membership subscription at the price it is charged this month ($49.99 or $29.99), before GST. People in their first month count as $0.

## Manually assigned premium clients

Staff can insert a `memberships` row with `provider = 'manual'`, `entitlement = 'ck_premium'`. Stripe webhooks never overwrite manual rows.

**Prices shown with small cents (2026-12-08):** pages and emails show $199.99 as $199 with a small raised .99 (`PriceText` component on the web, `smallCentsHtml` in emails; `packages/core/src/price-text.ts`). The same payment link was edited in Stripe (its URL did not change). Nobody was on the old $49 / $30 prices.
