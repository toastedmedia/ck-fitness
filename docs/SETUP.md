# Setup (staging + local)

Everything Kv and Chanveer need so the project does not depend on one developer.

## Accounts to create (Milestone 1A needs only the first two)

| Service                                                        | Needed for                                | Milestone     |
| -------------------------------------------------------------- | ----------------------------------------- | ------------- |
| GitHub (org `toastedmedia`)                                    | Code hosting, Vercel auto-deploy          | 1A            |
| Supabase (one **staging** project, one **production** project) | Database, logins, files                   | 1A            |
| Vercel                                                         | Hosting (preview + production)            | 1A            |
| Stripe (direct, no RevenueCat)                                 | Membership (built, selling switched off)  | done          |
| Apple Developer + App Store Connect + Codemagic                | iPhone app, push key, HealthKit           | done          |
| Twilio                                                         | Welcome and missed-workout texts          | owners        |
| Toasted Media CRM API token                                    | Lifecycle sync                            | 1F            |
| Sentry                                                         | Error monitoring                          | 1G            |
| Support inbox + domain                                         | Support email, legal pages                | before launch |
| Resend                                                         | All app emails                            | done          |
| Cloudflare R2                                                  | Video storage (replaced Stream)           | done          |
| Meta (ad account CK Fitness, Pixel) + Google Analytics 4       | Ads tracking (`docs/TRACKING.md`)         | done          |
| Google Cloud project "Chardikala Fitness" (OAuth client)       | Two-way Google Calendar for consultations | done          |

## Local development

```bash
nvm use            # Node 22
npm install
cp apps/web/.env.example apps/web/.env.local   # then fill in staging values
npm run dev        # http://localhost:3000
npm run check      # format, lint, types, tests, production build
```

## Database

Migrations live in `supabase/migrations`. Apply to staging with
`supabase link --project-ref <staging-ref>` then `supabase db push`.
Never edit production tables by hand; add a new migration. `seed.sql` is for
development/staging only.

## Environment variables

See `apps/web/.env.example` (every variable the app reads, with what it is for). `NEXT_PUBLIC_*` values are visible in the browser.
Everything else is server-only and must be set in Vercel (not committed).

## More

- Full deploy steps: `docs/DEPLOY.md`
- Payments: `docs/PAYMENTS.md` · Video and files: `docs/STORAGE.md` · CRM: `docs/TOASTED_MEDIA_CRM.md`
- Admin guide and making yourselves owners: `docs/ADMIN.md` · QA: `docs/QA_CHECKLIST.md`
- What it all is: `docs/CK-OVERVIEW.md` · How to use it (training): `docs/CK-BLUEPRINT.md` · iPhone releases: `docs/IPHONE_RELEASE.md`
