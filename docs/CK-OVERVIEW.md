# Chardikala Fitness: platform overview

For anyone new to the business or the product: owners, coaches, partners. How to use each part is in `CK-BLUEPRINT.md`.
Current status and decisions are in `../CLAUDE.md`; the full feature list is in `../FEATURES.md`. Updated 2026-11-29.

## The business

Chardikala Fitness & Performance (CK Fitness) is an in-person strength and performance studio in Surrey, BC, run by Kv and
Chanveer. The main paid service is in-person studio training (usually one or two sessions a week). Much of the work is with women,
including core and pelvic-floor foundations and pregnancy or postpartum safety.

## What the platform is for

1. **Bring people in:** the website, a free 15-minute consultation booking, ads and a free app.
2. **Look after them:** training videos, a simple daily routine, check-ins and reminders between studio sessions.
3. **Follow up:** a built-in lead pipeline, calendar, email and coach messages, so nobody is forgotten.

## The pieces

| Piece                           | Where                                                                        | Who uses it               |
| ------------------------------- | ---------------------------------------------------------------------------- | ------------------------- |
| iPhone app "Chardikala Fitness" | [App Store](https://apps.apple.com/app/chardikala-fitness/id6822478487)      | Members                   |
| Web app                         | app.chardikalafitness.com (can be added to a home screen)                    | Members, Android users    |
| Website                         | chardikalafitness.com (Winter Challenge), `/consult` (book a call), `/links` | Public                    |
| Admin                           | app.chardikalafitness.com/admin                                              | Owners, coaches and staff |

## Who gets what

| Person                                                     | Gets                                                                                                   |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Anyone with a free account                                 | The free trainings, Home routine and CK Score, check-ins, progress, meal plans, notifications, support |
| Studio client (CK Membership, given by staff at no charge) | Everything free plus the Member Library trainings                                                      |
| Premium or coaching client                                 | Also coach-only trainings                                                                              |
| Buyer of one training (for example a challenge)            | Only that training, given by staff                                                                     |

Nothing is sold inside the app. Since 2026-11-30 CK Membership can be bought through Stripe payment links ($200 joining fee, $30 a month, plus tax; $100 to rejoin) sent by email or WhatsApp.
The Winter Challenge is sold separately on the website through Stripe.

## Status (2026-12-02)

- **Live:** app 1.0 on the App Store, web app, website, consultation booking (weekday evenings), leads CRM, emails (with daily sending and results for lead lists, 2026-11-30).
- **Released 2026-11-30:** 1.0.1, phone notifications.
- **Tested, next in line:** 1.0.2, Apple Health steps and weight.
- **Built but switched off:** Community; CK Nutrition with AI meal scanner (calories, protein, carbs, fat per food with grams, made by the Claude API; being tested) and food barcode scanner; the in-app checkout button; welcome texts.
- **New 2026-12-02:** **Ask Coach**, an AI coach inside the app for CK Members (knows every CK training, the member's progress, BMI and women's health; learns from feedback with the owners approving). On for owners, admins and coaches; the owners switch it on for members in Admin -> Ask Coach.
- **Android:** a test app is built automatically on GitHub and can be downloaded from Admin -> Android test app (no push notifications on Android yet). The Google Play store app still needs a Google Play account.

## What it runs on

| Job                      | Service                                                                    |
| ------------------------ | -------------------------------------------------------------------------- |
| Hosting                  | Vercel (every change pushed to GitHub `toastedmedia/ck-fitness` goes live) |
| Logins, database, photos | Supabase (needs the Pro plan for backups)                                  |
| Training videos          | Cloudflare R2, with smooth-streaming versions made automatically           |
| Email                    | Resend                                                                     |
| iPhone builds            | Codemagic; releases through App Store Connect                              |
| Notifications and Health | Apple push and Apple Health                                                |
| Calendar                 | Google Calendar (two-way, once the coach connects it)                      |
| Payments                 | Stripe                                                                     |
| Ads and measurement      | Meta, Google Analytics 4 (website only, never inside the app)              |

## Principles

- Members' health information is private to them and authorised CK coaching staff; every staff view is logged.
- Marketing email only with permission (Canada's anti-spam law), always with unsubscribe.
- Adults 18+. Not medical advice.
- Keep Home simple.
