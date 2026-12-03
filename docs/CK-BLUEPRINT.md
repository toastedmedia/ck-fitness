# Chardikala Fitness: training blueprint

How to use the app and Admin, step by step. Use it to train staff and to help clients. The bigger picture is in
`CK-OVERVIEW.md`; more Admin detail is in `ADMIN.md`. Updated 2026-11-29.

## Part 1: for clients

### Get started

1. Download **Chardikala Fitness** from the App Store, or open app.chardikalafitness.com in a browser.
2. Sign up: name, email, phone, password, and tick the Terms box. Open the email we send and confirm. On an iPhone with the app installed (1.0.2 build 18 or later), the email button opens the app and signs them in there; otherwise it opens the browser. Tell clients to tap Save Password when iPhone offers it, so they never have to type it again.
3. Answer the five short question steps (about you, goals, training, lifestyle, safety).
4. Add starting photos (recommended; you can skip).
5. In the iPhone app, answer **Allow notifications?** and then **Connect Apple Health?** (Health needs app 1.0.2 or later,
   notifications 1.0.1 or later).

### Every day

- Open **Home**. Do **Today's Workout**, then **Mark complete**.
- Add water and steps, log your weight when asked, do the 15-second daily check-in.
- Watch **Today's CK Score** fill up. On a rest day, choose something gentle.
- Missed a session? Home offers **Do it today**, **Move on** or **Need help**.

### Every week

Do the weekly check-in on Monday: look back, set this week's target and days. **Progress** shows weight, BMI, workouts, water,
measurements and photos.

### Where things are

| I want to...                 | Go to                                                        |
| ---------------------------- | ------------------------------------------------------------ |
| Watch trainings              | **Trainings**                                                |
| See my meal plan             | Home or Progress -> Meal plan (Vegetarian or Non-vegetarian) |
| Change reminders or push     | Profile -> Notifications                                     |
| Connect or stop Apple Health | Profile -> Apple Health                                      |
| Ask a coaching question      | The **Ask Coach** bar at the bottom of any page (CK Members) |
| Change days or reminders     | My Week / Profile, or just ask Coach                         |
| How do I...?                 | Avatar menu -> Help and how-to (or Profile -> How-to guides) |
| Message a person             | Help and how-to -> Still stuck? / Talk to a real person      |
| Download or delete my data   | Profile                                                      |

### Ask Coach (CK Members, when the owners switch it on)

- Tap **Ask Coach** at the bottom of any page: a chat window opens over the page.
- Ask anything about workouts, food, BMI, your cycle, pregnancy and postpartum, menopause or motivation. Tap the camera to send progress photos (front and side, fitted clothes) for feedback; photos are not saved.
- Coach can move your training days, change your reminders and send you check-ins at a time you choose, but only after you say yes. See or stop them under **What Coach remembers**.
- Tap 👍 or 👎 under an answer; it helps Coach get better.
- Coach is not a doctor. For pain, pregnancy or a health condition, check with your doctor.

### Your BMI

Home and Progress show your BMI with its colour band, the healthy weight range for your height, a realistic first goal and three things to do next. Tap the colours to see what each range means. BMI is a rough guide: waist, strength and energy matter too.

### Common problems

| Problem                | Fix                                                                               |
| ---------------------- | --------------------------------------------------------------------------------- |
| No confirmation email  | Check spam; staff can resend it from Admin                                        |
| A training is locked   | Tap **Ask about member access**; the team replies and switches it on              |
| No phone notifications | iPhone Settings -> Chardikala -> Notifications, and Profile -> Push notifications |
| Steps stay at 0        | Health app -> your picture -> Apps -> Chardikala -> turn on Steps and Weight      |
| Video buffering        | Wait a few seconds for the quality to adjust; check the connection                |

## Part 2: for staff (Admin)

Sign in at app.chardikalafitness.com, then open `/admin`. What you see depends on your role.

### Daily routine (10 minutes)

1. **Dashboard:** open help requests and anything flagged.
2. **Accountability:** answer who asked for help; **Call today** list (call, then Save call with the outcome); send a quick
   message to anyone who missed a workout.
3. **Support:** reply to requests, including "member access" messages from free accounts (answer the same day).
4. **Calendar:** today's consultations; afterwards mark **Done** or **No-show**.
5. **Leads:** follow-ups due.

### A new lead calls

