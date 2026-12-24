# Admin portal guide

The admin portal lives at `/admin` (404 for anyone who is not staff). Staff roles are read from the database on the server
for every request. Nothing sent by the browser can grant access.

## First owner (Kv and Chanveer)

After each of you has signed up through the normal app, run this once in the Supabase SQL editor (staging, then production):

```sql
insert into public.staff_roles (user_id, role)
select id, 'owner' from auth.users where email in ('KV_EMAIL_HERE', 'CHANVEER_EMAIL_HERE')
on conflict do nothing;
```

Further staff are managed in **Admin -> Users -> (member) -> Staff roles**, owners only. The system refuses to remove the last owner.

## Roles

| Role            | Can do                                                                                      |
| --------------- | ------------------------------------------------------------------------------------------- |
| owner           | Everything, including staff roles                                                           |
| admin           | Users, content, announcements, CRM sync, settings, audit log. Cannot change owner access    |
| content_manager | Create, edit, preview, publish programs and lessons                                         |
| coach           | View programs, at-risk members, support requests                                            |
| support         | View support requests and basic member info. Never sees body measurements or safety answers |

## Knowledge base and Assistant learning

- **Knowledge base** (bottom of the menu, all staff): step-by-step guides. **How this works** at the top of a page opens the
  guide for that page. Owners and admins: **Write a guide**, or open one and press **Edit**; your version replaces the one
  that came with Admin. Needs SQL 0055 (without it the shipped guides still work, but nothing can be saved).
- **Settings -> Assistant -> Learning** (owners and admins): approve or dismiss corrections from **Not right**, turn questions
  without an answer into guides, see the helpful score and the Monday look-back, or press **Look back now**.
- Coaches, support and content managers can ask the Assistant how to do things. It gives them guides only: no member
  information, no messages.

## Publishing a program

Create draft -> add weeks and lessons (upload the video, instructions, PDF) -> **Preview as Free** and **Preview as Member** -> **Check and publish**
(the system lists anything missing in plain English) -> optionally tell members who opted in. **Unpublish** hides it immediately.

## Video

