# Deploy runbook

> **Website addresses:** chardikalafitness.com must point at Vercel in Hostinger DNS (A `@` = `216.150.1.1`, `www`
> CNAME `cc145c38676a2a1f.vercel-dns-016.com`, set 2026-12-01). If it points at Hostinger, `/links`, `/consult` and the Instagram short links stop working. Pages are
> listed in `apps/web/src/middleware.ts`; add every new website page there.

## First-time setup (staging)

1. Create the Supabase org "CK Fitness" and a **staging** project (Canada Central).
2. Apply every migration: `supabase link --project-ref <ref>` then `supabase db push`, or paste `supabase/all-migrations.sql` into the SQL editor.
   `supabase/seed.sql` adds sample trainings (test projects only).
3. Supabase -> Authentication -> URL configuration: Site URL = your staging URL; add `<staging-url>/auth/callback` to Redirect URLs.
4. Supabase -> Authentication -> SMTP: use Resend (host `smtp.resend.com`, user `resend`, password = Resend API key, sender `no-reply@chardikalafitness.com`).
   Customise the confirm-email and reset-password templates to plain, friendly English.
5. Vercel: import `toastedmedia/ck-fitness`, **Root Directory = `apps/web`**, framework Next.js. Add env vars from `apps/web/.env.example`.
   Node version 22. `apps/web/vercel.json` defines all the scheduled jobs. Set `CRON_SECRET` to a long random string.
   Optional web push: run `npx web-push generate-vapid-keys`, then set `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (for example `mailto:support@chardikalafitness.com`). Without them, push is hidden and skipped.
6. Stripe: follow `docs/PAYMENTS.md` (test mode first). Point the webhook at `<url>/api/stripe/webhook`.
7. Cloudflare R2 video and streaming: follow `docs/STORAGE.md`.
8. Create the QA accounts: `node scripts/create-test-users.mjs --staging` (see script header), then run `docs/QA_CHECKLIST.md`.
9. Make Kv and Chanveer owners (see `docs/ADMIN.md`).

## Production

Since 2026-11-29 the live app (App Store 1.0 and app.chardikalafitness.com) runs on the Supabase project first created as
"staging"; it holds the real members. Do not create a second project without planning the move of logins, photos and data.

1. **Upgrade the Supabase organisation to Pro** (daily backups).
2. Keep Vercel billing paid (an unpaid invoice can take the website and app offline).
3. Before selling again: lawyer-approved Privacy/Terms, Stripe settings and a real payment test with refund.
4. Add Sentry (DSN) and confirm an error arrives.

## Every release

`npm run check` must pass on Node 22 (format, lint, types, tests including the database tests, production build), and GitHub Actions CI
must be green after the push. Vercel deploys `main` automatically. iPhone releases: `docs/IPHONE_RELEASE.md`.
Database changes only ever go in a new file in `supabase/migrations`; apply to staging, test, then production.

## Rollback

Vercel -> Deployments -> promote the previous deployment. Migrations are forward-only: fix forward with a new migration.

## Setting up the database without any command line

Open Supabase -> SQL Editor -> New query, paste the whole of `supabase/all-migrations.sql`, and run it once on the new project.
It is every migration joined in order (without the unmerged 0030). Add each new migration to the end of that file and a row to
`supabase/check-migrations.sql`. Never run `supabase/seed.sql` on the live project.