1. **Leads** -> click their name (a popup opens over the board).
2. Add a note (Note, Call, WhatsApp, Email or Met in person) and a follow-up date if needed.
3. To book: **Book a consultation** -> pick the day (you see free times, bookings and blocked time) -> tap a time, or
   **Another time** -> choose whether to email them -> **Book**.
4. Close the popup. Drag their card to the right column if the stage did not change by itself.

Columns: New lead, Contacted, Consult booked, Consult done, Client, Lost.

### Give or remove access

| Situation            | Do this                                                             |
| -------------------- | ------------------------------------------------------------------- |
| Someone wants to buy | Send the payment link by email or WhatsApp (docs/PAYMENTS.md)       |
| New studio client    | Users -> name -> Assign manually: **Member**                        |
| Client stops         | Assign manually: **None**                                           |
| Bought one training  | Users -> name -> Trainings -> Give access -> **This training only** |
| Many people          | Users -> tick them -> pick a training -> Give access                |
| Add someone new      | Users -> **+ Add member** (or Import CSV)                           |

### Content

- **Trainings:** build weeks and lessons, upload video (streaming versions are made automatically), preview as Free and Member,
  then publish. Training -> Emails sends welcome emails and announcements.
- **Meal plans:** write the weekly or monthly plan per diet and set the announce date.
- **Home banners:** promo pictures with dates and audience.

### Messages

| Send                      | Use                                   | Reaches                                             |
| ------------------------- | ------------------------------------- | --------------------------------------------------- |
| One person                | Users -> name -> **Send message**     | Their bell, and their phone if notifications are on |
| Push / in-app news        | Messages -> Push notifications        | iPhone lock-screen push + chosen audience's bell    |
| Email to members or leads | Emails -> Create email                | Only people who allow that kind of email            |
| Automatic lead emails     | Leads -> Automations                  | Leads with permission                               |
| Big lead list, day by day | Emails -> Create email -> Leads       | Set daily numbers; watch Results; Pause if needed   |
| Texts                     | Text messages (once Twilio is set up) | Only members who opted in (welcome text excepted)   |

### Ask Coach (AI coach)

- **Who gets it:** Admin -> Ask Coach -> "Ask Coach is live for": Staff only (testing), Staff and the people listed (type their emails), or Every CK Member. It changes at once on the website and in the phone app.
- **Admin -> Ask Coach** shows questions, members using it, how many answers were helpful, and cost.
- **Coaching notes** teach it CK's way (studio address and hours, how to book, what to say about membership, how Chanveer starts postpartum clients). Keep each note short and factual; it follows them over general advice.
- **What Coach has learned:** every Monday it suggests notes from the week's chats. Read, edit if needed, then Approve or Dismiss. Nothing changes for members until you approve.
- **Answers marked not helpful** and **Recent chats**: open a chat to see what it said (opening is logged).
- It never sells or quotes prices, but it does suggest the free 15-minute consultation with Chanveer when that would help (bookings arrive in Admin -> Calendar as usual). Members can send it progress photos; photos are not stored.

### Sending how-to help

- Send members the Help page: app.chardikalafitness.com/help (a topic: /help#my-plan, /help#bmi, /help#missed-workout, /help#ask-coach, /help#notifications, /help#sign-in ...).
- The 4 how-to videos are in Downloads -> Edited Videos ("CK Fitness - How-to - ...") for WhatsApp, and play inside the Help page.
- Ask Coach answers "how do I" questions from the same guide.

### Calendar settings

Calendar -> **Hours and settings:** online booking on or off, weekly hours, days off, call length, notice, who is told about new
bookings, and **Connect Google Calendar**.

### Rules

- Open a client record only to help that client. Every view is logged.
- Never copy health information into chat or spreadsheets.
- Record email permission honestly; never email people without it.
- Never type passwords or keys into messages or documents.

## Part 3: owners

- **Pay and protect:** keep Vercel billing paid; keep Supabase on Pro for backups; keep passwords and the Apple push key in the
  password manager.
- **App updates:** website changes go live at once. Phone features need a new build and Apple review (`IPHONE_RELEASE.md`).
- **While Apple is reviewing:** do not change the review account, its access or the trainings it uses.
- **New design:** live for every member since 2026-12-01. Owners and admins can switch themselves back in Profile -> New app design (members never see that switch).
- **Switches** (Community, Nutrition, selling, new design) are turned on by a developer in `apps/web/src/lib/flags.ts`.