Upload the video in the lesson editor (**Choose video**; big files go up in pieces and resume after a pause). After the upload the
app prepares smooth-streaming versions (or press **Prepare now** in the lesson's video box; see `docs/STORAGE.md`). Set the
training or lesson Access to Member so playback requires a signed link. Keep your own master copy of every video.

**Admin -> Content -> Video streaming** shows every video in one place after you upload one or twenty, or clone a training:
Ready, Converting now, Waiting to start, Not prepared yet, Failed (with the reason) or Stuck. The page refreshes by itself every
30 seconds while something is converting. Use **Try again** on a failed or stuck video, or **Prepare every video that is not
ready** at the top. A cloned lesson uses the same video file, so it appears under the same row and needs no new conversion.

## Phone notifications

Everything that appears in a member's notification bell also reaches their iPhone (app 1.0.1+, after they tap Allow) and any browser
where they switched push on. To message one person: Users -> name -> Overview -> **Send message** (also on Accountability). It
arrives as "A message from your CK coach". Marketing is never sent as a notification.

## Daily operations

- **Dashboard**: members, activity, at-risk, open help requests, billing problems.
- **Accountability -> Call today**: who to phone (no workout for 3+ days or a missed planned workout). Tap the number to call, then
  pick what happened (Talked, Left voicemail, No answer, Wrong number), add a short note and press **Save call**, so nobody calls the
  same person twice. People you reached disappear for 7 days. Numbers marked "check this number" have no country code: ask the
  member for the right one and fix it on her Admin page.
- **Support**: reply in the app (the member is notified), set status, assign to yourself.
- **CRM sync**: see what was sent to Toasted Media CRM, retry failures, run a sync on demand.
- **Audit log**: who changed access, publishing, roles and settings.

## Selling CK Membership (payment links)

Send the link by email or WhatsApp (both links and the whole flow are in `docs/PAYMENTS.md`). Receipts, access, the
declined-card email and the 3-day cut-off are automatic. Tell the buyer to **use the same
email as in the app**: access switches on by itself within a few minutes, and switches off if a monthly payment is still
unpaid after 3 days. Former members use the same link (same price; the old $100 rejoin link is switched off). Price (since 2026-12-24): $199.99 joining fee, which covers the first month (30 days), then $49.99 a month for 6 months, then $29.99 a month, plus GST. Never put a payment link inside the iPhone app (including support
replies, announcements or banners shown in the app).

## Giving someone a training or CK Membership

- **They bought one training** (for example a one-off program): open the person (Users -> name) -> Trainings tab -> Give access to a training -> pick the training -> What to give: **This training only** -> Give access. Only that training opens; every other member training stays locked. The same works from the training itself (Add a member to this training, by email), from + Add member, and from Import CSV.
- **Studio client (all member trainings):** on the person's page use Assign manually -> Member, or Give access with What to give: **CK Membership**. For many people at once: Users -> tick them -> pick a training -> CK Membership -> Give access.
- **Take it away:** one training: Trainings tab -> Remove access on that training. CK Membership: Overview -> Assign manually -> None.
- The Trainings tab shows "This training only" on trainings given one at a time.
- **A training you sell on its own** (CK Members should NOT get it): Admin -> Trainings -> the training -> Details -> **Who can
  see this training: Visible to selected members only** -> Save. Then open **Selected members** (left menu of the training) and
  add the people: pick a name/email from the list of everyone who signed up, or paste email addresses (one per line or with
  commas, up to 100 at once) -> Give access. The list shows everyone who has it, each with **Remove**. Nobody else sees the
  training (no card, not even locked), CK Members included; its "New training" announcement goes only to them.
  **Visible to all members** (the default) works as before: the Access level decides (Member = every CK Member).
- There is no visibility box on weeks any more: one choice per training. To hide a week's lessons use its menu -> Move all to
  draft; Publish all lessons shows them again. A phase marked Hidden has **Show this phase** in its menu.

## Emails for a training (welcome email and announcements)

Admin -> Trainings -> the training -> **Emails** (owners and admins; needs SQL 0035).

- **Welcome email:** write the subject, heading and message (`{{name}}` = first name, `{{training}}` = the training's name;
  a "Start the training" button and the cover picture are added). Press **Save welcome email**, then **Send a test to me**.
  **Send to the N people who have not had it** sends it once to everyone given the training. Tick **Send it automatically** so
  everyone you add later gets it the moment you give access (only while the training is published). On **Selected members**
  each person shows "Welcome email sent <date>" or "No welcome email yet", with a one-click button for the ones missing it.
- **Announce this training:** send to the people given it, all CK Members, all free members or everyone, with an optional note
  in the app (bell). Test to yourself first, tick "I am sure", then **Send announcement**. Only members who signed up themselves
  and kept Email and "New trainings and content" on receive it (unsubscribe link included); big lists finish in the background
  within minutes. Past announcements are listed there and under Admin -> Emails.

## Email a group (for example everyone who does or does not have a training)

Admin -> Emails -> **Create email** (or a training -> Emails -> "Email people who have this training" / "who do NOT have it").
Under **Who gets it** choose the plan, a tag, and **Training: Has access to / Does NOT have access to** a training. **Send it as**
"Training and app news" (members who kept "New trainings and content" on; most members) or "Offers and promotions" (only members
who turned on Offers and news). The box shows **This goes to N people** and **See who** while you type. Save the draft, send a
test to yourself, then send.

## Leads and consultation calendar (our own CRM)

**Admin -> Leads** is the pipeline: every person who booked a consultation or contacted us, in columns New lead, Contacted,
Consult booked, Consult done, Client and Lost. On the phone, swipe sideways between columns. Drag a card to another column to
change its stage (it saves at once). Click a name to open the lead in a popup over the board (Escape or Close returns to the
board): Call, WhatsApp, Email, stage, notes (pick Note, Call, WhatsApp, Email or Met in person first), follow-ups with a due
date, tags (type a new tag name to create it), details, and **Book a consultation** right there: pick a day (free times,
existing bookings and blocked time are shown), tap a time or choose "Another time", then Book. On a phone, open the lead and
use Stage instead of dragging. Add people from Instagram, WhatsApp or walk-ins with **+ Add contact**.

**Admin -> Calendar** lists the consultations by day. Use Done or No-show after the call, Move to change the time (they get
an email) or Cancel. **+ Add a booking** books anyone at any time that is not already taken.

**First-time setup (Calendar -> Hours and settings):**

1. Add the weekly hours (tick the days, pick From and To, Add hours; add a second block for the same day if needed).
2. Check the length (15 minutes), notice (2 hours) and days ahead (21), and put both owners' emails in "Email these people".
3. Add any days off.
4. Tick **Take bookings on the website** and save. chardikalafitness.com/consult now shows our own picker instead of the
   old Toasted Media calendar (untick to go back).
5. Make a test booking on the website with your own email, check the emails, then cancel it from the link in the email.
6. Google Calendar: copy the private address at the bottom, then in Google Calendar on a computer choose Other calendars ->
   \+ -> From URL, paste and Add calendar. Bookings then show in your Google Calendar on the phone too (Google refreshes it
   every few hours; the new-booking email has an "Add to Google Calendar" link for instant adding).

People who book get a confirmation email, a reminder the day before and one about an hour before, and a page to move or
cancel. Every booking is reported to Meta (Schedule) and Google Analytics for the ads.

### Import your leads (for example from Go High Level)

1. In Go High Level: Contacts -> select all -> Export (all columns), save the CSV.
2. Admin -> Leads -> **Import CSV** -> choose the file. Check the preview (how many, how many phone-only, do-not-disturb).
3. Type the tags everyone should get (for example `GHL import Dec 2026`), and keep "their own tags from the file" ticked.
4. Pick where they came from, the stage, and **may we email them** (Canada's anti-spam law: only "they agreed" never
   expires; clients 2 years, enquiries 6 months; "not sure" = never emailed until you record permission).
5. Leave "start matching automations" off for an old list. Import. Running the same file again only updates people.

Change tags later: List view -> tick people (or "All N shown by the filter") -> Add tag / Remove tag / Move to stage.
Export: Leads -> Export CSV (with a tag filter on, only that tag).

### Email leads and automations

- One-off email: Admin -> Emails -> Create email -> Who gets it -> **Leads** -> tick the tags (and any to leave out).
  The count shows only people we may email. Or filter Leads by a tag and click "Email the leads tagged ...".
- Automations: Messages -> Email -> **Automations** -> New: choose when it starts (tag added, stage, new lead, booked), write up to
  10 emails with the days between them (each can have a **Picture or GIF**, up to 2 MB), tick On, save.
  "Preview this email" shows the saved version. "Send email 1 to me" tests it. Emails go out every 15 minutes.
- Every email has an unsubscribe link; unsubscribed people and people without permission are skipped automatically.

### Send a big list a little at a time, and see the results (needs SQL 0039)

1. Admin -> Settings -> **Studio mailing address**: type it once. It is shown at the bottom of marketing emails
   (Canada's anti-spam law asks for a postal address).
2. Create email -> Who gets it -> **Leads** -> tick the tags. **Have they joined the app?** picks everyone, only
   those who have NOT joined (use this for reminders) or only those who have. It is checked again on the day of sending.
3. **Emails per day** starts at `30, 100, 150, 200, 250, 300`: the first sending day sends 30, the next 100, and so
   on; the last number repeats. Sending is between 9 am and 7 pm Vancouver time. Blank = all at once.
4. Open the email's page to follow it. **Results** shows sent, delivered, bounced, opened, clicked, joined, using the
   app, notifications on, paying and access given, with the same for each person (click a filter or a name).
   "Opened" is a rough guide. Some work-email security tools tap links by themselves, so a click can be a machine.
5. **Pause** and **Resume** hold and continue; **Save speed** changes the daily numbers; **Stop sending** ends it.
   It pauses by itself if more than 5% bounce (after 20 sends) or people mark it as spam.
6. If the email service's limit is reached, the rest wait and are tried again by themselves. Resend's free plan
   allows 100 emails a day for everything (including sign-up emails), so upgrade it before sending 100+ a day.

**One-time connection for delivered / bounced / spam** (until then those show a dash and the bounce pause cannot
work): Resend -> Webhooks -> Add -> address `https://app.chardikalafitness.com/api/email/events`, events
`email.delivered`, `email.bounced`, `email.complained`. Copy its signing secret into Vercel as
`RESEND_WEBHOOK_SECRET` and redeploy. A permanent bounce or spam report then stops further emails to that person.

### Launch email flow (history: the plan of 2026-11-30)

Now: the launch campaign went out 2026-12-05. The live series are **Invite follow-up** (days 3, 7, 12, 18, 26, 35, people
who have not joined) and **Free app to CK Membership** (8 emails over 37 days, free accounts). The table below is the old plan.

| When (per person) | Email                                   | Where                                       | Who gets it                                     |
| ----------------- | --------------------------------------- | ------------------------------------------- | ----------------------------------------------- |
| Day 0             | Your app is ready                       | Emails -> "Launch 1 (test group)"           | Leads tagged **Test group** who have not joined |
| Day 3             | Your free account is waiting            | Automations -> "Launch follow-up", email 1  | Not joined yet                                  |
| Day 7             | CK Membership invitation (payment link) | email 2                                     | Not a CK member                                 |
| Day 14            | Questions? Free consultation            | email 3                                     | Not a CK member                                 |
| Any time          | CK Membership for free app members      | Emails -> "Membership for free app members" | Free members who turned on Offers and news      |

1. Leads: Go High Level list imported 2026-11-30. Mark anyone who unsubscribed there (open the lead -> email permission ->
   Unsubscribe), then tag 30 trusted people **Test group**. For the full send leave out **lost** and **Check email**.
2. Open Automations -> Launch follow-up, read the three emails, send each to yourself, tick **On**, save.
3. Open "Launch 1 (test group)", send a test to yourself, then Send. Follow-ups start for each person when Email 1
   reaches them (the campaign's **Follow-up emails** box). A person goes through a series once.
4. After checking results, **Duplicate** the email, choose the tags for the full list, leave out Test group, keep the daily
   numbers, and send. Leave out current studio clients with a tag.

Follow-ups go every 15 minutes as they fall due and are not paused by the campaign's Pause button: untick **On** in the
automation to stop them.

### Pictures and GIFs in emails (needs SQL 0040)

Create or edit an email -> **Picture or GIF** (up to 2 MB) -> Save -> send yourself a test. It shows **after the first two paragraphs**,
centred, with curved corners. Ready-made workout GIFs (Winter Challenge demos, one exercise each) are in
`~/Downloads/Edited Videos` ("CK Fitness - Email GIF - Workout - ..."): Squat to Press, Reverse Lunge, Romanian Deadlift,
Bent-Over Row, Step-Ups. To rebuild or add exercises: `marketing/email-gifs/make.py`. Outlook for Windows may show only the
first frame and square corners on your own uploads.

### Designing an email

The layout is automatic: brand header, big centred heading, centred text, the picture after the first two sections, a
large button, WhatsApp, and the footer. Under the message, **Add a section** inserts:

- **Section title** (`## Title`), **Ticked list** (lines starting `- `)
- **Offer box** (`::offer`, then small label, big words, one line, `code: ABC`)
- **Three cards** (`::cards`, then three lines `Title | short line`)

Replace everything in [square brackets]. A blank line separates sections. Welcome, announcement and follow-up emails use
the same layout.

### Google Calendar (two-way)

One-time setup (Google Cloud, by Kv): create an OAuth client (Web application) with the redirect
`https://app.chardikalafitness.com/api/google/callback`, put `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in Vercel,
and set the OAuth consent screen to **In production** (otherwise Google disconnects after 7 days). Then Chanveer:
Calendar -> Hours and settings -> **Connect Google Calendar**, signs in with her Gmail, Advanced -> Go to Chardikala
Fitness (unverified is fine for our own accounts), allows calendar access.

## Text messages (welcome text on sign-up)

Admin -> Messages -> **Text messages** (owners and admins). One text per new member after she confirms her email and finishes the
sign-up questions. Off until you switch it on.

1. Twilio Console home page: copy the **Account SID** (starts with AC) and the **Auth Token**. Buy or pick a Twilio number and make
   sure it is registered for Canada/US texting (A2P 10DLC for a local number, or toll-free verification).
2. Paste them on the page with the Twilio number (with country code, e.g. +16045550123) or a Messaging Service SID, press **Save**.
   The Auth Token is stored encrypted and is never shown again (only "ends in abcd"); paste a new one to change it. After moving to
   the production Supabase project, type the Auth Token again.
3. **Send a test text** to your own phone. Then tick "Send a welcome text..." and save.
4. Change the message any time; `{{first_name}}` becomes her first name and "Reply STOP to opt out." is added if missing.

**Missed-workout text** (same page, needs SQL 0032): tick "Text members who have not worked out for a few days", choose after how
many days (default 3) and how often at most (default once a week), and edit the message. It goes out once a day around 10 am, and
only to members who turned ON "Text message" in Profile (their consent); everyone else is on the Call today list.

Safety: only the country codes you list are texted (1 = Canada and the US), at most the daily limit in 24 hours, never twice to the
same member, and numbers without a country code that are not 10-digit Canadian/US numbers are skipped. The log shows the last 20
texts with masked numbers. Add a Privacy Policy line about texts and Twilio before switching it on.

## Client records (Admin -> Users -> a client)

Tabs: **Overview** (contact details you can edit, plan, Stripe link and invoices, staff roles), **Questionnaire** (everything she answered at onboarding), **Check-ins** (daily and weekly), **Progress** (weight, measurements, water, steps, workouts), **Photos**, **Notes** (private to staff).
Since 17 Oct 2026 owners, admins and coaches see every member's records and photos (members agree at sign-up; every view is in the audit log); support and content staff never do. Other admin pages: **Billing** (all subscriptions, estimated revenue, recent Stripe invoices; unused while purchase is off), **Trainings** (change Free/Member inline, upload covers), **Users** (search by name, email or phone; download contacts as CSV).

## Ask Coach (AI coach)

Admin -> People -> **Ask Coach** (owners, admins, coaches; settings owners and admins).

- **Ask Coach is live for:** Staff only (testing; the default) / Staff and the people listed (type their emails, one per line, any plan) / Every CK Member. It changes at once on the website and in the phone apps; no app update or Apple review. Free accounts see the bar with a lock and "Ask about member access" when it is live for members.
- **Questions per member per 24 hours** (30 by default; staff are unlimited).
- **Coaching notes:** what Coach always follows (studio address and hours, how to book, what to say about membership, how Chanveer starts postpartum clients). Short and factual. Add, edit, switch off, delete.
- **What Coach has learned:** every Monday a careful model reviews the week's chats (answers marked not helpful first) and suggests coaching notes, content ideas and patterns. Edit, then Approve (a note) or Dismiss. "Review the last 14 days now" runs it at once.
- **Answers marked not helpful** and **Recent chats:** open a chat to see the conversation, what Coach remembers about her, the tools it used and the cost. Opening a chat is written to the audit log.
- What Coach can do for a member (only after she says yes): change her training days, workouts a week and reminder time, switch her reminders (email, phone), and schedule its own check-ins (once, daily, weekdays or weekly; notification, email or both). She sees and stops check-ins under Ask Coach -> What Coach remembers.
- What it never does: give access, change membership, book for her, message staff, quote prices, or invent programs. It suggests the free consultation with Chanveer when that would help.
- Cost: Sonnet 5.5 at medium effort, roughly US$0.01 to 0.03 an answer, from the Claude API credit (`ANTHROPIC_COACH_MODEL`, `ANTHROPIC_COACH_EFFORT`, `ANTHROPIC_COACH_REVIEW_MODEL` in Vercel).

## Help page and how-to videos

Members open **Help and how-to** (avatar menu) or Profile -> How-to guides (/help). The topics live in `packages/core/src/help.ts` (one place; Ask Coach reads the same text). The short videos are in the public Supabase bucket **help-videos** (Storage -> help-videos; upload an mp4 with the topic's name, e.g. `notifications.mp4`) and are listed in `apps/web/src/app/(app)/help/page.tsx`. Rebuild a video after a screen changes with `marketing/help-videos/` (capture.mjs, then compose.py).

## Android test app

Admin -> System -> **Android test app** (any staff). GitHub builds a test APK of the Android app whenever the app shell changes (Actions -> "Android test app", or Run workflow), opens it on an Android 15 emulator, and puts it in storage. On an Android phone: sign in to Admin in Chrome, tap **Download the Android app**, allow installing from Chrome, Install (Play Protect: More details -> Install anyway). No push notifications on Android yet (needs a Firebase project); Apple Health is iPhone only.

## Calorie test (owners and admins)

Admin -> **Calorie test** runs the same meal through Claude Opus 5.5 and Claude Sonnet 5.5 with the prompt members get.

1. Weigh each food before photographing the plate and work out the real calories, protein, carbs and fat.
2. **Add meal photos**, type the real numbers (the models never see them), add a note only if a member would type it.
3. **Run test**. Each model shows its accuracy per number, how many meals were within 15% on calories, speed and cost.
   "Meets the 85% bar" is about average calorie accuracy. Decide only after 20 or more meals.
4. **Download results** keeps a spreadsheet copy. Photos are never saved; results stay in that browser until cleared.

Every run uses API credits. To change the model members get, set `ANTHROPIC_NUTRITION_MODEL` in Vercel and redeploy.

### AI scans per day (owners and admins)

- **Everyone:** Admin -> Settings -> "Calorie tracker: AI scans per day" (standard 5, any whole number from 1 to 50). Photo estimates, description estimates, re-estimates and nutrition-label photos each count; typing a meal in by hand never does. A scan that fails on our side is not counted.
- **Specific accounts, all in one place (since 2026-12-07):** Admin -> Settings -> **Extra AI scans (specific accounts)**: pick people from the sign-ups or paste their emails, choose **Unlimited** or a number a day, add an optional staff note, then Add extra scans. The list shows each account, its allowance, scans in the last 24 hours and a Remove button (back to the standard limit). Same allowance as the member's Nutrition tab; audited.
- **One member:** Admin -> Users -> the member -> Nutrition -> "AI scans per day": Standard, a number you choose, or Unlimited (still stops at 100 a day as a safety ceiling). Add a staff note such as "add-on, paid 2026-12-05". It applies on her next scan and is recorded in the audit log.
- Nothing about this is shown to members except how many scans they have left. Do not link an add-on purchase from inside the iPhone app (Apple's payment rules).

- **Consultation hours and blocking (2026-12-08):** online consultations can be booked every day 8:00 AM-8:00 PM Vancouver time (15-minute calls). To close times, open Admin -> Calendar -> **Block time**, pick a day and tap times (or Block whole day / morning / afternoon / evening); tap a blocked time to open it again. Changes show on chardikalafitness.com/consult straight away. Several days off and Google Calendar busy times still work as before.
